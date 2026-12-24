import { plan, suggestCategoryId, nextTagId, maxTagId, merchantLimits, buttonNameLimit, buttonRows } from './maintenance-model.js';
import { buttonSvg, readButtonFile } from './button-art.js';
import { resize } from './merchant-image.js';
import { renderTurnstile } from './turnstile.js';

const el = id => document.getElementById(id);
const page = document.querySelector('.maintenance');
const configured = page.dataset.endpoint && page.dataset.sitekey;
const form = el('editor');
const fields = el('fields');
const status = el('status');
const draftKey = 'maintenance:' + location.pathname;
const callback = new URLSearchParams(location.search);
if (callback.has('code') || callback.has('state') || callback.has('error')) {
  history.replaceState(null, '', location.pathname);
}
let source, result, verification, actions = [];

function node(tag, content, className) {
  const item = document.createElement(tag);
  if (content) item.textContent = content;
  if (className) item.className = className;
  return item;
}

function message(value) {
  status.textContent = value;
  if (value) status.focus();
}

function button(label, click) {
  const control = node('button', label, 'text-button');
  control.type = 'button';
  control.onclick = click;
  return control;
}

function field(title, input, parent = fields) {
  const label = node('label', title);
  label.append(input);
  parent.append(label);
  return input;
}

function input(title, name, value, maxLength, type = 'text', required = true, parent) {
  const control = node(type === 'textarea' ? 'textarea' : 'input');
  if (type === 'textarea') control.rows = 3;
  else control.type = type;
  Object.assign(control, {name, value, maxLength, required});
  return field(title, control, parent);
}

function select(title, name, options, value = '', parent, required = true) {
  const control = node('select');
  Object.assign(control, {name, required});
  control.add(new Option(required ? 'Choose…' : 'None', ''));
  for (const option of options) control.add(new Option(option.name, option.id));
  control.value = value;
  return field(title, control, parent);
}

function hint(value, parent = fields) {
  parent.append(node('p', value, 'caption'));
}

function render(next) {
  // Reserve space for the OAuth fields and the Turnstile token.
  if (new Blob([JSON.stringify(next)]).size > 3 * 1024 * 1024 - 4096) {
    throw new Error('This proposal is too large. Submit the existing actions first.');
  }
  const preview = plan(source, next);
  actions = next;
  result = preview;
  const {directory, changed, steps} = result;
  for (const [group, list] of Object.entries({category: directory.categories, tag: directory.tags, merchant: directory.merchants})) {
    el(group + '-count').textContent = list.length;
  }
  el('button-count').textContent = buttonRows(directory).length;
  el('total').textContent = actions.length + (actions.length === 1 ? ' action' : ' actions');
  el('proposal').hidden = actions.length === 0;
  el('actions').replaceChildren();
  steps.forEach(({summary, note}, index) => {
    const li = node('li', summary);
    if (note) li.append(node('p', note));
    const controls = node('div', '', 'action-buttons');
    controls.append(button('Edit action', () => start(actions[index].type, index)), button('Discard', () => {
      try {
        render(actions.filter((_, i) => i !== index));
        message('');
        closeEditor();
      } catch (error) {
        message('A later action depends on this one. Edit or discard that action first. ' + error.message);
      }
    }));
    li.append(controls);
    el('actions').append(li);
  });
  const updates = new Map(directory.merchants.map(m => [m.id, m]));
  const count = source.merchants.filter(m => JSON.stringify(m) !== JSON.stringify(updates.get(m.id)) ||
    source.cover.includes(m.id) !== directory.cover.includes(m.id)).length;
  el('impact').textContent = !actions.length ? '' : !changed.length ? 'These actions cancel each other out.' :
    [changed.includes('categories') && 'Categories', changed.includes('tags') && 'Tags',
      count && (count + (count === 1 ? ' merchant' : ' merchants')),
      changed.includes('buttons') && 'Payment buttons'].filter(Boolean).join(' · ');
}

