(() => {
  'use strict';

  const { isAddress, makePanel, openPopup } = window.ARRRmadaBadge;
  const el = id => document.getElementById(id);
  const input = el('address');
  const output = el('html');
  const sample = el('sample');
  const message = el('message');
  const popup = el('popup');
  const selected = () => document.querySelector('input[name="design"]:checked');
  const artwork = () => selected().closest('.choice').querySelector('svg');
  let revision = 0;

  function inlineArt() {
    const svg = artwork().cloneNode(true);
    // Inline SVGs share the page's ID space. Scope gradients, clips and
    // symbols to this copy, even when two buttons have the same design.
    const prefix = 'arrr-' + crypto.getRandomValues(new Uint32Array(1))[0].toString(36) + '-';
    for (const element of svg.querySelectorAll('*')) {
      for (const attr of element.attributes) {
        if (attr.name === 'id') attr.value = prefix + attr.value;
        else if (attr.localName === 'href') attr.value = attr.value.replace(/^#/, '#' + prefix);
        else if (attr.value.startsWith('url(#')) attr.value = attr.value.replace('url(#', 'url(#' + prefix);
      }
    }
    svg.setAttribute('width', '240');
    svg.removeAttribute('height');
    svg.style.cssText = 'display:block;max-width:100%;height:auto;margin:auto';
    return svg;
  }

  function buildBadge(address, donation) {
    const badge = document.createElement('details');
    badge.style.cssText = 'display:block;width:fit-content;max-width:100%;text-align:center';
    const trigger = document.createElement('summary');
    trigger.style.cssText = 'list-style:none;cursor:pointer';
    trigger.title = donation ? 'Donate ARRR' : 'Pay with ARRR';
    trigger.setAttribute('aria-label', trigger.title);
    trigger.append(inlineArt());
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

  function refresh() {
    revision++;
    output.value = '';
    el('copy').disabled = el('save').disabled = true;
    el('source').hidden = true;
    el('svg-code').hidden = true;
    sample.replaceChildren();
    message.textContent = '';
    const donation = selected().value.startsWith('donate-');
    el('mode-help').textContent = popup.checked
      ? 'Show the QR code and a copy button in a dialog.'
      : 'Show the QR code and selectable address below the button without JavaScript.';
    const address = input.value.trim();
    const valid = isAddress(address);
    input.setAttribute('aria-invalid', !!address && !valid);
    el('validation').textContent = address && !valid
      ? 'Check the full address and checksum. Use a lowercase pirate1 or zs1 address.' : '';

    try {
      const badge = buildBadge(valid ? address : null, donation);
      sample.append(badge);
      el('hint').textContent = valid
        ? 'Click the button to check your QR code and address.'
        : 'click to try';
      if (!valid) return;
      output.value = badge.outerHTML;
      el('copy').disabled = el('save').disabled = false;
      el('source').hidden = false;
    } catch {
      el('hint').textContent = '';
      message.textContent = 'The button could not be created. Reload the page and try again.';
    }
  }

  async function copy(text, status, success, fallback) {
    const current = revision;
    try {
      await navigator.clipboard.writeText(text);
      if (current === revision) status.textContent = success;
    } catch {
      if (current !== revision) return;
      fallback();
      status.textContent = 'Code selected. Use your device’s Copy command.';
    }
  }

  el('copy-svg').addEventListener('click', () => {
    const svg = inlineArt().outerHTML;
    copy(svg, el('hint'), 'SVG artwork copied without a payment address.', () => {
      const code = el('svg-code');
      code.value = svg;
      code.hidden = false;
      code.select();
    });
  });

  el('copy').addEventListener('click', () => {
    copy(output.value, message, 'HTML copied. Paste it into your site’s HTML editor.', () => {
      el('source').open = true;
      output.select();
    });
  });

  function download(name, type, content) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content], { type }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  el('svg').addEventListener('click', () => {
    download(selected().value, 'image/svg+xml', new XMLSerializer().serializeToString(artwork()));
  });

  el('save').addEventListener('click', () => {
    const head = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + sample.querySelector('summary').title + '</title>';
    download('arrr-button.html', 'text/html', head + output.value);
  });

  document.querySelector('.designs').addEventListener('change', refresh);
  input.addEventListener('input', refresh);
  popup.addEventListener('change', refresh);
  refresh();
})();
