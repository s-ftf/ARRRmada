'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const filename = join(__dirname, '../button/donate_arrr.js');
const window = {};
runInNewContext(readFileSync(filename, 'utf8'), {window, document: {addEventListener() {}}}, {filename});
const {isAddress, qrDataURL} = window.ARRRmadaBadge;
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
}
console.log('Checked both donation address formats and QR images.');
