(() => {
  'use strict';

  const {directory, images, covers, repo, endpoint, sitekey} = document.querySelector('.listing').dataset;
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
  const category = el('primary-section');
  const subcategory = el('primary-subsection');
  const tags = [...el('tag-list').content.querySelectorAll('option')];
  const tagById = new Map(tags.map(tag => [Number(tag.value), tag]));
  const file = el('listing-image');
  const previews = [el('gallery-image'), el('sample-image')];
  const previewMode = el('preview-mode');
  function switchPreview() {
    const full = previewMode.value === '1';
    el('main-preview').hidden = full;
    el('full-preview').hidden = !full;
    previewMode.setAttribute('aria-valuetext', el(full ? 'full-label' : 'main-label').textContent.trim());
  }
  previewMode.addEventListener('input', switchPreview);
  switchPreview();

  const submit = el('submit-listing');
  const status = el('submit-status');
  const confirmation = el('listing-output');
  const receipt = el('show-submission');
  const clean = text => text.trim().replace(/[\r\n]+/g, ' ');
  const value = field => clean(el('listing-' + field).value);
  let merchants = [];
  let current;
  let imageURL;
  let imageBlob;
  let imageVersion = 0;
  let verification;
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
    const url = website(value('url'));
    el('gallery-name').textContent = el('sample-name').textContent = value('name') || 'Your business';
    el('sample-description').textContent = value('description') || 'Your description will appear here.';
    el('sample-payment').textContent = value('payment');
    el('sample-instructions').hidden = !value('payment');
    el('sample-url').textContent = url?.hostname || 'yourwebsite.com';
    const visit = el('sample-visit');
    if (url) visit.href = url.href;
    else visit.removeAttribute('href');
    for (const field of ['description', 'payment']) {
      const input = el('listing-' + field);
      el(field + '-count').textContent = input.value.length + ' / ' + input.maxLength;
    }
    el('gallery-category').textContent = el('sample-category').textContent =
      category.value ? category.selectedOptions[0].textContent : 'Category';
    el('gallery-tag').textContent = el('sample-tag').textContent =
      subcategory.value ? subcategory.selectedOptions[0].textContent : 'Subcategory';
  }

  function setImage(blob) {
    if (imageURL) URL.revokeObjectURL(imageURL);
    imageBlob = blob;
    imageURL = blob ? URL.createObjectURL(blob) : null;
    el('keep-image').hidden = !current || !blob;
    const src = imageURL || (current && images + encodeURIComponent(current.image));
    for (const preview of previews) {
      if (src) preview.src = src;
      else preview.removeAttribute('src');
      preview.hidden = !src;
    }
    el('gallery-image').parentElement.classList.toggle('cover', !!current && covers.split(',').includes(current.id));
    el('image-status').textContent = blob ? 'WebP ready · ' + Math.ceil(blob.size / 1024) + ' KB'
      : current ? 'Keeping the current image. Choose a file to replace it.' : '';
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

  function populateTags() {
    subcategory.length = 1;
    subcategory.value = '';
    subcategory.disabled = !category.value;
    for (const tag of tags) {
      if (tag.dataset.section === category.value) {
        subcategory.add(new Option(tag.hasAttribute('data-general') ? 'General' : tag.textContent, tag.value));
      }
    }
  }

  category.addEventListener('change', populateTags);
  el('listing-tags').addEventListener('change', render);
  form.addEventListener('input', event => {
    if (event.target.tagName !== 'SELECT') render();
    el('listing-error').hidden = true;
  });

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
    const tag = tagById.get(Number(subcategory.value));
    if (!tag || tag.dataset.section !== category.value) return invalid('Choose a category and subcategory.');
    const token = verification?.token();
    if (!token) return invalid('Complete the verification before submitting. If it does not appear, allow challenges.cloudflare.com and refresh.');

    const data = new FormData();
    data.set('listing', JSON.stringify({
      name: value('name'), url: url.href, description: value('description'),
      payment: value('payment'), tags: [Number(tag.value)], original: current || undefined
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
        verification.reset();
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
          const imageRule = el('image-rule');
          imageRule.className = 'optional-mark';
          imageRule.textContent = ' (Optional replacement)';
          fields.forEach(field => { el('listing-' + field).value = clean(current[field] || ''); });
          const tag = tagById.get(current.tags[0]);
          category.value = tag.dataset.section;
          populateTags();
          subcategory.value = tag.value;
        }
        setImage(null);
        render();
        el('listing-editor').hidden = false;
        if (previewOnly) submit.disabled = true;
        const {renderTurnstile} = await import('./turnstile.js');
        verification = renderTurnstile(sitekey, 'listing', previewOnly, invalid);
        return;
      }
    } catch {
      el('load-error').textContent = 'Unable to load the directory. Refresh this page to try again.';
    }
    el('load-error').hidden = false;
  }
  start();
})();
