// The editor previews the same ordered operations the Worker applies to a fresh
// snapshot. Only the Worker decides which repository files can change.
import { ArtworkError, buttonSvg } from './button-art.js';

export class PlanError extends Error {}
export const merchantLimits = {name: 35, url: 500, description: 320, payment: 160};
export const buttonNameLimit = 40;

function check(valid, message) {
  if (!valid) throw new PlanError(message);
}

function text(value, max, field, {optional = false, multiline = false} = {}) {
  if (multiline && typeof value === 'string') value = value.replace(/\r\n?/g, '\n');
  check(typeof value === 'string' && value.isWellFormed() &&
    !/[\p{Cc}\p{Bidi_Control}\u2028\u2029]/u.test(multiline ? value.replaceAll('\n', '') : value) &&
    (optional || value.trim()) && value.length <= max,
    'Check ' + field + ' (up to ' + max + ' characters' + (multiline ? '' : ', one line') + ').');
  return value.trim();
}

function label(value, other, kind) {
  const name = text(value, 60, kind + ' name');
  check(!name.includes(',') && name.toLowerCase() !== 'general', 'Avoid commas and the reserved name General.');
  check(!other.some(row => row.name.toLowerCase() === name.toLowerCase()), 'This ' + kind + ' name is already taken.');
  return name;
}

function get(rows, id, kind) {
  const row = rows.find(item => item.id === id);
  check(row, 'Choose an existing ' + kind + '. Check earlier actions for removals.');
  return row;
}

function optional(row, field, value) {
  if (value?.length) row[field] = value;
  else delete row[field];
}

const reservedCategoryId = /^(yes|no|true|false|on|off|null|n|y)$/;

