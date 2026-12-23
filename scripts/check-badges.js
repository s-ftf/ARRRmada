'use strict';

const assert = require('node:assert/strict');
const {readFileSync, readdirSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const filename = join(__dirname, '../button/donate_arrr.js');
const window = {};
// Only the DOM operations used by the payment panel.
function element(tagName) {
  return {
    tagName, style: {}, children: [], attributes: {},
    setAttribute(key, value) { this.attributes[key] = String(value); },
    append(...children) { this.children.push(...children); }
  };
}
const document = {
  addEventListener() {},
  createElement: element,
  createElementNS: (namespaceURI, tagName) => ({...element(tagName), namespaceURI})
};
runInNewContext(readFileSync(filename, 'utf8'), {window, document}, {filename});
const {isAddress, qrDataURL, makePanel} = window.ARRRmadaBadge;
assert.equal(isAddress('pirate1...<your payment address>...'), false);

// Public test fixtures from the original ARRRmada demo and the Stashi wallet tests.
const addresses = [
  'zs1ll5jyts873mutlz4el6fr5q3jmqn3puj4p9pxwc9583w90ea57mur6hp54puqe9ennjfyypwuuy',
  'pirate1gnakevaf7kv2rpcjssahj9uql2juf7kacqra0ynf6j47wsk67evme0f6y0t2r2fl55dqxpktjch'
];

for (const address of addresses) {
  assert.equal(isAddress(address), true);
  for (const invalid of [
    address.slice(0, -1), address + 'q', address.slice(0, -1) + 'q',
    address.toUpperCase(), address.replace(/1./, '1b'), address.replace(/1./, '11'), 'pirate:' + address
  ]) {
    assert.equal(isAddress(invalid), false, `Unexpectedly accepted ${invalid}`);
  }
  const url = qrDataURL(address);
  assert.match(url, /^data:image\/gif;base64,/);
  const gif = Buffer.from(url.split(',')[1], 'base64');
  assert.match(gif.toString('ascii', 0, 6), /^GIF8[79]a$/);
  const [, qr, code, wallet] = makePanel(address, false).children;
  assert.equal(code.textContent, address);
  assert.equal(wallet.href, 'pirate:' + address);
  assert.equal(qr.tagName, 'svg');
  assert.match(qr.attributes.viewBox, /^0 0 (\d+) \1$/);
  assert.equal(qr.children[0].tagName, 'path');
  assert.match(qr.children[0].attributes.d, /^(M\d+ \d+h\d+)+$/);
}

const folder = join(__dirname, '../button');
const files = readdirSync(folder);
const ids = new Set();
for (const file of files.filter(name => name.endsWith('.png'))) {
  assert(files.includes(file.replace(/\.png$/, '.svg')), 'Missing SVG for ' + file);
}
for (const file of files.filter(name => name.endsWith('.svg'))) {
  const art = readFileSync(join(folder, file), 'utf8');
  assert.match(art, /<svg [^>]*viewBox=/, file);
  assert.match(art, /aria-label="[^"]+"/, file);
  assert.doesNotMatch(art, /<(?:script|style|foreignObject|image|text)\b|\son\w+=|data:|href="(?!#)|url\((?!#)/i, file);
  const local = new Set();
  for (const [, id] of art.matchAll(/ id="([^"]+)"/g)) {
    assert(!ids.has(id), 'Duplicate gallery ID ' + id);
    ids.add(id);
    local.add(id);
  }
  for (const [, ref] of art.matchAll(/(?:href="#|url\(#)([^")]+)/g)) {
    assert(local.has(ref), 'Missing reference ' + ref + ' in ' + file);
  }
}
console.log('Checked both address formats, QR codes and SVG artwork.');
