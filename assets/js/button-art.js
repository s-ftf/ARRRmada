// The gallery and exported buttons embed SVG inline. Parse uploads in the
// browser, then build fresh markup from the same drawing rules in the Worker.
export class ArtworkError extends Error {}
export const maxArtworkBytes = 128 * 1024;
const svgNS = 'http://www.w3.org/2000/svg';
const elements = new Set([
  'defs', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polygon', 'polyline',
  'linearGradient', 'radialGradient', 'stop', 'clipPath', 'use', 'filter',
  'feTurbulence', 'feColorMatrix', 'feGaussianBlur'
]);
const attributes = new Set([
  'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'r', 'rx', 'ry', 'cx', 'cy', 'fx', 'fy',
  'd', 'points', 'transform', 'opacity', 'fill', 'fill-rule', 'fill-opacity', 'stroke', 'stroke-width',
  'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-miterlimit',
  'stroke-opacity', 'clip-path', 'clip-rule', 'clipPathUnits', 'gradientUnits', 'gradientTransform',
  'offset', 'stop-color', 'stop-opacity', 'filter', 'filterUnits', 'color-interpolation-filters',
  'baseFrequency', 'numOctaves', 'seed', 'type', 'values', 'stdDeviation', 'preserveAspectRatio'
]);

function expect(ok, message = 'Choose a valid SVG drawing.') {
  if (!ok) throw new ArtworkError(message);
}

export async function readButtonFile(file) {
  expect(file.size <= maxArtworkBytes && /\.svg$/i.test(file.name), 'Choose an SVG file up to 128 KB.');
  const xml = await file.text();
  expect(!/<!DOCTYPE/i.test(xml), 'Export a plain SVG without a DOCTYPE.');
  const doc = new DOMParser().parseFromString(xml, 'image/svg+xml');
  expect(!doc.querySelector('parsererror') && doc.documentElement.localName === 'svg');
  function read(element, depth) {
    expect(depth <= 32 && element.namespaceURI === svgNS && !element.prefix,
      'Use a standalone SVG with the standard SVG namespace.');
    const attrs = Object.fromEntries(Array.from(element.attributes, attr => [attr.name, attr.value]));
    const children = [];
    for (const child of element.childNodes) {
      if (child.nodeType === Node.COMMENT_NODE) continue;
      if (child.nodeType === Node.TEXT_NODE && !child.textContent.trim()) continue;
      expect(child.nodeType === Node.ELEMENT_NODE, 'Convert lettering to paths before uploading.');
      if (!['title', 'desc'].includes(child.localName)) children.push(read(child, depth + 1));
    }
    return [element.localName, attrs, children];
  }
  return read(doc.documentElement, 0);
}

export function buttonSvg(drawing, filename, name) {
  const ids = new Set(), references = new Set();
  const prefix = 'arrbtn-' + filename.slice(0, -4) + '--';
  const label = (filename.startsWith('donate-') ? 'Donate ARRR' : 'Pay with ARRR') + ' · ' + name;
  const escape = value => value.replace(/[&"<>{}]/g, char => '&#' + char.charCodeAt(0) + ';');
  let count = 0, shapes = 0;
  function draw(node, depth) {
    expect(Array.isArray(node) && node.length === 3 && depth <= 32 && ++count <= 3000,
      'Use a simpler SVG with fewer elements and groups.');
    const [tag, attrs, children] = node;
    expect(attrs && typeof attrs === 'object' && !Array.isArray(attrs) && Array.isArray(children));
    expect(depth ? elements.has(tag) : tag === 'svg',
      'Use static SVG shapes. Convert text to paths and remove scripts, styles and embedded images.');
    if (/^(path|rect|circle|ellipse|line|polygon|polyline)$/.test(tag)) shapes++;
    let start = '<' + tag;
    if (!depth) {
      const box = typeof attrs.viewBox === 'string' ? attrs.viewBox.trim().split(/[\s,]+/).map(Number) : [];
      expect(box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0,
        'The SVG needs a viewBox with a positive width and height.');
      start += ' xmlns="' + svgNS + '" viewBox="' + box.join(' ') + '" role="img" aria-label="' + escape(label) + '"';
    }
    for (let [key, value] of Object.entries(attrs)) {
      if (!depth && ['xmlns', 'xmlns:xlink', 'viewBox', 'role', 'aria-label', 'id'].includes(key)) continue;
      expect(typeof value === 'string');
      if (key === 'id') {
        expect(/^[\w.-]+$/.test(value) && !ids.has(value), 'Use unique SVG IDs with letters, digits, dots, dashes or underscores.');
        ids.add(value);
        value = prefix + value;
      } else if (key === 'href' || key === 'xlink:href') {
        expect(tag === 'use' && /^#[\w.-]+$/.test(value) && !(attrs.href && attrs['xlink:href']),
          'Use only references to shapes inside this SVG.');
        references.add(value.slice(1));
        key = 'href';
        value = '#' + prefix + value.slice(1);
      } else {
        expect(attributes.has(key), 'Unsupported SVG attribute “' + key.slice(0, 48) +
          '”. Export plain SVG with presentation attributes and no inline styles.');
        const ref = /^url\(#([\w.-]+)\)$/.exec(value);
        if (ref) {
          references.add(ref[1]);
          value = 'url(#' + prefix + ref[1] + ')';
        } else {
          expect(/^[\w\s#.,%()+-]+$/.test(value) && !/url\s*\(/i.test(value),
            'Use plain SVG attributes and local references only.');
        }
      }
      start += ' ' + key + '="' + value + '"';
    }
    return children.length ? start + '>\n' + children.map(child => draw(child, depth + 1)).join('\n') + '\n</' + tag + '>' : start + '/>';
  }
  const svg = draw(drawing, 0) + '\n';
  expect(shapes, 'The SVG needs at least one shape or path.');
  expect([...references].every(id => ids.has(id)), 'An SVG reference points to a missing ID.');
  expect(new TextEncoder().encode(svg).length <= maxArtworkBytes, 'The prepared SVG exceeds 128 KB. Simplify the artwork.');
  return svg;
}
