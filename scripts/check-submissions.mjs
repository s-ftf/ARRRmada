import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.mjs';

const site = 'https://demo.example/site';
const origin = new URL(site).origin;
const env = {
  SITE_URL: site, REPOSITORY: 'org/project', BASE_BRANCH: 'main',
  TURNSTILE_SECRET: 'verification-secret', GITHUB_TOKEN: 'repository-secret',
  SUBMISSIONS: {limit: async () => ({success: true})}
};
const webp = Buffer.from('UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAgA0JaQAA3AA/vuUAAA=', 'base64');
const listing = {
  name: 'My Café', url: 'https://cafe.example', payment: 'Request an invoice.',
  description: 'Coffee and tea', tags: [20]
};
const original = {
  ...listing, url: 'https://old.example/', id: 'X9bZ3t10', image: 'old.webp',
  submitted_on: '2026-01-01', legacy_tags: [31]
};

function form(record = listing, image = webp) {
  const data = new FormData();
  data.set('listing', JSON.stringify(record));
  data.set('cf-turnstile-response', 'challenge');
  if (image) data.set('image', new Blob([image], {type: 'image/webp'}), '../../other.webp');
  return data;
}

function submit(body, overrides = {}, config = env) {
  return worker.fetch(new Request('https://worker.example/api/submit', {
    method: 'POST', headers: {origin}, body, ...overrides
  }), config);
}

function services(t, {verify = {}, pulls = [], githubFailure, refExists, source = original} = {}) {
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') {
      assert.equal(init.body.get('response'), 'challenge');
      assert.equal(init.body.get('secret'), env.TURNSTILE_SECRET);
      return Response.json({success: true, hostname: 'demo.example', action: 'listing', ...verify});
    }
    if (url === site + '/tags.json') return Response.json([{id: 9}, {id: 20}]);
    if (url === site + '/merchants.json') return Response.json([source]);
    assert.ok(url.startsWith('https://api.github.com/repos/org/project/'));
    assert.equal(init.headers.Authorization, 'Bearer ' + env.GITHUB_TOKEN);
    const path = new URL(url).pathname.slice('/repos/org/project'.length);
    if (init.method === 'POST') {
      const body = JSON.parse(init.body);
      writes.push({path, body});
      if (githubFailure === path) return new Response('private upstream detail', {status: 403});
      if (path === '/git/refs' && refExists) return new Response(null, {status: 422});
      if (path === '/pulls') return Response.json({number: 42});
      return Response.json({sha: path + '-sha'});
    }
    if (path === '/pulls') return Response.json(pulls);
    if (path === '/commits/main') return Response.json({sha: 'parent', commit: {tree: {sha: 'base'}}});
    if (path === '/git/trees/base') return Response.json({tree: [
      {path: '_data/merchants/' + original.id + '.json', sha: 'merchant'},
      {path: 'assets/img/merchants/' + original.image}
    ]});
    if (path === '/git/blobs/merchant') return Response.json({content: Buffer.from(JSON.stringify(source)).toString('base64')});
    if (path.startsWith('/git/ref/heads/listing/')) return Response.json({object: {sha: 'last'}});
    if (path === '/git/commits/last') return Response.json({parents: [{sha: 'parent'}], tree: {sha: '/git/trees-sha'}});
    throw new Error('Unexpected request');
  });
  return writes;
}

test('only the site origin can preflight or submit and unconfigured Workers fail closed', async t => {
  const network = t.mock.method(globalThis, 'fetch', assert.fail);
  const options = await submit(null, {method: 'OPTIONS'});
  assert.equal(options.status, 204);
  assert.equal(options.headers.get('Access-Control-Allow-Origin'), origin);
  const denied = await submit(form(), {headers: {origin: origin + '.other.example'}});
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal((await submit(null, {method: 'GET'})).status, 405);
  assert.equal((await submit(form(), {}, {...env, GITHUB_TOKEN: ''})).status, 503);
  assert.equal((await submit(form(), {}, {...env, TURNSTILE_SECRET: ''})).status, 503);
  assert.equal((await submit(form(), {}, {...env, SUBMISSIONS: {limit: async () => ({success: false})}})).status, 429);
  assert.equal(network.mock.callCount(), 0);
});

