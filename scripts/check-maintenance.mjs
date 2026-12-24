import test from 'node:test';
import assert from 'node:assert/strict';
import { plan, buttonRows, suggestCategoryId, nextTagId, PlanError } from '../assets/js/maintenance-model.js';
import worker from '../worker/index.mjs';

const site = 'https://demo.example/site';
const env = {
  SITE_URL: site, REPOSITORY: 'org/repo', BASE_BRANCH: 'main',
  TURNSTILE_SECRET: 'verification-secret',
  GITHUB_TOKEN: 'repo-secret', MAINTENANCE_CLIENT_ID: 'client', MAINTENANCE_CLIENT_SECRET: 'client-secret',
  SUBMISSIONS: {limit: async () => ({success: true})}
};
const revision = 'a'.repeat(40);
const source = {
  revision,
  categories: [{id: 'a-shop', name: 'Shop', hint: 'Things', legacy_ids: [12]}, {id: 'travel', name: 'Travel', hint: 'Trips'}],
  tags: [
    {id: 1, name: 'Books', category: 'a-shop', legacy_ids: [8]},
    {id: 2, name: 'General shop', category: 'a-shop', general: true},
    {id: 3, name: 'Flights', category: 'travel'},
    {id: 4, name: 'General travel', category: 'travel', general: true}
  ],
  merchants: [
    {id: 'ABCD1234', name: 'Store', description: 'Books', url: 'https://store.example/', image: 'store.webp',
      payment: 'Ask', submitted_on: '2025-01-01', tags: [1], legacy_tags: [8]},
    {id: 'BCDE2345', name: 'Flights', description: 'Air', url: 'https://air.example/', image: 'air.webp', tags: [3]}
  ],
  cover: ['BCDE2345'],
  buttons: [
    {title: 'Payments', designs: {'solid.svg': 'Gold'}},
    {title: 'Donations', designs: {'donate-wax.svg': 'Wax'}}
  ],
  buttonFiles: ['solid.svg', 'donate-wax.svg', 'pay-sea-glass.svg']
};
const artwork = ['svg', {viewBox: '0 0 280 78'}, [
  ['defs', {}, [['linearGradient', {id: 'gold'}, [['stop', {offset: '0', 'stop-color': '#ffe488'}, []]]]]],
  ['rect', {width: '280', height: '78', fill: 'url(#gold)'}, []]
]];
const addButton = {type: 'add-button', name: 'Sea & Glass', group: 'Payments', artwork};
const removeButton = {type: 'remove-button', id: 'solid.svg'};
const changes = [
  {type: 'add-category', id: 'craft', name: 'Craft', hint: 'Courses', newId: 13},
  {type: 'add-tag', category: 'craft', name: 'Drawing', aliases: 'pencil, Pencil, drawing', newId: 14},
  {type: 'edit-category', id: 'craft', name: 'Art', hint: 'Art courses'},
  {type: 'edit-tag', id: 14, name: 'Painting & "drawing"', category: 'craft', aliases: 'ink, Ink'},
  {type: 'remove-tag', id: 1, target: 3},
  {type: 'remove-category', id: 'a-shop', target: 'travel'},
  {type: 'edit-merchant', id: 'ABCD1234', changes: {tags: [14], payment: 'Invoice'}, note: 'Ask @owner about #98'},
  {type: 'remove-merchant', id: 'BCDE2345', note: 'Closed'}
];
const payload = {actions: changes, revision, code: 'test-code', verifier: 'a'.repeat(43), 'cf-turnstile-response': 'challenge'};
const siteverify = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

test('category, tag and merchant actions share one ordered preview without changing the input', () => {
  const original = structuredClone(source);
  const {directory, steps} = plan(source, changes);
  assert.deepEqual(source, original);
  assert.equal(steps.length, 8);
  assert.equal(nextTagId(source), 13);
  assert.equal(directory.tags.at(-1).name, 'General art');
  assert.deepEqual(directory.tags.at(-2).aliases, ['ink']);
  assert.deepEqual(directory.categories[0].legacy_ids, [12]);
  assert.deepEqual(directory.tags[0].legacy_ids, [1, 8]);
  assert.deepEqual(directory.tags[1].legacy_ids, [2]);
  assert.deepEqual(directory.merchants[0].tags, [14]);
  assert.equal(directory.merchants[0].submitted_on, source.merchants[0].submitted_on);
  assert.deepEqual(directory.merchants[0].legacy_tags, [8]);
  assert.deepEqual(directory.cover, []);
  assert.deepEqual(plan(source, changes.slice(4, 6)).directory.merchants[0].tags, [3]);
  const general = structuredClone(source);
  general.merchants[0].tags = [2];
  assert.deepEqual(plan(general, changes.slice(4, 6)).directory.merchants[0].tags, [4]);
  assert.throws(() => plan(source, changes.slice(1)), /Action 1/);
});

