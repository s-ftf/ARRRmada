const el = id => document.getElementById(id);
const mode = el('preview-mode');
const images = [el('gallery-image'), el('sample-image')];
const frame = el('gallery-image').parentElement;
const covers = frame.dataset.covers.split(',');

function switchPreview() {
  const full = mode.value === '1';
  el('main-preview').hidden = full;
  el('full-preview').hidden = !full;
  mode.setAttribute('aria-valuetext', el(full ? 'full-label' : 'main-label').textContent.trim());
}
mode.addEventListener('input', switchPreview);
switchPreview();

export function renderPreview({name, description, payment, hostname, category, tag}) {
  el('gallery-name').textContent = el('sample-name').textContent = name;
  el('gallery-category').textContent = el('sample-category').textContent = category;
  el('gallery-tag').textContent = el('sample-tag').textContent = tag;
  el('sample-url').textContent = hostname;
  el('sample-description').textContent = description;
  el('sample-payment').textContent = payment;
  el('sample-instructions').hidden = !payment;
}

export function setPreviewImage(src, id) {
  frame.classList.toggle('cover', covers.includes(id));
  for (const image of images) {
    if (src) image.src = src;
    else image.removeAttribute('src');
    image.hidden = !src;
  }
}