test('malformed forms, forged fields and invalid images never reach external services', async t => {
  const network = t.mock.method(globalThis, 'fetch', assert.fail);
  const oversized = Buffer.from(webp);
  oversized.writeUInt16LE(601, 26);
  const duplicate = form();
  duplicate.append('listing', '{}');
  const missingToken = form();
  missingToken.delete('cf-turnstile-response');
  const bodies = [
    duplicate, form(listing, null), form(listing, Buffer.from('invalid')),
    form(listing, webp.subarray(0, 20)), form(listing, oversized),
    ...[{url: 'file:///etc'}, {url: 'https://user:secret@cafe.example'}, {tags: [20, 20]},
      {tags: []}, {tags: [20, 9]}, {original: {id: '../oops!'}}, {payment: ' '}, {name: 'a\nb'},
      {description: 'a'.repeat(321)}, {payment: 'a'.repeat(161)},
      {submitted_on: '2026-01-01'}, {image: '../other.webp'}, {id: original.id}].map(fields => form({...listing, ...fields}))
  ];
  for (const body of bodies) assert.equal((await submit(body)).status, 400);
  assert.equal((await submit(form(listing, Buffer.alloc(600000)))).status, 413);
  assert.equal((await submit(missingToken)).status, 403);
  assert.equal((await submit('not multipart')).status, 415);
  assert.equal(network.mock.callCount(), 0);
});

test('submissions preserve a full 320-character description and 160-character payment instructions', async t => {
  const writes = services(t);
  const description = 'd'.repeat(320);
  const payment = 'p'.repeat(160);
  assert.equal((await submit(form({...listing, description, payment}))).status, 201);
  const record = JSON.parse(writes.find(w => w.path === '/git/trees').body.tree[0].content);
  assert.equal(record.description, description);
  assert.equal(record.payment, payment);
});

test('rejects malformed or misplaced public contacts before calling external services', async t => {
  const network = t.mock.method(globalThis, 'fetch', assert.fail);
  for (const email of ['', 'not an email', 'a@x', 'a@x..net', 'a@-example.com', 'a..b@example.org',
    'a@x.example,b@y.example', 'a`@example.org', 'a@x.example\n@someone', 'a@x.example\r\nbcc:hi@example.org',
    'a'.repeat(65) + '@example.org', 'a@' + 'a'.repeat(64) + '.com', new Blob(['x'])]) {
    const data = form();
    data.set('public_email', email);
    assert.equal((await submit(data)).status, 400);
  }
  const duplicate = form();
  duplicate.append('public_email', 'one@example.org');
  duplicate.append('public_email', 'two@example.org');
  assert.equal((await submit(duplicate)).status, 400);
  assert.equal((await submit(form({...listing, public_email: 'one@example.org'}))).status, 400);
  assert.equal(network.mock.callCount(), 0);
});

for (const verify of [{success: false}, {hostname: 'another.example'}, {action: 'maintenance'}]) {
  test('Turnstile rejects ' + JSON.stringify(verify), async t => {
    const writes = services(t, {verify});
    assert.equal((await submit(form())).status, 403);
    assert.equal(writes.length, 0);
  });
}

test('unknown tags, duplicates, stale edits and unchanged records do not write to GitHub', async t => {
  const writes = services(t);
  assert.equal((await submit(form({...listing, tags: [999]}))).status, 400);
  assert.equal((await submit(form({...listing, url: original.url}))).status, 409);
  assert.equal((await submit(form({...listing, original: {...original, image: 'other.webp'}}, null))).status, 409);
  assert.equal((await submit(form({...listing, original: {...original, submitted_on: '2000-01-01'}}, null))).status, 409);
  assert.equal((await submit(form({...listing, url: original.url, original}, null))).status, 400);
  assert.deepEqual(writes, []);
});

test('new merchant creates one commit, one new branch and one PR with controlled paths', async t => {
  t.mock.timers.enable({apis: ['Date'], now: Date.parse('2026-05-30T21:30:00-07:00')});
  const writes = services(t);
  const response = await submit(form());
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), {number: 42});
  assert.deepEqual(writes.map(w => w.path), ['/git/blobs', '/git/trees', '/git/commits', '/git/refs', '/pulls']);
  const [blob, tree, commit, ref, pr] = writes.map(w => w.body);
  assert.deepEqual(blob, {content: webp.toString('base64'), encoding: 'base64'});
  assert.equal(tree.base_tree, 'base');
  const record = JSON.parse(tree.tree[0].content);
  assert.match(record.id, /^[a-z0-9]{8}$/);
  assert.deepEqual(record, {...listing, url: listing.url + '/', id: record.id, image: record.id + '.webp', submitted_on: '2026-05-31'});
  assert.deepEqual(tree.tree.map(item => item.path), ['_data/merchants/' + record.id + '.json', 'assets/img/merchants/' + record.image]);
  assert.deepEqual(commit.parents, ['parent']);
  assert.equal(commit.tree, '/git/trees-sha');
  assert.match(ref.ref, /^refs\/heads\/listing\/[0-9a-f]{24}$/);
  assert.equal(pr.head, ref.ref.slice('refs/heads/'.length));
  assert.equal(pr.base, 'main');
  const guide = site + '/listing_review.html?branch=' + encodeURIComponent(pr.head);
  const items = pr.body.split('\n').filter(line => line.startsWith('- [ ] '));
  assert.equal(items.length, 5);
  assert.ok(items[0].startsWith('- [ ] [Review this listing](' + guide + ')'));
  assert.match(items[0], /verify the AI report/);
  assert.match(items[1], /redirects/);
  assert.ok(items[2].includes('content adheres to the [listing guidelines](' + site + '/listing_guidelines.html)'));
  assert.match(items[3], /Pirate Chain publicly/);
  assert.match(items[4], /description, image, payment instructions, category and subcategory/);
  assert.match(pr.body, /directory checks pass, merge this pull request/);
  assert.doesNotMatch(pr.body, /leave a comment|approval comment|submit review/i);
  assert.match(pr.body, /contact the merchant through their official website/);
  assert.match(pr.body, /\n\nOnce this pull request is merged, GitHub Pages will rebuild the site\. .*a few minutes.*live site\.$/);
  assert.doesNotMatch(pr.body, /#changes|#decline|Copy a comment|CI results|file changes|YYYY-MM-DD/);
});