test('adding and removing designs preserves archived files, unique SVG IDs and ordered previews', () => {
  const actions = [addButton, {...addButton, group: 'Donations'}, removeButton];
  const preview = plan(source, actions);
  assert.deepEqual(preview.changed, ['buttons']);
  assert.deepEqual(buttonRows(preview.directory).map(b => b.id), ['pay-sea-glass-2.svg', 'donate-wax.svg', 'donate-sea-glass.svg']);
  assert.deepEqual(buttonRows(source).map(b => b.id), ['solid.svg', 'donate-wax.svg']);
  const [payment, donation] = preview.artwork.values();
  assert.match(payment, /aria-label="Pay with ARRR · Sea &#38; Glass"/);
  assert.match(donation, /aria-label="Donate ARRR · Sea &#38; Glass"/);
  assert.match(payment, /id="arrbtn-pay-sea-glass-2--gold"/);
  assert.match(payment, /url\(#arrbtn-pay-sea-glass-2--gold\)/);
  assert.doesNotMatch(donation, /arrbtn-pay-/);
  const canceled = plan(source, [addButton, {type: 'remove-button', id: 'pay-sea-glass-2.svg'}]);
  assert.deepEqual(canceled.changed, []);
  assert.equal(canceled.artwork.size, 0);
  assert.throws(() => plan(source, [removeButton, {type: 'remove-button', id: 'donate-wax.svg'}]), /at least one/);
  for (const invalid of [{...addButton, group: 'unknown'}, {...addButton, name: ' GOLD '},
    {...removeButton, id: '../index.html'}, {...removeButton, id: 'pay-sea-glass.svg'}]) {
    assert.throws(() => plan(source, [invalid]), PlanError);
  }
});

test('merchant edits allow 320 characters for descriptions and 160 for payment instructions', () => {
  const edit = changes => plan(source, [{type: 'edit-merchant', id: 'ABCD1234', changes}]);
  for (const [field, limit] of [['description', 320], ['payment', 160]]) {
    const value = 'a'.repeat(limit);
    assert.equal(edit({[field]: value}).directory.merchants[0][field], value);
    assert.throws(() => edit({[field]: value + 'a'}), PlanError);
  }
});

test('category IDs have usable defaults and avoid reserved or previously proposed IDs', () => {
  assert.equal(suggestCategoryId(source, ''), 'new-category');
  assert.equal(suggestCategoryId(source, 'Cafés & Tea'), 'cafes-tea');
  assert.equal(suggestCategoryId(source, '3D printing'), 'category-3d-printing');
  assert.equal(suggestCategoryId(source, 'Yes'), 'category-yes');
  const {directory} = plan(source, [{...changes[0], id: 'travel-2'}]);
  assert.equal(suggestCategoryId(directory, 'Travel!'), 'travel-3');
  assert.equal(suggestCategoryId(directory, '1'.repeat(52)).length, 60);
});

test('a custom tag ID is reserved for later actions and advances the next suggestion', () => {
  const add = {...changes[1], category: 'travel', newId: 21};
  const {directory} = plan(source, [add, {...changes[6], changes: {tags: [21]}}]);
  assert.equal(directory.merchants[0].tags[0], 21);
  assert.equal(nextTagId(directory), 22);
  for (const newId of [12, 13.5, 2147483647]) {
    assert.throws(() => plan(source, [{...add, newId}]), /tag ID/);
  }
});

test('rejects invalid targets, forged paths, duplicates, unsafe fields and submission date edits', () => {
  const invalid = [
    {type: 'add-merchant'}, {type: 'remove-merchant', id: '../other'},
    {...changes[0], id: 'true'}, {...changes[0], id: '../escape'}, {...changes[0], newId: 12},
    {...changes[1], category: 'travel', name: 'BOOKS'}, {...changes[1], category: 'travel', aliases: 'two\nlines'},
    {type: 'remove-category', id: 'travel', target: 'travel'},
    {type: 'remove-tag', id: 2, target: 3}, {type: 'remove-tag', id: 1, target: 99},
    {type: 'remove-tag', id: 1, target: 1}, {...changes[7], note: 'A\n\u0000'},
    {...changes[7], note: 'A\n' + 'b'.repeat(499)}, {...changes[7], note: 'A\n\u202eB'},
    ...[{image: '../../file'}, {id: '../user'}, {review_type: 'approved'}, {note: 'Private'},
      {tags: []}, {tags: [1, 1]}, {tags: [1, 3]}, {tags: [14]},
      {url: 'https://air.example'}, {url: 'https://me:pass@example.com'}, {url: 'javascript:x'},
      {submitted_on: '2025-05-01'}, {submitted_on: ''},
      {name: 'Store'}].map(fields => ({...changes[6], changes: fields}))
  ];
  for (const a of invalid) assert.throws(() => plan(source, [a]), PlanError, JSON.stringify(a));
});

function send(body, params = {}, settings = env) {
  return worker.fetch(new Request('https://worker.example/api/submit/maintenance', {
    method: 'POST', headers: {Origin: new URL(site).origin, 'Content-Type': 'application/json'},
    body: JSON.stringify(body), ...params
  }), settings);
}

function mock(t, {permission = 'write', user = 123, current = revision, published = revision, existing = []} = {}) {
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === siteverify) {
      assert.equal(init.body.get('secret'), env.TURNSTILE_SECRET);
      assert.equal(init.body.get('response'), 'challenge');
      return Response.json({success: true, hostname: 'demo.example', action: 'maintenance'});
    }
    if (url === site + '/maintenance.json') return Response.json({...source, revision: published});
    if (url === 'https://github.com/login/oauth/access_token') {
      assert.equal(init.body.get('client_secret'), env.MAINTENANCE_CLIENT_SECRET);
      assert.equal(init.body.get('code_verifier'), payload.verifier);
      assert.equal(init.body.get('redirect_uri'), site + '/maintenance.html');
      return Response.json({access_token: 'identity-only', scope: ''});
    }
    if (url === 'https://api.github.com/user') {
      assert.equal(init.headers.Authorization, 'Bearer identity-only');
      return Response.json({login: 'writer', id: 123});
    }
    assert.ok(url.startsWith('https://api.github.com/repos/org/repo/'));
    assert.equal(init.headers.Authorization, 'Bearer ' + env.GITHUB_TOKEN);
    const path = new URL(url).pathname.slice('/repos/org/repo'.length);
    if (init.method === 'POST') {
      writes.push({path, ...JSON.parse(init.body)});
      return Response.json(path === '/pulls' ? {number: 10} : {sha: 'sha'});
    }
    if (path === '/collaborators/writer/permission') return Response.json({permission, user: {id: user}});
    if (path === '/pulls') return Response.json(existing);
    if (path === '/commits/main') return Response.json({sha: current, commit: {tree: {sha: 'base'}}});
    if (path.startsWith('/contents/_data/')) {
      assert.equal(new URL(url).searchParams.get('ref'), revision);
      const key = path.split('/').pop().split('.')[0];
      const lines = key === 'buttons' ? '- title: Payments\n  designs:\n    solid.svg: Gold\n- title: Donations\n  designs:\n    donate-wax.svg: Wax\n' :
        key === 'browse' ? 'cover: [BCDE2345]\n' :
        source[key].map(item => '- id: ' + item.id + '\n  name: ' + item.name + '\n').join('');
      return Response.json({content: Buffer.from(key === 'buttons' ? lines : '# Header\n' + lines).toString('base64')});
    }
    throw new Error('Unexpected request');
  });
  return writes;
}

