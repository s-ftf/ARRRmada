import { Buffer } from 'node:buffer';

export class SubmissionError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function check(ok, message) {
  if (!ok) throw new SubmissionError(message);
}

// Canvas may add an ICC profile. Strip it, check both canvas and frame sizes,
// and reject animation, extra metadata or trailing data.
export function validateWebP(data) {
  const invalid = 'Choose a valid still WebP image up to 600 × 600 pixels.';
  check(data.length >= 26 && data.toString('latin1', 0, 4) === 'RIFF' &&
    data.readUInt32LE(4) === data.length - 8 && data.toString('latin1', 8, 12) === 'WEBP', invalid);
  let canvas, alpha = false, profileEnd;
  for (let offset = 12; offset + 8 <= data.length;) {
    const type = data.toString('latin1', offset, offset + 4);
    const size = data.readUInt32LE(offset + 4);
    const start = offset + 8;
    offset = start + size + (size % 2);
    check(size > 0 && offset <= data.length, invalid);
    if (type === 'VP8X') {
      check(start === 20 && size === 10 && !(data[start] & ~0x30), invalid);
      canvas = [1 + data.readUIntLE(start + 4, 3), 1 + data.readUIntLE(start + 7, 3)];
      continue;
    }
    if (type === 'ICCP') {
      check(canvas && start === 38 && (data[20] & 0x20), invalid);
      profileEnd = offset;
      continue;
    }
    if (canvas && (data[20] & 0x20)) check(profileEnd, invalid);
    if (type === 'ALPH') {
      check(canvas && !alpha, invalid);
      alpha = true;
      continue;
    }

    check(offset === data.length, invalid);
    let width, height;
    if (type === 'VP8L') {
      check(!alpha && size > 5 && data[start] === 0x2f && !(data[start + 4] & 0xe0), invalid);
      const bits = data.readUInt32LE(start + 1);
      width = 1 + (bits & 0x3fff);
      height = 1 + ((bits >>> 14) & 0x3fff);
    } else {
      check(type === 'VP8 ' && size > 10 && !(data[start] & 1) &&
        data.readUIntBE(start + 3, 3) === 0x9d012a, invalid);
      width = data.readUInt16LE(start + 6) & 0x3fff;
      height = data.readUInt16LE(start + 8) & 0x3fff;
    }
    check(width && width <= 600 && height && height <= 600 &&
      (!canvas || (canvas[0] === width && canvas[1] === height)), invalid);
    if (profileEnd) {
      data = Buffer.concat([data.subarray(0, 30), data.subarray(profileEnd)]);
      data.writeUInt32LE(data.length - 8, 4);
      data[20] &= ~0x20;
    }
    return data;
  }
  throw new SubmissionError(invalid);
}

export async function parseSubmission(form) {
  // The contact is displayed as inline code on GitHub, never as listing data.
  const publicEmail = form.get('public_email');
  if (publicEmail !== null) {
    const invalid = 'Enter one valid public business email or turn off email sharing.';
    check(typeof publicEmail === 'string' && publicEmail.length <= 254, invalid);
    const [local, domain, extra] = publicEmail.split('@');
    check(extra === undefined && domain?.includes('.') && local.length <= 64 &&
      local.split('.').every(part => /^[a-z0-9!#$%&'*+/=?^_{|}~-]+$/i.test(part)) &&
      domain.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part)), invalid);
  }
  const raw = form.get('listing');
  check(typeof raw === 'string' && raw.length <= 8192, 'Missing or oversized listing.');
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    throw new SubmissionError('Invalid listing JSON.');
  }
  check(input && typeof input === 'object' && !Array.isArray(input) &&
    Object.keys(input).every(key => ['name', 'url', 'description', 'payment', 'tags', 'original'].includes(key)),
    'Unexpected listing fields.');
  const { original, tags } = input;
  if (original !== undefined) {
    check(typeof original?.id === 'string' && /^[A-Za-z0-9]{8}$/.test(original.id), 'Invalid merchant ID.');
  }

  const record = {};
  for (const [key, limit] of Object.entries({name: 35, url: 500, description: 160, payment: 160})) {
    const value = input[key];
    check(typeof value === 'string' && value.trim() && value.length <= limit && value.isWellFormed() &&
      !/[\p{Cc}\p{Bidi_Control}\u2028\u2029]/u.test(value), 'Check the ' + key + ' field.');
    record[key] = value.trim();
  }
  let url;
  try { url = new URL(record.url); } catch { /* Reject below. */ }
  check(url && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
    url.href.length <= 500 && /^https?:\/\//i.test(record.url),
    'Enter a full HTTP or HTTPS address without credentials.');
  record.url = url.href;
  check(Array.isArray(tags) && tags.length >= 1 && tags.length <= 6 &&
    tags.every(id => Number.isSafeInteger(id) && id > 0) && new Set(tags).size === tags.length,
    'Choose one to six distinct subsections.');
  record.tags = tags;

  const file = form.get('image');
  let image;
  if (file !== null) {
    check(file instanceof File && file.type === 'image/webp' && file.size <= 512 * 1024,
      'The resized image must be a WebP up to 512 KB.');
    image = validateWebP(Buffer.from(await file.arrayBuffer()));
  } else {
    check(original, 'New listings need an image.');
  }
  return {record, original, image, publicEmail};
}

export async function validateDirectory(site, {record, original}) {
  // Read only our own published exports. Never fetch a submitted URL.
  async function read(name) {
    const response = await fetch(site + '/' + name + '.json', {redirect: 'manual'});
    if (!response.ok) throw new Error('Directory unavailable');
    return response.json();
  }
  const [merchants, tags] = await Promise.all([read('merchants'), read('tags')]);
  check(record.tags.every(id => tags.some(tag => tag.id === id)),
    'A subsection has changed. Refresh the form and try again.');
  const duplicate = merchants.some(m => m.id !== original?.id && new URL(m.url).href === record.url);
  if (duplicate) throw new SubmissionError('This website is already listed. Suggest an edit from its listing.', 409);
  if (original && !merchants.some(m => m.id === original.id)) {
    throw new SubmissionError('This listing no longer exists. Refresh the directory.', 409);
  }
}
