import { plan, nextTagId } from './maintenance-model.js';
import { resize } from './merchant-image.js';

const el = id => document.getElementById(id);
const page = document.querySelector('.maintenance');
const form = el('editor');
const fields = el('fields');
const status = el('status');
const draftKey = 'maintenance:' + location.pathname;
const callback = new URLSearchParams(location.search);
if (callback.has('code') || callback.has('state') || callback.has('error')) {
  history.replaceState(null, '', location.pathname);
}
let source, result, actions = [];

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
  if (new Blob([JSON.stringify(next)]).size > 3 * 1024 * 1024 - 1024) {
    throw new Error('This proposal is too large. Submit the existing actions first.');
  }
  const preview = plan(source, next);
  actions = next;
  result = preview;
  const {directory, changed, steps} = result;
  for (const [group, list] of Object.entries({category: directory.categories, tag: directory.tags, merchant: directory.merchants})) {
    el(group + '-count').textContent = list.length;
  }
  el('total').textContent = actions.length + (actions.length === 1 ? ' action' : ' actions');
  el('empty').hidden = !!actions.length;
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
      count && (count + (count === 1 ? ' merchant' : ' merchants'))].filter(Boolean).join(' · ');
  el('submit').disabled = !changed.length || !form.hidden || !page.dataset.endpoint || source.revision === 'local';
}

function closeEditor() {
  form.hidden = el('cancel').hidden = true;
  el('choices').hidden = false;
  el('action-title').textContent = 'New action';
  for (const control of el('actions').querySelectorAll('button')) control.disabled = false;
  el('submit').disabled = !result.changed.length || !page.dataset.endpoint || source.revision === 'local';
  el('action-title').focus();
}

function categoryFields(data, a, row) {
  if (a.type === 'remove-category') {
    const remaining = data.categories.filter(c => c !== row);
    if (!remaining.length) throw new Error('The directory needs at least one category.');
    select('Move tags and listings to', 'target', remaining, a.target);
    hint('The two General tags will merge. Listings keep their other tags.');
    return;
  }
  const name = input('Category name', 'name', a.name ?? row?.name ?? '', 52);
  if (!row) {
    const slug = input('Category ID', 'id', a.id || '', 60);
    slug.pattern = '[a-z][a-z0-9]*(?:\\x2d[a-z0-9]+)*';
    let custom = !!a.id;
    slug.oninput = () => { custom = !!slug.value; };
    name.oninput = () => {
      if (!custom) slug.value = name.value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    };
    hint('This permanent ID is used in links. A General tag will be added automatically.');
  } else {
    hint('The category keeps its ID (' + row.id + '). Renaming it also updates its General tag.');
  }
  input('Examples shown in the directory', 'hint', a.hint ?? row?.hint ?? '', 90).placeholder = 'e.g. Cards, stationery, art prints';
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
  input('Merchant name', 'name', m.name, 35);
  const url = input('Website', 'url', m.url, 500, 'url');
  input('Description', 'description', m.description.trim(), 160, 'textarea');
  const payment = input('ARRR payment instructions', 'payment', m.payment || '', 160, 'textarea', false);
  select('Primary tag', 'tags', data.tags, m.tags[0]);
  const extra = node('details');
  extra.open = m.tags.length > 1;
  extra.append(node('summary', 'Additional tags (' + (m.tags.length - 1) + ' of 5)'));
  for (let i = 1; i < 6; i++) select('Additional tag ' + i, 'tags', data.tags, m.tags[i], extra, false);
  extra.onchange = () => {
    const count = [...extra.querySelectorAll('select')].filter(s => s.value).length;
    extra.querySelector('summary').textContent = 'Additional tags (' + count + ' of 5)';
  };
  const display = node('details');
  display.append(node('summary', 'Payment verification and image'));
  const date = input('ARRR payment verified on', 'confirmed_on', m.confirmed_on || '', 10, 'date', false, display);
  date.max = new Date().toISOString().slice(0, 10);
  hint('Enter a date only after independently verifying payment. Changing the website or instructions clears this date.', display);
  url.oninput = payment.oninput = () => { date.value = ''; };
  const photo = node('img', '', 'photo');
  photo.alt = m.name;
  const preview = image => image.startsWith('data:image/webp;base64,') ? image : 'assets/img/merchants/' + encodeURIComponent(image);
  photo.src = preview(m.image);
  display.append(photo);
  const upload = node('input');
  Object.assign(upload, {type: 'file', accept: 'image/jpeg,image/png,image/webp'});
  field('Replace image (optional)', upload, display);
  hint('JPEG, PNG or WebP up to 10 MB. Only upload images you can publish.', display);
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
  fields.append(extra, display);
}