test('only public OAuth settings are returned, with origin and configuration checks', async t => {
  const network = t.mock.method(globalThis, 'fetch', assert.fail);
  assert.deepEqual(await (await send({start: true})).json(), {clientId: 'client', redirect: site + '/maintenance.html'});
  assert.equal((await send(payload, {headers: {Origin: 'https://evil.example'}})).status, 403);
  assert.equal((await send(payload, {}, {...env, MAINTENANCE_CLIENT_SECRET: ''})).status, 503);
  assert.equal((await send(payload, {}, {...env, TURNSTILE_SECRET: ''})).status, 503);
  for (const token of [undefined, '', 123, 'x'.repeat(2049)]) {
    assert.equal((await send({...payload, 'cf-turnstile-response': token})).status, 403);
  }
  assert.equal((await send({...payload, start: true, 'cf-turnstile-response': undefined})).status, 403);
  assert.equal(network.mock.callCount(), 0);
});

test('maintenance rejects invalid Turnstile responses before contacting GitHub', async t => {
  const network = t.mock.method(globalThis, 'fetch', assert.fail);
  for (const invalid of [{success: false}, {hostname: 'other.example'}, {action: 'listing'}]) {
    network.mock.mockImplementationOnce(async () => Response.json({
      success: true, hostname: 'demo.example', action: 'maintenance', ...invalid
    }));
    assert.equal((await send(payload)).status, 403);
  }
  network.mock.mockImplementationOnce(async () => new Response(null, {status: 503}));
  assert.equal((await send(payload)).status, 503);
  assert.deepEqual(network.mock.calls.map(call => call.arguments[0]), Array(4).fill(siteverify));
});