function prepareSubmission() {
  el('submit').disabled = !result.changed.length || !configured || source.revision === 'local';
  if (configured && actions.length && !verification) {
    verification = renderTurnstile(page.dataset.sitekey, 'maintenance', source.revision === 'local', message);
  }
}

function closeEditor() {
  form.hidden = el('cancel').hidden = true;
  el('choices').hidden = false;
  el('action-title').textContent = 'New action';
  for (const control of el('actions').querySelectorAll('button')) control.disabled = false;
  prepareSubmission();
  el('action-title').focus();
}

function categoryFields(data, a, row) {
  if (a.type === 'remove-category') {
    const remaining = data.categories.filter(c => c !== row);
    if (!remaining.length) throw new Error('The directory needs at least one category.');
    select('Move tags and listings to', 'target', remaining, a.target);
    hint('The two General tags will merge. Other tags move with their listings.');
    return;
  }
  const name = input('Category name', 'name', a.name ?? row?.name ?? '', 52);
  if (!row) {
    const slug = input('Category ID', 'id', a.id || suggestCategoryId(data, name.value), 60);
    slug.pattern = '[a-z][a-z0-9]*(?:\\x2d[a-z0-9]+)*';
    let custom = !!a.id;
    slug.oninput = () => { custom = !!slug.value; };
    name.oninput = slug.onblur = () => {
      if (!custom) slug.value = suggestCategoryId(data, name.value);
    };
  } else {
    hint('The category keeps its ID (' + row.id + '). Renaming it also updates its General tag.');
  }
  input('Examples shown below the category name', 'hint', a.hint ?? row?.hint ?? '', 90).placeholder = 'e.g. Cards, stationery, art prints';
}

function tagFields(data, a, row) {
  if (a.type === 'remove-tag') {
    select('Replace with', 'target', data.tags.filter(t => t !== row), a.target);
    const count = data.merchants.filter(m => m.tags.includes(row.id)).length;
    hint(count + (count === 1 ? ' listing uses' : ' listings use') +
      ' this tag. Old links will follow the replacement. Duplicate assignments will be removed.');
    return;
  }
  const name = input('Tag name', 'name', a.name ?? row?.name ?? '', 60);
  if (!row) {
    const min = nextTagId(data);
    const id = input('Tag ID', 'newId', a.newId ?? min, 10, 'number');
    id.min = min;
    id.max = maxTagId;
  }
  const category = select('Category', 'category', data.categories, a.category ?? row?.category);
  if (row?.general) {
    name.readOnly = true;
    category.disabled = true;
    hint('Edit the category to rename its General tag.');
  }
  input('Search terms (optional)', 'aliases', a.aliases ?? row?.aliases?.join(', ') ?? '', 620, 'text', false);
  hint('Separate up to ten search terms with commas.');
}

