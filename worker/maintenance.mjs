import { Buffer } from 'node:buffer';
import { plan, PlanError } from '../assets/js/maintenance-model.js';
import { SubmissionError, validateWebP } from './listing.mjs';
import { github, findPull, openProposal } from './github.mjs';

async function writer(api, env, {code, verifier}, redirect) {
  const denied = () => new SubmissionError('Sign in with a GitHub account that has write access to this repository.', 403);
  if (typeof code !== 'string' || !/^[\w-]{1,256}$/.test(code) ||
      typeof verifier !== 'string' || !/^[\w-]{43}$/.test(verifier)) throw denied();

  // This dedicated OAuth app requests no scopes. Use its token only to
  // identify the signed-in account. Never pass it back to the browser.
  const response = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST', headers: {Accept: 'application/json'}, redirect: 'manual',
    body: new URLSearchParams({
      code, code_verifier: verifier, redirect_uri: redirect,
      client_id: env.MAINTENANCE_CLIENT_ID, client_secret: env.MAINTENANCE_CLIENT_SECRET
    })
  });
  if (!response.ok) throw denied();
  const token = await response.json();
  if (!token.access_token || token.scope) throw denied();
  const identity = await fetch('https://api.github.com/user', {
    redirect: 'manual',
    headers: {Authorization: 'Bearer ' + token.access_token, 'User-Agent': 'ARRRmada-maintenance'}
  });
  if (!identity.ok) throw denied();
  const {login, id} = await identity.json();
  if (!Number.isSafeInteger(id) || !/^[a-z0-9-]+$/i.test(login)) throw denied();
  const access = await api('/collaborators/' + login + '/permission', null, [404]);
  if (access?.user?.id !== id || !['admin', 'write'].includes(access.permission)) throw denied();
  return login;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Retain the header, order, grouping and untouched YAML entries. New user
// strings are JSON-quoted YAML scalars, never interpolated as YAML syntax.
function labels(source, before, after) {
  const [header, ...blocks] = source.split(/(?=^- id: )/m);
  const prior = new Map();
  if (blocks.length !== before.length) throw new Error('Unexpected label file format');
  before.forEach((row, i) => {
    if (blocks[i].split('\n')[0] !== '- id: ' + row.id) throw new Error('Unexpected label ID');
    prior.set(row.id, {row, block: blocks[i].trimEnd()});
  });
  const rows = after.map((row, i) => {
    const original = prior.get(row.id);
    const gap = i && row.category !== after[i - 1].category ? '\n' : '';
    if (same(original?.row, row)) return gap + original.block;
    const fields = Object.entries(row).filter(([key]) => key !== 'id').map(([key, value]) =>
      '  ' + key + ': ' + (key === 'category' ? value : JSON.stringify(value)));
    return gap + ['- id: ' + row.id, ...fields].join('\n');
  });
  return header + rows.join('\n') + '\n';
}

function buttonCatalog(original, groups, artwork) {
  // Keep the existing order and spelling. Only new names need YAML quoting.
  const lines = new Map([...original.matchAll(/^    ([\w-]+\.svg): .+$/gm)].map(([line, id]) => [id, line]));
  return groups.map(({title, designs}) => {
    const entries = Object.entries(designs).map(([id, name]) => {
      if (artwork.has(id)) return '    ' + id + ': ' + JSON.stringify(name);
      if (!lines.has(id)) throw new Error('Unexpected button catalog format');
      return lines.get(id);
    });
    return '- title: ' + title + '\n  designs:' + (entries.length ? '\n' + entries.join('\n') : ' {}') + '\n';
  }).join('');
}