function start(type, index = actions.length) {
  message('');
  const action = actions[index] || {type};
  const [verb, group] = type.split('-');
  const data = plan(source, actions.slice(0, index)).directory;
  const title = verb[0].toUpperCase() + verb.slice(1) + ' ' + group;
  el('action-title').textContent = title;
  el('choices').hidden = true;
  form.hidden = el('cancel').hidden = false;
  el('submit').disabled = true;
  for (const control of el('actions').querySelectorAll('button')) control.disabled = true;
  el('save').textContent = actions[index] ? 'Save action' : 'Add to proposal';
  el('selection').replaceChildren();
  form.elements.note.value = action.note || '';
  let selected;
  function populate(row) {
    selected = row;
    fields.replaceChildren();
    el('problem').textContent = '';
    el('finish').hidden = verb !== 'add' && !row;
    if (el('finish').hidden) return;
    const initial = row?.id === action.id || verb === 'add' ? action : {type};
    try {
      ({category: categoryFields, tag: tagFields, merchant: merchantFields})[group](data, initial, row);
    } catch (error) {
      hint(error.message);
      el('finish').hidden = true;
    }
  }
  if (verb === 'add') {
    populate();
  } else {
    const items = {category: data.categories, tag: data.tags, merchant: data.merchants}[group]
      .filter(row => !(verb === 'remove' && row.general))
      .sort((a, b) => a.name.localeCompare(b.name));
    const options = group === 'merchant' ? items.map(m => ({id: m.id, name: m.name + ' · ' + m.id})) : items;
    const picker = select('Choose a ' + group, 'current', options, action.id, el('selection'));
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
    if (verb === 'add') next.newId = action.newId ?? nextTagId(data);
    if (verb === 'remove') {
      if (group === 'tag') next.target = Number(values.get('target'));
      if (group === 'category') next.target = values.get('target');
    } else if (group === 'category') {
      next.id = selected?.id || values.get('id');
      next.name = values.get('name');
      next.hint = values.get('hint');
    } else if (group === 'tag') {
      next.category = values.get('category') ?? selected.category;
      next.name = values.get('name');
      next.aliases = values.get('aliases');
    } else {
      const changes = {};
      for (const key of ['name', 'url', 'description', 'payment', 'confirmed_on']) {
        const value = values.get(key).trim();
        if (value !== (selected[key] || '').trim()) changes[key] = value;
      }
      const tags = values.getAll('tags').filter(Boolean).map(Number);
      if (String(tags) !== String(selected.tags)) changes.tags = tags;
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
  if (!form.hidden || !result.changed.length) return;
  page.querySelector('.workspace').inert = true;
  message('Connecting to GitHub…');
  try {
    const {clientId, redirect} = await request({start: true});
    if (redirect !== location.origin + location.pathname || !clientId) {
      throw new Error('Submit from the configured GitHub Pages site.');
    }
    const state = random(), verifier = random();
    const challenge = encode(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    sessionStorage.setItem(draftKey, JSON.stringify({actions, revision: source.revision, verifier, state}));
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
  message(page.dataset.endpoint ? '' : 'Maintenance submissions are disabled on this site.');
  for (const control of document.querySelectorAll('[data-action]')) control.onclick = () => start(control.dataset.action);
  el('cancel').onclick = closeEditor;
  el('submit').onclick = signIn;
  if (source.revision === 'local') {
    el('submit-area').querySelector('p:last-child').textContent = 'Local preview. Submit proposals from the published directory.';
    return;
  }
  if (!callback.has('state') && !callback.has('code') && !callback.has('error')) return;

  const draft = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
  if (!draft || draft.state !== callback.get('state')) throw new Error('GitHub sign-in could not be verified. Please start again.');
  sessionStorage.removeItem(draftKey);
  render(draft.actions);
  if (draft.revision !== source.revision) throw new Error('The directory changed during sign-in. Review each action and submit again.');
  if (!callback.get('code')) throw new Error('Sign-in canceled. Your proposal is still here.');
  message('Checking GitHub access and opening the pull request…');
  workspace.inert = true;
  try {
    const {number} = await request({code: callback.get('code'), verifier: draft.verifier,
      revision: draft.revision, actions: draft.actions});
    if (!Number.isSafeInteger(number)) throw new Error('No pull request number returned. Check open pull requests.');
    workspace.querySelector('.composer').hidden = el('submit-area').hidden = true;
    workspace.classList.add('sent');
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

load().catch(error => message(error.message));