function merchantFields(data, a, row) {
  const m = {...row, cover: data.cover.includes(row.id), ...a.changes};
  if (a.type === 'remove-merchant') {
    hint(m.url);
    hint('This removes the listing and any cropping preference. Its image file stays in the repository.');
    return;
  }
  input('Merchant name', 'name', m.name, merchantLimits.name);
  input('Website', 'url', m.url, merchantLimits.url, 'url');
  input('Description', 'description', m.description.trim(), merchantLimits.description, 'textarea');
  input('ARRR payment instructions', 'payment', m.payment || '', merchantLimits.payment, 'textarea', false);
  const categories = new Map(data.categories.map(item => [item.id, item.name]));
  select('Category and subcategory', 'tags', data.tags.map(tag => ({
    id: tag.id, name: categories.get(tag.category) + ' › ' + (tag.general ? 'General' : tag.name)
  })), m.tags[0]);
  const display = node('details');
  display.append(node('summary', 'Listing image'));
  const photo = node('img', '', 'photo');
  photo.alt = m.name;
  const preview = image => image.startsWith('data:image/webp;base64,') ? image : 'assets/img/merchants/' + encodeURIComponent(image);
  photo.src = preview(m.image);
  display.append(photo);
  const upload = node('input');
  Object.assign(upload, {type: 'file', accept: 'image/jpeg,image/png,image/webp'});
  field('Replace image (optional)', upload, display);
  hint('Use a 1200 × 600 px image if possible. JPEG, PNG or WebP up to 10 MB. Only upload images you can publish.', display);
  const replacement = node('input');
  Object.assign(replacement, {type: 'hidden', name: 'replacement', value: a.changes?.image || ''});
  const revert = button('Keep previous image', () => {
    upload.value = replacement.value = '';
    photo.src = preview(row.image);
    revert.hidden = true;
  });
  revert.hidden = !replacement.value;
  display.append(replacement, revert);
  upload.onchange = async () => {
    const file = upload.files[0];
    if (!file) return;
    el('problem').textContent = '';
    form.inert = el('save').disabled = el('cancel').disabled = true;
    try {
      const blob = await resize(file);
      const reader = new FileReader();
      const url = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      replacement.value = photo.src = url;
      revert.hidden = false;
    } catch (error) {
      upload.value = '';
      el('problem').textContent = error.name === 'Error' ? error.message : 'Choose a readable image.';
    } finally {
      form.inert = el('save').disabled = el('cancel').disabled = false;
    }
  };
  const cover = node('input');
  Object.assign(cover, {type: 'checkbox', name: 'cover', checked: m.cover});
  const label = node('label', '', 'check');
  label.append(cover, 'Crop photo to fill the frame');
  display.append(label);
  cover.onchange = () => { photo.style.objectFit = cover.checked ? 'cover' : 'contain'; };
  cover.onchange();
  fields.append(display);
}

function buttonFields(data, a, row, artwork) {
  const preview = node('img', '', 'button-preview');
  const show = svg => { preview.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); };
  if (row) {
    preview.alt = row.name;
    if (artwork.has(row.id)) show(artwork.get(row.id));
    else preview.src = 'button/' + encodeURIComponent(row.id);
    fields.append(preview);
    hint('This removes ' + row.name + ' from ' + row.group + '. Published SVG links will keep working.');
    return;
  }

  const group = select('Button type', 'group', [
    {id: 'Payments', name: 'Payment'}, {id: 'Donations', name: 'Donation'}
  ], a.group || 'Payments');
  const name = input('Design name', 'name', a.name || '', buttonNameLimit);
  name.placeholder = 'e.g. Deep Sea Gold';
  let drawing = a.artwork;
  const upload = node('input');
  Object.assign(upload, {type: 'file', accept: '.svg,image/svg+xml', required: !drawing});
  field(drawing ? 'Replace SVG artwork (optional)' : 'SVG artwork', upload);
  hint('Use a wide SVG up to 128 KB with a viewBox. Convert text to paths. Leave out scripts, styles, linked files and embedded images.');
  const sample = node('a', 'Download a sample SVG', 'text-button');
  group.onchange = () => {
    const example = buttonRows(source).find(row => row.group === group.value);
    sample.hidden = !example;
    if (example) {
      sample.href = 'button/' + encodeURIComponent(example.id);
      sample.download = example.id;
    }
  };
  group.onchange();
  fields.append(sample);
  preview.alt = 'Button preview';
  fields.append(preview);
  function update(image) {
    if (image) show(buttonSvg(image, group.value === 'Donations' ? 'donate-preview.svg' : 'pay-preview.svg', name.value));
    preview.hidden = !image;
    drawing = image;
    upload.required = !image;
  }
  update(drawing);
  upload.onchange = async () => {
    const file = upload.files[0];
    if (!file) return update(a.artwork);
    form.inert = el('save').disabled = el('cancel').disabled = true;
    el('problem').textContent = '';
    try {
      update(await readButtonFile(file));
    } catch (error) {
      upload.value = '';
      update(a.artwork);
      el('problem').textContent = error.message;
    } finally {
      form.inert = el('save').disabled = el('cancel').disabled = false;
    }
  };
  return () => drawing;
}