async function filesFor(api, source, {directory, changed, artwork}) {
  const tree = [];
  const images = [];
  function put(path, content) {
    const blob = content === null ? {sha: null} : {content};
    tree.push({path, type: 'blob', mode: '100644', ...blob});
  }
  for (const key of ['categories', 'tags', 'cover', 'buttons']) {
    if (!changed.includes(key)) continue;
    const path = '_data/' + (key === 'cover' ? 'browse' : key) + '.yml';
    const file = await api('/contents/' + path + '?ref=' + source.revision);
    const original = Buffer.from(file.content, 'base64').toString();
    if (key === 'buttons') {
      put(path, buttonCatalog(original, directory.buttons, artwork));
      for (const [id, svg] of artwork) {
        if (!/^(pay|donate)-[a-z0-9-]+\.svg$/.test(id) || source.buttonFiles.includes(id)) {
          throw new SubmissionError('Invalid button filename.');
        }
        put('button/' + id, svg);
      }
    } else if (key === 'cover') {
      if (!/^cover: \[.*\]$/m.test(original)) throw new Error('Unexpected browse file format');
      put(path, original.replace(/^cover: \[.*\]$/m, 'cover: ' + JSON.stringify(directory.cover)));
    } else {
      put(path, labels(original, source[key], directory[key]));
    }
  }
  if (changed.includes('merchants')) {
    const byId = new Map(directory.merchants.map(m => [m.id, m]));
    for (const merchant of source.merchants) {
      const next = byId.get(merchant.id);
      if (same(merchant, next)) continue;
      if (!/^[A-Za-z0-9]{8}$/.test(merchant.id)) throw new Error('Invalid merchant path');
      if (next && next.image !== merchant.image) {
        const bytes = Buffer.from(next.image.split(',')[1], 'base64');
        if (bytes.length > 512 * 1024) throw new SubmissionError('Image exceeds 512 KB.');
        const data = validateWebP(bytes);
        // Use a content-specific filename so even a shared logo is never
        // overwritten. Identical retries resolve to the same Git tree.
        const digest = await crypto.subtle.digest('SHA-256', data);
        next.image = merchant.id + '-' + Buffer.from(digest).toString('hex').slice(0, 16) + '.webp';
        images.push({path: 'assets/img/merchants/' + next.image, data});
        if (same(merchant, next)) continue;
      }
      put('_data/merchants/' + merchant.id + '.json', next ? JSON.stringify(next, null, 2) + '\n' : null);
    }
  }
  if (images.length > 20) throw new SubmissionError('Use at most 20 replacement images per proposal.');
  for (const {path, data} of images) {
    const {sha} = await api('/git/blobs', {encoding: 'base64', content: data.toString('base64')});
    tree.push({path, type: 'blob', mode: '100644', sha});
  }
  return tree;
}

function review(login, steps, tree) {
  // Render user content as text even if it contains mentions or Markdown.
  const literal = value => value.replace(/[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/g,
    ch => '&#' + ch.charCodeAt(0) + ';');
  const checks = ['- [ ] Review the proposed actions, including any replacements and removals.'];
  if (tree.some(file => file.path.startsWith('_data/merchants/'))) {
    checks.push('- [ ] Independently verify changes to merchant websites and payment instructions.');
  }
  if (tree.some(file => ['_data/categories.yml', '_data/tags.yml'].includes(file.path))) {
    checks.push('- [ ] Check for overlapping category or tag changes in other proposals.');
  }
  if (tree.some(file => file.path === '_data/buttons.yml')) {
    checks.push('- [ ] Check the payment and donation gallery, including the artwork and labels of new designs.');
  }
  const body = [
    'ARRRmada Maintenance proposed by [**' + login + '**](https://github.com/' + login + ').',
    'GitHub write access verified at submission. ' + tree.length + ' file(s) affected.', '',
    ...steps.map(({summary, note}, i) => (i + 1) + '. ' + literal(summary) +
      (note ? '\n   > ' + literal(note).replaceAll('\n', '  \n   > ') : '')),
    '', '### Review before merging', ...checks
  ].join('\n');
  if (body.length > 65000) throw new SubmissionError('Shorten the notes or split the proposal into smaller batches.');
  return body;
}

export async function maintenance(env, input, redirect) {
  const api = github(env);
  const {actions, revision} = input || {};
  if (!Array.isArray(actions) || !actions.length || typeof revision !== 'string' || !/^[a-f0-9]{40}$/.test(revision)) {
    throw new SubmissionError('Start a proposal from the published directory.');
  }
  const login = await writer(api, env, input, redirect);
  const key = await crypto.subtle.digest('SHA-256', Buffer.from(JSON.stringify([login, revision, actions])));
  const branch = 'maintenance/' + Buffer.from(key).toString('hex').slice(0, 24);
  const existing = await findPull(api, env, branch)();
  if (existing) return {number: existing};

  // A Pages build can lag a push. Only accept actions based on the exact
  // commit being edited, and never take the directory from the client.
  const parent = await api('/commits/' + encodeURIComponent(env.BASE_BRANCH) + '?per_page=1');
  const stale = () => new SubmissionError('The directory changed. Wait for Pages to publish, then reload and review your actions.', 409);
  if (parent.sha !== revision) throw stale();
  const snapshot = await fetch(env.SITE_URL + '/maintenance.json', {redirect: 'manual'});
  if (!snapshot.ok) throw new Error('Snapshot unavailable');
  const source = await snapshot.json();
  if (source.revision !== parent.sha) throw stale();
  let result;
  try { result = plan(source, actions); }
  catch (error) {
    if (error instanceof PlanError) throw new SubmissionError(error.message);
    throw error;
  }
  if (!result.changed.length) throw new SubmissionError('There are no changes to submit.');
  const tree = await filesFor(api, source, result);
  const body = review(login, result.steps, tree);
  const title = 'ARRRmada Maintenance · ' + actions.length + (actions.length === 1 ? ' action' : ' actions') + ' by ' + login;
  const number = await openProposal(api, env, {branch, parent, tree, title, body});
  return {number};
}