test('maintenance still requires GitHub sign-in after Turnstile verification', async t => {
  const writes = mock(t);
  assert.equal((await send({...payload, verifier: ''})).status, 403);
  assert.deepEqual(writes, []);
});

for (const [options, expected] of [[{permission: 'read'}, 403], [{user: 321}, 403],
  [{current: 'changed'}, 409], [{published: 'old'}, 409]]) {
  test('no writes for ' + JSON.stringify(options), async t => {
    const writes = mock(t, options);
    assert.equal((await send(payload)).status, expected);
    assert.deepEqual(writes, []);
  });
}

test('invalid action at the end of a batch prevents all writes', async t => {
  const writes = mock(t);
  assert.equal((await send({...payload, actions: [...changes, changes.at(-1)]})).status, 400);
  assert.deepEqual(writes, []);
});

test('the Worker rejects invalid or active SVG artwork before writing any files', async t => {
  const writes = mock(t);
  const invalid = [
    null, '<svg></svg>', ['svg', {}, []], ['svg', {viewBox: '0 0 -2 10'}, artwork[2]],
    ...[['script', {}, []], ['foreignObject', {}, []], ['image', {}, []], ['text', {}, []],
      ['use', {href: 'https://example.org/icon.svg'}, []], ['path', {fill: 'url(#missing)'}, []],
      ['path', {style: 'color:red'}, []], ['path', {id: 'gold'}, []], ['rect', {onload: 'run()'}, []],
      ['rect', {fill: 'url(https://example.org/)'}, []], ['rect', {width: '{{ site.title }}'}, []],
      ['path', {d: 'M'.repeat(131072)}, []]
    ].map(node => ['svg', artwork[1], [...artwork[2], node]])
  ];
  for (const drawing of invalid) {
    const response = await send({...payload, actions: [changes[0], {...addButton, artwork: drawing}]});
    assert.equal(response.status, 400);
  }
  assert.deepEqual(writes, []);
});

test('button changes and merchant updates share a PR with only the intended files', async t => {
  const writes = mock(t);
  const actions = [removeButton, {...addButton, group: 'Donations', name: 'Blue: "Sky"', id: '../bad.svg',
    note: 'Donation design'}, {type: 'edit-merchant', id: 'ABCD1234', changes: {name: 'Shop'}}];
  const response = await send({...payload, actions});
  assert.equal(response.status, 201);
  const [tree,,,pr] = writes;
  assert.deepEqual(tree.tree.map(file => file.path), ['_data/buttons.yml', 'button/donate-blue-sky.svg', '_data/merchants/ABCD1234.json']);
  assert.equal(tree.tree[0].content, '- title: Payments\n  designs: {}\n- title: Donations\n  designs:\n' +
    '    donate-wax.svg: Wax\n    donate-blue-sky.svg: "Blue: \\"Sky\\""\n');
  assert.match(tree.tree[1].content, /aria-label="Donate ARRR · Blue: &#34;Sky&#34;"/);
  assert.doesNotMatch(JSON.stringify(tree.tree), /Donation design/);
  assert.match(pr.title, /ARRRmada Maintenance · 3 actions/);
  assert.match(pr.body, /Donation design/);
  assert.match(pr.body, /Remove Gold from Payments/);
  assert.match(pr.body, /payment and donation gallery/);
});