function start(type, index = actions.length) {
  message('');
  const action = actions[index] || {type};
  const [verb, group] = type.split('-');
  const {directory: data, artwork} = plan(source, actions.slice(0, index));
  const kind = group === 'button' ? 'payment button' : group;
  const title = verb[0].toUpperCase() + verb.slice(1) + ' ' + kind;
  el('action-title').textContent = title;
  el('choices').hidden = true;
  form.hidden = el('cancel').hidden = false;
  el('submit').disabled = true;
  for (const control of el('actions').querySelectorAll('button')) control.disabled = true;
  el('save').textContent = actions[index] ? 'Save action' : 'Add to proposal';
  el('selection').replaceChildren();
  form.elements.note.value = action.note || '';
  let selected, readArtwork;
  function populate(row) {
    selected = row;
    fields.replaceChildren();
    el('problem').textContent = '';
    el('finish').hidden = verb !== 'add' && !row;
    if (el('finish').hidden) return;
    const initial = row?.id === action.id || verb === 'add' ? action : {type};
    try {
      if (group === 'button') readArtwork = buttonFields(data, initial, row, artwork);
      else ({category: categoryFields, tag: tagFields, merchant: merchantFields})[group](data, initial, row);
    } catch (error) {
      hint(error.message);
      el('finish').hidden = true;
    }
  }
  if (verb === 'add') {
    populate();
  } else {
    const items = {category: data.categories, tag: data.tags, merchant: data.merchants, button: buttonRows(data)}[group]
      .filter(row => !(verb === 'remove' && row.general))
      .sort((a, b) => a.name.localeCompare(b.name));
    let options = items;
    if (group === 'merchant') options = items.map(m => ({id: m.id, name: m.name + ' · ' + m.id}));
    if (group === 'button') options = items.map(b => ({id: b.id, name: b.group + ' · ' + b.name}))
      .sort((a, b) => a.name.localeCompare(b.name));
    const picker = select('Choose a ' + kind, 'current', options, action.id, el('selection'));
    if (type === 'remove-tag') hint('To remove a General tag, remove its category.', el('selection'));
    picker.onchange = () => populate(items.find(row => String(row.id) === picker.value));
    picker.onchange();
  }
  el('action-title').focus();
  form.onsubmit = event => {
    event.preventDefault();
    if (el('finish').hidden) return;
    const values = new FormData(form);
    const next = {type, note: values.get('note').trim()};
    if (selected) next.id = selected.id;
    if (verb === 'remove') {
      if (group === 'tag') next.target = Number(values.get('target'));
      if (group === 'category') next.target = values.get('target');
    } else if (group === 'button') {
      next.name = values.get('name');
      next.group = values.get('group');
      next.artwork = readArtwork();
    } else if (group === 'category') {
      if (!selected) next.newId = action.newId ?? nextTagId(data);
      next.id = selected?.id || values.get('id');
      next.name = values.get('name');
      next.hint = values.get('hint');
    } else if (group === 'tag') {
      if (!selected) next.newId = Number(values.get('newId'));
      next.category = values.get('category') ?? selected.category;
      next.name = values.get('name');
      next.aliases = values.get('aliases');
    } else {
      const changes = {};
      for (const key of ['name', 'url', 'description', 'payment']) {
        const value = values.get(key).trim();
        if (value !== (selected[key] || '').trim()) changes[key] = value;
      }
      const tag = Number(values.get('tags'));
      if (tag !== selected.tags[0]) changes.tags = [tag];
      if (values.get('replacement')) changes.image = values.get('replacement');
      if (values.has('cover') !== data.cover.includes(selected.id)) changes.cover = values.has('cover');
      next.changes = changes;
    }
    const list = [...actions];
    list[index] = next;
    try {
      render(list);
      closeEditor();
      el('proposal-title').focus();
    } catch (error) {
      el('problem').textContent = error.message;
    }
  };
}

