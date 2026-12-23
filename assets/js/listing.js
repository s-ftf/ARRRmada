(() => {
  'use strict';

  const {directory, images, repo, endpoint, sitekey} = document.querySelector('.listing').dataset;
  const el = id => document.getElementById(id);
  const previewOnly = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
    && new URL(endpoint, location.href).hostname.endsWith('.workers.dev');
  const form = el('listing-form');
  const shareEmail = el('share-email');
  const email = el('listing-email');
  function toggleEmail() {
    email.disabled = el('public-contact').hidden = !shareEmail.checked;
    if (email.disabled) email.value = '';
  }
  shareEmail.addEventListener('change', toggleEmail);
  toggleEmail();
  const fields = ['name', 'url', 'description', 'payment'];
  const placements = el('placements');
  const rowTemplate = el('placement').content.firstElementChild;
  const tags = [...el('tag-list').content.querySelectorAll('option')];
  const tagById = new Map(tags.map(tag => [Number(tag.value), tag]));
  // The first subsection is primary. Its parent comes from the shared tag data.
  const selected = () => [...placements.querySelectorAll('.subsection-select')]
    .map(input => tagById.get(Number(input.value))).filter(Boolean);
  const file = el('listing-image');
  const preview = el('sample-image');
  const submit = el('submit-listing');
  const status = el('submit-status');
  const confirmation = el('listing-output');
  const receipt = el('show-submission');
  const clean = text => text.trim().replace(/[\r\n]+/g, ' ');
  const value = field => clean(el('listing-' + field).value);
  const imageHelp = el('image-status').textContent;
  let merchants = [];
  let current;
  let imageURL;
  let imageBlob;
  let imageVersion = 0;
  let widget;
  receipt.addEventListener('click', () => confirmation.showModal());
  el('close-submission').addEventListener('click', () => confirmation.close());
  confirmation.addEventListener('close', () => receipt.focus());
  el('copy-pr-link').addEventListener('click', async () => {
    const url = el('pull-request').href;
    try {
      await navigator.clipboard.writeText(url);
      el('copy-pr-link').textContent = 'Link copied';
    } catch {
      const input = el('submission-url');
      input.value = url;
      input.hidden = false;
      input.select();
    }
  });

  function website(url) {
    try {
      const parsed = new URL(url);
      if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) return parsed;
    } catch { /* Show the validation message when the form is submitted. */ }
  }

  function invalid(message) {
    el('listing-error').textContent = message;
    el('listing-error').hidden = false;
  }

  function render() {
    const chosen = selected();
    const url = website(value('url'));
    el('sample-name').textContent = value('name') || 'Your business';
    el('sample-description').textContent = value('description') || 'Your description will appear here.';
    el('sample-payment').textContent = value('payment');
    el('sample-url').textContent = url ? url.hostname + ' ↗' : '';
    if (url) el('sample-url').href = url.href;
    else el('sample-url').removeAttribute('href');
    el('description-count').textContent = el('listing-description').value.length + ' / 160';
    el('tag-count').textContent = chosen.length + ' / 6';
    const used = new Set(chosen.map(tag => tag.value));
    for (const option of placements.querySelectorAll('.subsection-select option')) {
      option.disabled = !option.selected && used.has(option.value);
    }
    el('add-placement').hidden = chosen.length < placements.childElementCount || chosen.length >= 6;
    el('sample-tags').replaceChildren(...chosen.map(tag => {
      const label = document.createElement('span');
      label.textContent = tag.textContent;
      return label;
    }));
  }

  function setImage(blob) {
    if (imageURL) URL.revokeObjectURL(imageURL);
    imageBlob = blob;
    imageURL = blob ? URL.createObjectURL(blob) : null;
    el('keep-image').hidden = !current || !blob;
    const src = imageURL || (current && images + encodeURIComponent(current.image));
    if (src) preview.src = src;
    else preview.removeAttribute('src');
    preview.hidden = !src;
    el('image-placeholder').toggleAttribute('hidden', !!src);
    el('image-status').textContent = blob ? 'WebP ready · ' + Math.ceil(blob.size / 1024) + ' KB'
      : current ? 'Keeping the current image. Choose a file to replace it.' : imageHelp;
  }

  file.addEventListener('change', async () => {
    const version = ++imageVersion;
    const input = file.files[0];
    setImage(null);
    submit.disabled = previewOnly || !!input;
    if (!input) return;
    el('image-status').textContent = 'Preparing image…';
    try {
      const {resize} = await import('./merchant-image.js');
      const result = await resize(input);
      if (version === imageVersion) setImage(result);
    } catch (error) {
      if (version !== imageVersion) return;
      file.value = '';
      el('image-status').textContent = (error.name === 'Error' ? error.message : 'Choose a readable image.')
        + (current ? ' The existing image is still selected.' : '');
    } finally {
      if (version === imageVersion) submit.disabled = previewOnly;
    }
  });

  el('keep-image').addEventListener('click', () => {
    file.value = '';
    setImage(null);
  });

  function addPlacement(tag) {
    const row = rowTemplate.cloneNode(true);
    const section = row.querySelector('.section-select');
    const subsection = row.querySelector('.subsection-select');
    function populate() {
      subsection.length = 1;
      subsection.value = '';
      subsection.disabled = !section.value;
      for (const option of tags) {
        if (option.dataset.section !== section.value) continue;
        subsection.add(new Option(option.hasAttribute('data-general') ? 'General' : option.textContent, option.value));
      }
    }
    if (placements.childElementCount) {
      row.querySelector('label span').textContent = 'Additional section';
      const remove = row.querySelector('button');
      remove.hidden = false;
      remove.addEventListener('click', () => {
        row.remove();
        render();
        el('add-placement').focus();
      });
    } else {
      section.id = 'primary-section';
      subsection.id = 'primary-subsection';
    }
    if (tag) {
      section.value = tag.dataset.section;
      populate();
      subsection.value = tag.value;
    }
    section.addEventListener('change', populate);
    placements.append(row);
    return section;
  }

  el('add-placement').addEventListener('click', () => {
    if (placements.childElementCount >= 6) return;
    addPlacement().focus();
    render();
  });
  placements.addEventListener('change', render);

  form.addEventListener('input', event => {
    if (!placements.contains(event.target)) render();
    el('listing-error').hidden = true;
  });

  function loadVerification() {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onerror = () => invalid('Verification could not load. Allow challenges.cloudflare.com and refresh the page.');
    script.onload = () => {
      widget = window.turnstile.render('#verification', {
        sitekey, action: 'listing', theme: 'dark', size: 'normal',
        'error-callback': () => invalid('Verification failed. Check your connection and try again.')
      });
    };
    document.head.append(script);
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled || form.inert) return;
    for (const field of fields) {
      const input = el('listing-' + field);
      if (!value(field) || value(field).length > input.maxLength) {
        invalid('Complete this field in ' + input.maxLength + ' characters or fewer.');
        input.focus();
        return;
      }
    }
    const url = website(value('url'));
    if (!url) return invalid('Enter a full HTTP or HTTPS website address without credentials.');
    if (url.href.length > el('listing-url').maxLength) return invalid('The encoded website address must fit in 500 characters.');
    const duplicate = merchants.find(item => item.id !== current?.id && website(item.url)?.href === url.href);
    if (duplicate) return invalid('This address is already listed for ' + duplicate.name + '. Use that listing to suggest an update.');
    if (!imageBlob && !current) return invalid('Choose a logo or photo to continue.');
    const choices = selected().map(tag => Number(tag.value));
    if (!choices.length || choices.length > 6 || choices.length !== placements.childElementCount ||
        new Set(choices).size !== choices.length) return invalid('Choose one to six distinct subsections.');
    const token = widget && window.turnstile.getResponse(widget);
    if (!token) return invalid('Complete the verification before submitting. If it does not appear, allow challenges.cloudflare.com and refresh.');

    const data = new FormData();
    data.set('listing', JSON.stringify({
      name: value('name'), url: url.href, description: value('description'),
      payment: value('payment'), tags: choices, original: current || undefined
    }));
    if (imageBlob) data.set('image', imageBlob, 'merchant.webp');
    // Keep the optional contact separate from the directory record.
    if (shareEmail.checked && email.value) data.set('public_email', email.value);
    data.set('cf-turnstile-response', token);
    el('listing-error').hidden = true;
    form.setAttribute('aria-busy', 'true');
    form.inert = true;
    submit.disabled = submit.hidden = true;
    status.textContent = 'Submitting…';
    try {
      const response = await fetch(endpoint, {
        method: 'POST', body: data, credentials: 'omit', redirect: 'error',
        referrerPolicy: 'strict-origin', signal: AbortSignal.timeout(60000)
      });
      const result = await response.json();
      if (!response.ok) return invalid(result.error || 'Submission failed. Please try again.');
      if (!Number.isSafeInteger(result.number) || result.number < 1) throw new Error();
      el('pull-request').href = repo + '/pull/' + result.number;
      el('pull-request').textContent = 'View pull request #' + result.number + ' ↗';
      confirmation.showModal();
      receipt.hidden = false;
      status.textContent = 'Submitted for review';
    } catch {
      invalid('Could not confirm the submission. Your details are still here. Check your connection and try again.');
    } finally {
      form.removeAttribute('aria-busy');
      // Keep the submitted form intact behind the dialog and prevent a second submission.
      if (receipt.hidden) {
        form.inert = false;
        submit.disabled = submit.hidden = false;
        status.textContent = '';
        window.turnstile.reset(widget);
        submit.focus();
      }
    }
  });

  async function start() {
    try {
      const editId = new URLSearchParams(location.search).get('id');
      const response = await fetch(directory);
      if (!response.ok) throw new Error();
      merchants = await response.json();
      current = merchants.find(item => item.id === editId);
      if (editId !== null && !current) {
        el('load-error').textContent = 'Merchant ID not found. Open the current listing in the directory to suggest changes.';
      } else if (!endpoint || !sitekey) {
        el('load-error').textContent = 'Submissions are not configured on this site yet.';
      } else {
        if (current) {
          el('listing-heading').textContent = 'Suggest an edit';
          el('listing-intro').textContent = 'Update the details for ' + current.name + '.';
          submit.textContent = 'Submit changes';
          file.required = false;
          el('image-rule').textContent = 'Optional replacement';
          fields.forEach(field => { el('listing-' + field).value = clean(current[field] || ''); });
          current.tags.forEach(id => addPlacement(tagById.get(id)));
        } else {
          addPlacement();
        }
        setImage(null);
        render();
        el('listing-editor').hidden = false;
        if (previewOnly) {
          submit.disabled = true;
          status.textContent = 'Local preview only. Submit from the published site.';
        } else {
          loadVerification();
        }
        return;
      }
    } catch {
      el('load-error').textContent = 'Unable to load the directory. Refresh this page to try again.';
    }
    el('load-error').hidden = false;
  }
  start();
})();