function slug(name) {
  return name.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function suggestCategoryId({categories}, name) {
  let base = slug(name) || 'new-category';
  if (/^\d/.test(base) || reservedCategoryId.test(base)) base = 'category-' + base;
  let id = base.slice(0, 60).replace(/-$/, '');
  for (let i = 2; categories.some(c => c.id === id); i++) {
    const suffix = '-' + i;
    id = base.slice(0, 60 - suffix.length).replace(/-$/, '') + suffix;
  }
  return id;
}

export const maxTagId = 2147483646;

export function nextTagId({categories, tags}) {
  return 1 + Math.max(...tags.map(tag => tag.id), ...[...categories, ...tags].flatMap(row => row.legacy_ids || []));
}

function insertTag(data, action, category, name, general = false) {
  // Reserve the ID in the action. Dropping an earlier action must never make
  // an existing selection point at a different new tag.
  const id = action.newId;
  const min = nextTagId(data);
  check(Number.isSafeInteger(id) && id >= min && id <= maxTagId,
    'Choose a tag ID between ' + min + ' and ' + maxTagId + '.');
  const tag = {id, name, category};
  if (general) tag.general = true;
  data.tags.push(tag);
  return tag;
}

function mergeTag(data, tag, target) {
  check(tag !== target, 'Choose a different replacement tag.');
  target.legacy_ids = [...(target.legacy_ids || []), tag.id, ...(tag.legacy_ids || [])];
  data.tags.splice(data.tags.indexOf(tag), 1);
  for (const merchant of data.merchants) {
    if (merchant.tags[0] === tag.id) merchant.tags = [target.id];
  }
}

function affected(data, tags) {
  const ids = new Set(tags.map(t => t.id));
  const count = data.merchants.filter(m => m.tags.some(id => ids.has(id))).length;
  return ' · ' + count + (count === 1 ? ' listing' : ' listings');
}

function categoryAction(data, a) {
  const {categories, tags} = data;
  const adding = a.type === 'add-category';
  const cat = adding ? {id: a.id} : get(categories, a.id, 'category');
  const general = tags.find(t => t.category === cat.id && t.general);
  if (a.type === 'remove-category') {
    const target = get(categories, a.target, 'destination category');
    check(target !== cat, 'Choose another category for its tags.');
    const moved = tags.filter(tag => tag.category === cat.id);
    const impact = affected(data, moved);
    mergeTag(data, general, tags.find(t => t.category === target.id && t.general));
    for (const tag of moved) tag.category = target.id;
    if (cat.legacy_ids) target.legacy_ids = [...(target.legacy_ids || []), ...cat.legacy_ids];
    categories.splice(categories.indexOf(cat), 1);
    return 'Remove category ' + cat.name + ' → ' + target.name + ' (move tags and merge General)' + impact;
  }
  const name = label(a.name, categories.filter(c => c !== cat), 'category');
  const hint = text(a.hint, 90, 'category examples');
  const fallback = label('General ' + name.toLowerCase(), tags.filter(t => t !== general), 'tag');
  if (adding) {
    check(typeof cat.id === 'string' && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(cat.id) &&
      cat.id.length <= 60 && !reservedCategoryId.test(cat.id), 'Use a lowercase category ID like outdoor-gear.');
    check(!categories.some(c => c.id === cat.id), 'This category ID is already in use.');
    categories.push({id: cat.id, name, hint});
    insertTag(data, a, cat.id, fallback, true);
    return 'Add category ' + name + ' with its General tag';
  }
  check(cat.name !== name || cat.hint !== hint, 'Change the category name or examples.');
  const old = cat.name;
  if (cat.name !== name) general.name = fallback;
  Object.assign(cat, {name, hint});
  return 'Edit category ' + old + (old === name ? ' (examples)' : ' → ' + name);
}

function tagAction(data, a) {
  const {categories, tags} = data;
  const adding = a.type === 'add-tag';
  let tag = adding ? null : get(tags, a.id, 'tag');
  if (a.type === 'remove-tag') {
    check(!tag.general, 'Remove General by merging its category.');
    const target = get(tags, a.target, 'replacement tag');
    const impact = affected(data, [tag]);
    mergeTag(data, tag, target);
    return 'Remove tag ' + tag.name + ' → ' + target.name + impact;
  }
  const category = get(categories, a.category, 'category');
  const name = label(a.name, tags.filter(t => t !== tag), 'tag');
  const seen = new Set([name.toLowerCase()]);
  const aliases = [];
  for (const value of text(a.aliases || '', 620, 'search terms', {optional: true}).split(',')) {
    if (!value.trim()) continue;
    const alias = text(value, 60, 'search term');
    if (!seen.has(alias.toLowerCase())) aliases.push(alias);
    seen.add(alias.toLowerCase());
  }
  check(aliases.length <= 10, 'Use up to ten search terms.');
  if (adding) tag = insertTag(data, a, category.id, name);
  check(!tag.general || (tag.category === category.id && tag.name === name),
    'Rename or move General through its category.');
  const before = JSON.stringify(tag);
  const old = tag.name;
  Object.assign(tag, {name, category: category.id});
  optional(tag, 'aliases', aliases);
  check(adding || before !== JSON.stringify(tag), 'Change the name, category or search terms.');
  return (adding ? 'Add tag ' : 'Edit tag ' + (old !== name ? old + ' → ' : '')) +
    name + ' in ' + category.name + (adding ? '' : affected(data, [tag]));
}

function merchantAction(data, a) {
  const m = get(data.merchants, a.id, 'merchant');
  if (a.type === 'remove-merchant') {
    check(data.merchants.length > 1, 'The directory needs at least one merchant.');
    data.merchants.splice(data.merchants.indexOf(m), 1);
    data.cover = data.cover.filter(id => id !== m.id);
    return 'Remove merchant ' + m.name + ' (' + m.id + ')';
  }
  const fields = ['name', 'url', 'description', 'tags', 'payment', 'image', 'cover'];
  const changes = a.changes;
  check(changes && typeof changes === 'object' && !Array.isArray(changes) &&
    Object.keys(changes).every(key => fields.includes(key)), 'Invalid merchant changes.');
  const old = {...m, cover: data.cover.includes(m.id)};
  for (const [key, max] of Object.entries(merchantLimits)) {
    if (key in changes) optional(m, key, text(changes[key], max, key, {optional: key === 'payment'}));
  }
  if ('url' in changes) {
    let url;
    try { url = new URL(m.url); } catch { /* Checked below. */ }
    check(url && /^https?:\/\//i.test(m.url) && !url.username && !url.password && url.href.length <= merchantLimits.url,
      'Use a full HTTP or HTTPS URL without credentials.');
    check(!data.merchants.some(other => m !== other && new URL(other.url).href === url.href),
      'Another merchant already uses this URL.');
    m.url = url.href;
  }
  if ('tags' in changes) {
    const ids = changes.tags;
    check(Array.isArray(ids) && ids.length === 1 && data.tags.some(tag => tag.id === ids[0]),
      'Choose one active subcategory.');
    m.tags = [...ids];
  }
  if ('image' in changes) {
    check(typeof changes.image === 'string' && changes.image.length <= 699075 &&
      /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(changes.image),
      'Choose a replacement WebP up to 512 KB.');
    // Only the preview holds a data URL. The Worker validates the bytes
    // and assigns the repository filename before serializing any record.
    m.image = changes.image;
  }
  if ('cover' in changes && changes.cover !== old.cover) {
    check(typeof changes.cover === 'boolean', 'Choose an image fit.');
    if (changes.cover) data.cover.push(m.id);
    else data.cover.splice(data.cover.indexOf(m.id), 1);
  }
  const updated = {...m, cover: data.cover.includes(m.id)};
  const changed = fields.filter(key => JSON.stringify(old[key]) !== JSON.stringify(updated[key]));
  check(changed.length, 'Change at least one merchant field.');
  return 'Edit merchant ' + old.name + ' (' + m.id + ') · ' +
    changed.map(key => ({cover: 'image fit', url: 'URL'})[key] || key).join(', ');
}

export function buttonRows(data) {
  return data.buttons.flatMap(group => Object.entries(group.designs).map(([id, name]) =>
    ({id, name, group: group.title})));
}

function buttonAction(data, a, artwork) {
  const rows = buttonRows(data);
  if (a.type === 'remove-button') {
    const row = get(rows, a.id, 'payment or donation button');
    check(rows.length > 1, 'Keep at least one design in the button generator.');
    delete data.buttons.find(group => group.title === row.group).designs[row.id];
    artwork.delete(row.id);
    return 'Remove ' + row.name + ' from ' + row.group + ' (' + row.id + ')';
  }
  const group = data.buttons.find(group => group.title === a.group);
  check(group && ['Payments', 'Donations'].includes(group.title), 'Choose Payments or Donations.');
  const name = text(a.name, buttonNameLimit, 'button name');
  check(!Object.values(group.designs).some(other => other.toLowerCase() === name.toLowerCase()),
    'That button name is already in ' + group.title + '.');
  // Reserve inactive artwork too. Removing a gallery entry never breaks its download URL.
  const base = (a.group === 'Donations' ? 'donate-' : 'pay-') + (slug(name) || 'button');
  let id = base + '.svg';
  for (let i = 2; data.buttonFiles.includes(id) || artwork.has(id); i++) id = base + '-' + i + '.svg';
  artwork.set(id, buttonSvg(a.artwork, id, name));
  group.designs[id] = name;
  return 'Add ' + name + ' to ' + group.title + ' (' + id + ')';
}

export function plan(source, actions) {
  check(Array.isArray(actions), 'Expected an action list.');
  const directory = structuredClone(source);
  const artwork = new Map();
  const steps = actions.map((a, i) => {
    try {
      check(a && typeof a.type === 'string', 'Choose an action.');
      const note = text(a.note ?? '', 500, 'pull request note', {optional: true, multiline: true});
      let summary;
      if (/^(add|edit|remove)-category$/.test(a.type)) summary = categoryAction(directory, a);
      else if (/^(add|edit|remove)-tag$/.test(a.type)) summary = tagAction(directory, a);
      else if (/^(edit|remove)-merchant$/.test(a.type)) summary = merchantAction(directory, a);
      else if (/^(add|remove)-button$/.test(a.type)) summary = buttonAction(directory, a, artwork);
      else throw new PlanError('Unknown action.');
      return {summary, note};
    } catch (error) {
      if (error instanceof PlanError || error instanceof ArtworkError) throw new PlanError('Action ' + (i + 1) + ' — ' + error.message);
      throw error;
    }
  });
  // Keep regular tags in display order with General last in each category.
  const order = new Map(directory.categories.map((c, i) => [c.id, i]));
  directory.tags.sort((a, b) => order.get(a.category) - order.get(b.category) || Number(!!a.general) - Number(!!b.general));
  const changed = ['categories', 'tags', 'cover', 'merchants', 'buttons'].filter(key =>
    JSON.stringify(directory[key]) !== JSON.stringify(source[key]));
  return {directory, steps, changed, artwork};
}