test('a public contact appears only in the PR description for new listings and edits', async t => {
  t.mock.timers.enable({apis: ['Date'], now: Date.parse('2026-05-31T12:00:00Z')});
  const writes = services(t);
  const email = 'sales.team+listing@shop.example.org';
  for (const make of [() => form(), () => form({...listing, original}, null)]) {
    await submit(make());
    const without = writes.splice(0);
    const data = make();
    data.set('public_email', email);
    const response = await submit(data);
    assert.deepEqual(await response.json(), {number: 42});
    const withContact = writes.splice(0);
    const pr = withContact.at(-1).body;
    assert.ok(pr.body.includes('contact the submitter at `' + email + '` (unverified)'));
    assert.match(pr.body, /directory checks pass, merge this pull request/);
    assert.doesNotMatch(pr.body, /through their official website/);
    // The record, image, commit, branch, title and checklist must stay identical.
    pr.body = pr.body.replace('For questions, contact the submitter at `' + email + '` (unverified).',
      'For more information, contact the merchant through their official website.');
    assert.deepEqual(withContact, without);
  }
});

test('destination edits preserve identity, image, history and the original submission date', async t => {
  const writes = services(t);
  const result = await submit(form({...listing, original}, null));
  assert.equal(result.status, 201);
  const {tree} = writes[0].body;
  assert.equal(tree.length, 1);
  assert.deepEqual(JSON.parse(tree[0].content), {
    ...listing, url: listing.url + '/', id: original.id, image: original.image, legacy_tags: [31],
    submitted_on: original.submitted_on
  });
});

test('editing an imported merchant does not invent a submission date', async t => {
  const source = {...original};
  delete source.submitted_on;
  const writes = services(t, {source});
  assert.equal((await submit(form({...listing, original: source}, null))).status, 201);
  assert.ok(!('submitted_on' in JSON.parse(writes[0].body.tree[0].content)));
});

test('image replacement keeps the same ID and date', async t => {
  const writes = services(t);
  const result = await submit(form({...listing, url: original.url, original}));
  assert.equal(result.status, 201);
  const {tree} = writes[1].body;
  assert.deepEqual(JSON.parse(tree[0].content), {...original, image: original.id + '.webp'});
  assert.equal(tree[1].path, 'assets/img/merchants/' + original.id + '.webp');
});

test('a color profile from a browser canvas is removed without losing transparency', async t => {
  const writes = services(t);
  const original = Buffer.from('UklGRkAAAABXRUJQVlA4WAoAAAAQAAAAAAAAAAAAQUxQSAIAAAAARFZQOCAYAAAAMAEAnQEqAQABAAIANCWkAANwAP76KIAA', 'base64');
  const profile = Buffer.from([73, 67, 67, 80, 2, 0, 0, 0, 1, 2]);
  const image = Buffer.concat([original.subarray(0, 30), profile, original.subarray(30)]);
  image[20] |= 0x20;
  image.writeUInt32LE(image.length - 8, 4);
  assert.equal((await submit(form(listing, image))).status, 201);
  assert.equal(writes[0].body.content, original.toString('base64'));
});

test('retry finds the existing PR without writing again', async t => {
  const writes = services(t, {pulls: [{number: 57}]});
  assert.deepEqual(await (await submit(form())).json(), {number: 57});
  const retry = form();
  retry.set('public_email', 'new.contact@example.org');
  assert.deepEqual(await (await submit(retry)).json(), {number: 57});
  assert.deepEqual(writes, []);
});

test('retry can finish creating a PR after the branch was saved', async t => {
  services(t, {refExists: true});
  assert.equal((await submit(form())).status, 201);
});

test('upstream errors do not leak credentials or details', async t => {
  t.mock.method(console, 'error', () => {});
  services(t, {githubFailure: '/git/trees'});
  const response = await submit(form());
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /private|secret/);
});
