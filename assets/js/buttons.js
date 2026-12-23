(() => {
  'use strict';

  const { isAddress, makePanel, openPopup } = window.ARRRmadaBadge;
  const el = id => document.getElementById(id);
  const input = el('address');
  const output = el('html');
  const sample = el('sample');
  const message = el('message');
  const popup = el('popup');
  let revision = 0;

  // Include the exact PNG bytes. A pasted badge must never load content
  // from the generator's server or point back to a local preview URL.
  async function embedImage(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Badge unavailable');
    const blob = await response.blob();
    if (blob.type !== 'image/png') throw new Error('Expected a PNG');
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  function buildBadge(image, address, donation) {
    const badge = document.createElement('details');
    badge.style.cssText = 'display:block;width:fit-content;max-width:100%;text-align:center';
    const trigger = document.createElement('summary');
    trigger.style.cssText = 'list-style:none;cursor:pointer';
    trigger.title = donation ? 'Donate ARRR' : 'Pay with ARRR';
    trigger.append(image);
    badge.append(trigger, makePanel(address, donation));
    if (popup.checked) {
      // Serialize the same small handler we use for legacy buttons. Native
      // details remains functional if the merchant's editor removes scripts.
      const script = document.createElement('script');
      script.textContent = 'document.currentScript.parentElement.querySelector("summary").addEventListener("click", ' + openPopup.toString() + ');';
      badge.append(script);
    }
    return badge;
  }

  async function refresh() {
    // Never leave an old recipient available while another preview is loading.
    const current = ++revision;
    output.value = '';
    el('copy').disabled = el('save').disabled = true;
    el('source').hidden = true;
    message.textContent = '';
    const design = document.querySelector('input[name="design"]:checked');
    const donation = design.value.startsWith('donate-');
    const url = design.parentElement.querySelector('img').src;
    el('png').href = url;
    el('png').download = design.value;
    el('mode-help').textContent = popup.checked
      ? 'If your site blocks scripts, the address and QR code open below the button.'
      : 'The QR code and selectable address open below the button. No scripts are included.';

    const image = new Image();
    image.src = url;
    image.alt = donation ? 'Donate ARRR' : 'Pay with ARRR';
    image.width = 220;
    image.style.cssText = 'display:block;max-width:100%;height:auto;margin:auto';
    sample.replaceChildren(image);
    const address = input.value.trim();
    const valid = isAddress(address);
    input.setAttribute('aria-invalid', !!address && !valid);
    el('validation').textContent = address && !valid
      ? 'Check the full address and checksum. Use a lowercase pirate1 or zs1 address.' : '';
    if (!valid) {
      sample.replaceChildren(buildBadge(image, null, donation));
      el('hint').textContent = 'Try the button with a sample address.';
      return;
    }

    try {
      el('hint').textContent = 'Preparing your button…';
      const dataURL = await embedImage(url);
      if (current !== revision) return;
      image.src = dataURL;
      const badge = buildBadge(image, address, donation);
      output.value = badge.outerHTML;
      sample.replaceChildren(badge);
      el('hint').textContent = 'Click the button to check your QR code and address.';
      el('copy').disabled = el('save').disabled = false;
      el('source').hidden = false;
    } catch {
      if (current !== revision) return;
      el('hint').textContent = '';
      message.textContent = 'The button could not be created. Reload the page and try again.';
    }
  }

  el('copy').addEventListener('click', async () => {
    const current = revision;
    try {
      await navigator.clipboard.writeText(output.value);
      if (current === revision) message.textContent = 'HTML copied. Paste it into your site’s HTML editor.';
    } catch {
      if (current !== revision) return;
      el('source').open = true;
      output.select();
      message.textContent = 'HTML selected. Use your device’s Copy command.';
    }
  });

  el('save').addEventListener('click', () => {
    const head = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pay with ARRR</title>';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([head, output.value], { type: 'text/html' }));
    link.download = 'arrr-button.html';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });

  document.querySelector('.designs').addEventListener('change', refresh);
  input.addEventListener('input', refresh);
  popup.addEventListener('change', refresh);
  refresh();
})();