test('a removal alone changes only the catalog', async t => {
  const writes = mock(t);
  assert.equal((await send({...payload, actions: [removeButton]})).status, 201);
  assert.deepEqual(writes[0].tree.map(file => file.path), ['_data/buttons.yml']);
  assert.doesNotMatch(writes[0].tree[0].content, /solid\.svg/);
});

test('multiline notes stay quoted in the pull request and out of directory files', async t => {
  const writes = mock(t);
  const actions = [{...changes[7], note: 'First line\r\n# Follow up\n\nAsk @owner'}];
  assert.equal(plan(source, actions).steps[0].note, 'First line\n# Follow up\n\nAsk @owner');
  assert.equal((await send({...payload, actions})).status, 201);
  assert.ok(writes.at(-1).body.includes('\n   > First line  \n   > &#35; Follow up  \n   >   \n   > Ask &#64;owner'));
  assert.doesNotMatch(JSON.stringify(writes[0].tree), /First line|Follow up|owner/);
});

test('builds a single reviewed proposal with server-selected paths, replacements and public notes', async t => {
  const writes = mock(t, {permission: 'admin'});
  const response = await send({...payload, directory: {}, branch: 'main', login: 'impostor'});
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), {number: 10});
  assert.deepEqual(writes.map(w => w.path), ['/git/trees', '/git/commits', '/git/refs', '/pulls']);
  const [tree, commit, ref, pr] = writes;
  assert.deepEqual(commit.parents, [revision]);
  assert.equal(tree.base_tree, 'base');
  assert.deepEqual(tree.tree.map(row => row.path), ['_data/categories.yml', '_data/tags.yml', '_data/browse.yml',
    '_data/merchants/ABCD1234.json', '_data/merchants/BCDE2345.json']);
  assert.ok(tree.tree[1].content.includes('name: "Painting & \\"drawing\\""'));
  assert.equal(tree.tree[4].sha, null);
  assert.equal(JSON.parse(tree.tree[3].content).submitted_on, source.merchants[0].submitted_on);
  assert.match(ref.ref, /^refs\/heads\/maintenance\/[a-f0-9]{24}$/);
  assert.equal(ref.ref, 'refs/heads/' + pr.head);
  assert.equal(pr.base, 'main');
  assert.match(pr.body, /writer/);
  assert.match(pr.body, /Closed/);
  assert.match(pr.body, /\n\nOnce this pull request is merged, GitHub Pages will rebuild the site\. .*a few minutes.*live site\.$/);
  assert.doesNotMatch(JSON.stringify(tree.tree), /Closed|Ask @owner/);
  assert.doesNotMatch(pr.body, /@owner|#98|impostor|secret/);
});

test('image replacements must decode as still WebP before creating a blob', async t => {
  const writes = mock(t);
  const replace = image => send({...payload, actions: [{...changes[6], changes: {image: 'data:image/webp;base64,' + image}}]});
  assert.equal((await replace('AAAA')).status, 400);
  assert.equal(writes.length, 0);
  const webp = 'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAgA0JaQAA3AA/vuUAAA=';
  assert.equal((await replace(webp)).status, 201);
  assert.equal(writes[0].content, webp);
  const [record, image] = writes[1].tree;
  assert.match(image.path, /^assets\/img\/merchants\/ABCD1234-[a-f0-9]{16}\.webp$/);
  assert.equal(JSON.parse(record.content).image, image.path.split('/').pop());
});

test('a retry finds the existing PR without writing again', async t => {
  const writes = mock(t, {existing: [{number: 23}]});
  assert.deepEqual(await (await send(payload)).json(), {number: 23});
  assert.deepEqual(writes, []);
});
