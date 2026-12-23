import { Buffer } from 'node:buffer';
import { SubmissionError } from './listing.mjs';

const stale = () => new SubmissionError('The directory has changed. Reload the listing before submitting.', 409);

export function github(env) {
  return async (path, body, allowed = []) => {
    const response = await fetch('https://api.github.com/repos/' + env.REPOSITORY + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + env.GITHUB_TOKEN,
        'Content-Type': 'application/json',
        'User-Agent': 'ARRRmada-submissions',
        'X-GitHub-Api-Version': '2026-03-10'
      },
      redirect: 'manual',
      body: body && JSON.stringify(body)
    });
    if (allowed.includes(response.status)) return null;
    if (!response.ok) {
      console.error('GitHub request failed', path.split('?')[0], response.status, response.headers.get('x-github-request-id'));
      throw new SubmissionError('GitHub could not open the proposal. Try again later.', 502);
    }
    return response.json();
  };
}

function matches(current, original) {
  const keys = Object.keys(current);
  return keys.length === Object.keys(original).length &&
    keys.every(key => JSON.stringify(current[key]) === JSON.stringify(original[key]));
}

export async function proposeListing(env, {record, original, image, publicEmail}) {
  const api = github(env);
  const base = env.BASE_BRANCH;
  // Keep the contact out of merchant IDs and branches. A retry returns the
  // existing PR without overwriting its contact or the reviewer's checklist.
  const hash = await crypto.subtle.digest('SHA-256', Buffer.concat([
    Buffer.from(JSON.stringify([record, original])), image || Buffer.alloc(0)
  ]));
  const key = Buffer.from(hash).toString('hex');
  const id = original?.id || key.slice(0, 8);
  const branch = 'listing/' + key.slice(0, 24);
  const openPull = findPull(api, env, branch);
  const existing = await openPull();
  if (existing) return existing;

  // Pin all reads and writes to one commit, including the data the browser
  // started editing. Never take filenames or submission dates from the form.
  const parent = await api('/commits/' + encodeURIComponent(base) + '?per_page=1');
  const treeSha = parent.commit.tree.sha;
  const files = await api('/git/trees/' + treeSha + '?recursive=1');
  if (files.truncated) throw new Error('Incomplete repository tree');
  const path = '_data/merchants/' + id + '.json';
  const found = files.tree.find(file => file.path === path);
  if (!!found !== !!original) throw stale();
  let current;
  if (found) {
    const blob = await api('/git/blobs/' + found.sha);
    current = JSON.parse(Buffer.from(blob.content, 'base64').toString());
    if (current.id !== id || !matches(current, original)) throw stale();
    if (!image && Object.keys(record).every(field => JSON.stringify(current[field]) === JSON.stringify(record[field]))) {
      throw new SubmissionError('Change at least one field or choose a replacement image.');
    }
  }
  const filename = image ? id + '.webp' : current.image;
  const imagePath = 'assets/img/merchants/' + filename;
  const imageExists = files.tree.some(file => file.path === imagePath);
  if (imageExists ? current?.image !== filename : !image) throw stale();
  const merchant = {id, ...record, image: filename};
  if (current?.legacy_tags) merchant.legacy_tags = current.legacy_tags;
  // Keep the first submission date across edits. Imported listings have no known date.
  if (!current) merchant.submitted_on = new Date().toISOString().slice(0, 10);
  else if (current.submitted_on) merchant.submitted_on = current.submitted_on;

  const tree = [{path, type: 'blob', mode: '100644', content: JSON.stringify(merchant, null, 2) + '\n'}];
  if (image) {
    const blob = await api('/git/blobs', {encoding: 'base64', content: image.toString('base64')});
    tree.push({path: imagePath, type: 'blob', mode: '100644', sha: blob.sha});
  }
  // Avoid public mentions or issue references from a user-supplied title.
  const name = record.name.replace(/[^\p{L}\p{M}\p{N} &'-]/gu, ' ').trim();
  const title = (current ? 'Update merchant ' : 'Add merchant ') + (name ? name + ' (' + id + ')' : id);
  // The branch is known before GitHub assigns the PR number.
  const guide = env.SITE_URL + '/listing_review.html?branch=' + encodeURIComponent(branch);
  const body = [
    '- [ ] [Review this listing](' + guide + ') using the manual checklist and verify the AI report’s findings.',
    '- [ ] The domain and any redirects lead to the intended business without signs of phishing or malware.',
    '- [ ] The website works and its content adheres to the [listing guidelines](' + env.SITE_URL + '/listing_guidelines.html).',
    '- [ ] The site mentions Pirate Chain publicly and customers can pay with ARRR.',
    '- [ ] The description, image, payment instructions, category and subcategory accurately represent the business.',
    '',
    'If the listing meets the guidelines and the directory checks pass, merge this pull request. ' +
      (publicEmail ? 'For questions, contact the submitter at `' + publicEmail + '` (unverified).'
        : 'For more information, contact the merchant through their official website.')
  ].join('\n');
  return openProposal(api, env, {branch, parent, tree, title, body});
}

export function findPull(api, env, branch) {
  const base = env.BASE_BRANCH;
  const head = env.REPOSITORY.split('/')[0] + ':' + branch;
  return async () => {
    const pulls = await api('/pulls?state=open&head=' + encodeURIComponent(head) + '&base=' + encodeURIComponent(base));
    return pulls[0]?.number;
  };
}

export async function openProposal(api, env, {branch, parent, tree, title, body}) {
  const base = env.BASE_BRANCH;
  const openPull = findPull(api, env, branch);
  const treeSha = parent.commit.tree.sha;
  const updated = await api('/git/trees', {base_tree: treeSha, tree});
  if (updated.sha === treeSha) throw new SubmissionError('There are no changes to submit.');
  const commit = await api('/git/commits', {
    message: title,
    author: {name: 'ARRRmada submissions', email: 'submissions@arrrmada.invalid'},
    tree: updated.sha,
    parents: [parent.sha]
  });
  // Only create a new ref. Never force-push or delete a branch, even on retry.
  const created = await api('/git/refs', {ref: 'refs/heads/' + branch, sha: commit.sha}, [422]);
  if (!created) {
    const retry = await openPull();
    if (retry) return retry;
    const ref = await api('/git/ref/heads/' + branch);
    const prior = await api('/git/commits/' + ref.object.sha);
    if (prior.tree.sha !== updated.sha || prior.parents.length !== 1 || prior.parents[0].sha !== parent.sha) {
      throw stale();
    }
  }

  const publicationNote = 'Once this pull request is merged, GitHub Pages will rebuild the site. ' +
    'It may take a few minutes for the changes to appear on the live site.';
  const pull = await api('/pulls', {head: branch, base, title, body: body + '\n\n' + publicationNote}, [422]);
  const number = pull?.number || await openPull();
  if (!number) throw new SubmissionError('GitHub could not open this pull request. Contact a maintainer.', 502);
  return number;
}