async function request(body) {
  let response, data;
  try {
    response = await fetch(page.dataset.endpoint + '/maintenance', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
      redirect: 'error', referrerPolicy: 'strict-origin', credentials: 'omit', signal: AbortSignal.timeout(60000)
    });
    data = await response.json();
  } catch {
    throw new Error('Cannot reach the maintenance Worker. Check the Cloudflare deployment and try again. Your proposal is still here.');
  }
  if (!response.ok) throw new Error(data.error || 'Submission failed.');
  return data;
}

const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));

async function signIn() {
  if (el('submit').disabled || !form.hidden || !result.changed.length) return;
  const token = verification?.token();
  if (!token) return message('Complete the verification before signing in to GitHub.');
  page.querySelector('.workspace').inert = true;
  message('Connecting to GitHub…');
  try {
    const {clientId, redirect} = await request({start: true});
    if (redirect !== location.origin + location.pathname || !clientId) {
      throw new Error('Submit from the configured GitHub Pages site.');
    }
    const state = random(), verifier = random();
    const challenge = encode(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    // Keep the single-use token with the draft only for this same-tab redirect.
    sessionStorage.setItem(draftKey, JSON.stringify({actions, revision: source.revision, verifier, state, token}));
    const query = new URLSearchParams({client_id: clientId, redirect_uri: redirect, state,
      code_challenge: challenge, code_challenge_method: 'S256'});
    location.assign('https://github.com/login/oauth/authorize?' + query);
  } catch (error) {
    page.querySelector('.workspace').inert = false;
    message(error.message);
  }
}

async function load() {
  const snapshot = await fetch('maintenance.json', {cache: 'no-store'});
  if (!snapshot.ok) throw new Error('Could not load the directory. Reload to try again.');
  source = await snapshot.json();
  const workspace = page.querySelector('.workspace');
  workspace.hidden = false;
  render([]);
  message(configured ? '' : 'Maintenance submissions are disabled on this site.');
  for (const control of document.querySelectorAll('[data-action]')) control.onclick = () => start(control.dataset.action);
  el('cancel').onclick = closeEditor;
  el('submit').onclick = signIn;
  if (source.revision === 'local') {
    el('submit-area').querySelector('p:last-child').textContent = 'Local preview. Submit proposals from the published directory.';
    return;
  }
  if (!configured || (!callback.has('state') && !callback.has('code') && !callback.has('error'))) return;

  const draft = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
  if (!draft || draft.state !== callback.get('state')) throw new Error('GitHub sign-in could not be verified. Please start again.');
  sessionStorage.removeItem(draftKey);
  render(draft.actions);
  if (draft.revision !== source.revision) throw new Error('The directory changed during sign-in. Review each action and submit again.');
  if (!callback.get('code')) throw new Error('Sign-in canceled. Your proposal is still here.');
  message('Checking GitHub access and opening the pull request…');
  workspace.inert = true;
  try {
    const {number} = await request({code: callback.get('code'), verifier: draft.verifier, 'cf-turnstile-response': draft.token,
      revision: draft.revision, actions: draft.actions});
    if (!Number.isSafeInteger(number)) throw new Error('No pull request number returned. Check open pull requests.');
    workspace.querySelector('.composer').hidden = el('submit-area').hidden = true;
    for (const group of document.querySelectorAll('.action-buttons')) group.hidden = true;
    const link = node('a', 'Review pull request #' + number + ' ↗');
    link.href = page.dataset.repo + '/pull/' + number;
    message('Proposal submitted. ');
    status.append(link);
    status.append(' · ', Object.assign(node('a', 'Start another proposal'), {href: location.pathname}));
  } finally {
    workspace.inert = false;
  }
}

function pullRow(pr, state) {
  if (!Number.isSafeInteger(pr.number) || pr.number < 1 || typeof pr.title !== 'string') {
    throw new Error('Invalid pull request.');
  }
  const row = node('li');
  const details = node('div');
  const title = node('a', '', 'pull-title');
  title.href = page.dataset.repo + '/pull/' + pr.number;
  title.target = '_blank';
  title.rel = 'noopener noreferrer';
  title.append(node('span', '#' + pr.number), node('bdi', pr.title), ' ↗');

  const status = pr.merged_at ? 'Merged' : state === 'closed' ? 'Closed' : pr.draft ? 'Draft' : 'Open';
  const meta = node('p', '', 'caption');
  meta.append(node('span', status, 'pull-state ' + status.toLowerCase()));
  if (pr.user?.login) meta.append(' · @' + pr.user.login);
  const date = new Date(pr.merged_at || pr.closed_at || pr.created_at);
  if (Number.isFinite(date.getTime())) {
    const time = node('time', date.toLocaleDateString('en', {dateStyle: 'medium'}));
    time.dateTime = date.toISOString();
    meta.append(' · ', time);
  }
  details.append(title, meta);
  row.append(details);
  if (state === 'open' && /^listing\/[a-f0-9]{24}$/.test(pr.head?.ref)) {
    const review = node('a', 'Review listing', 'review-listing');
    review.href = el('pulls').dataset.review + '?pr=' + pr.number;
    review.target = '_blank';
    review.rel = 'noopener noreferrer';
    row.append(review);
  }
  return row;
}

function setupPullRequests() {
  const pulls = el('pulls');
  const tabs = [...pulls.querySelectorAll('[role="tab"]')];
  const api = 'https://api.github.com/repos' + new URL(page.dataset.repo).pathname + '/pulls';
  for (const tab of tabs) {
    const panel = el(tab.getAttribute('aria-controls'));
    const state = panel.dataset.state;
    const list = panel.querySelector('ul');
    const notice = panel.querySelector('[role="status"]');
    const more = panel.querySelector('button');
    let nextPage = 1;

    // Each tab keeps its own results and pagination, even if the other tab is active.
    async function loadMore() {
      if (more.disabled) return;
      more.disabled = true;
      notice.textContent = 'Loading ' + state + ' pull requests…';
      try {
        const query = new URLSearchParams({state, sort: 'updated', direction: 'desc', per_page: 10, page: nextPage});
        const response = await fetch(api + '?' + query, {
          credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
          headers: {Accept: 'application/vnd.github+json'}, signal: AbortSignal.timeout(15000)
        });
        if (!response.ok) throw new Error('GitHub request failed.');
        const rows = (await response.json()).map(pr => pullRow(pr, state));
        list.append(...rows);
        nextPage++;
        notice.textContent = list.children.length ? '' : 'No ' + state + ' pull requests.';
        more.hidden = !response.headers.get('Link')?.includes('rel="next"');
        more.textContent = 'Load more';
      } catch {
        const link = node('a', 'View on GitHub ↗');
        link.href = page.dataset.repo + '/pulls?q=is%3Apr+is%3A' + state;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        notice.replaceChildren('Couldn’t load ' + state + ' pull requests. ', link);
        more.textContent = 'Try again';
        more.hidden = false;
      } finally {
        more.disabled = false;
      }
    }
    more.onclick = loadMore;
    tab.onclick = () => {
      for (const item of tabs) {
        item.setAttribute('aria-selected', String(item === tab));
        item.tabIndex = item === tab ? 0 : -1;
        el(item.getAttribute('aria-controls')).hidden = item !== tab;
      }
      if (nextPage === 1) loadMore();
    };
    tab.onkeydown = event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs[1] : tabs.find(item => item !== tab);
      next.focus();
      next.click();
    };
  }
  pulls.hidden = false;
  tabs[0].click();
}

load().catch(error => {
  // A canceled sign-in or expired token leaves the proposal available for retry.
  if (actions.length) prepareSubmission();
  message(error.message);
}).finally(setupPullRequests);
