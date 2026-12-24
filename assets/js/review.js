import { renderPreview, setPreviewImage } from './listing-preview.js';

(() => {
  'use strict';

  const el = id => document.getElementById(id);
  const repo = el('prompt').dataset.repo;
  const repository = new URL(repo).pathname.slice(1);
  const api = 'https://api.github.com/repos/' + repository;
  const form = el('pr-form');
  const reference = el('pr-reference');
  const manual = el('merchant-json');
  const load = el('load-pr');
  const status = el('pr-status');
  const reset = el('reset-pr');
  const submissionLink = el('submission-pr');
  const {href: exampleUrl, textContent: exampleText} = submissionLink;
  const lookupHint = el('lookup-hint');
  const manualHint = lookupHint.textContent;
  const safetyLinks = [...document.querySelectorAll('[data-lookup]')].map(link => ({link, home: link.href}));
  const preview = el('review-prompt');
  const copy = el('copy-prompt');
  const feedback = el('copy-status');
  const template = preview.defaultValue;
  const merchantPath = /^_data\/merchants\/([a-zA-Z0-9]{8})\.json$/;
  const imagePath = /^assets\/img\/merchants\/([a-zA-Z0-9]{8})\.webp$/;

  // With JavaScript off, all instructions stay readable without the switches.
  const panels = new Map();
  // Keep both panel selections on this history entry, including across reloads.
  function rememberPanels({keepFragment = false} = {}) {
    const openPanels = [...panels.keys()].filter(id => !el(id).hidden);
    const url = new URL(location.href);
    if (!keepFragment && panels.has(url.hash.slice(1))) url.hash = '';
    history.replaceState({...history.state, openPanels}, '', url);
  }
  for (const group of document.querySelectorAll('.review-options')) {
    const buttons = group.querySelectorAll('button');
    function expand(selected) {
      for (const button of buttons) {
        el(button.getAttribute('aria-controls')).hidden = button !== selected;
        button.setAttribute('aria-expanded', String(button === selected));
      }
    }
    for (const button of buttons) {
      const panel = el(button.getAttribute('aria-controls'));
      panels.set(panel.id, () => expand(button));
      button.addEventListener('click', () => {
        expand(panel.hidden ? button : null);
        rememberPanels();
      });
    }
    expand();
    group.hidden = false;
  }
  const jump = document.querySelector('.prompt-jump');
  const picker = el('pr-picker');
  const listing = el('proposal-preview');
  const website = el('proposed-url');
  const external = el('external-link');
  const proceed = el('external-continue');
  function confirmWebsite(event) {
    if (!website.hasAttribute('href') || event.button > 1) return;
    event.preventDefault();
    el('external-url').textContent = proceed.href = website.href;
    external.showModal();
  }
  website.addEventListener('click', confirmWebsite);
  website.addEventListener('auxclick', confirmWebsite);
  el('external-cancel').addEventListener('click', () => external.close());
  proceed.addEventListener('click', () => external.close());

  const categories = new Map(JSON.parse(listing.dataset.categories).map(item => [item.id, item.name]));
  const tags = new Map(JSON.parse(listing.dataset.tags).map(tag => [tag.id, tag]));
  for (const image of listing.querySelectorAll('img')) {
    image.addEventListener('error', () => {
      image.hidden = true;
      el('image-unavailable').hidden = false;
    });
  }

  function showPicker(show) {
    picker.hidden = !show;
    jump.setAttribute('aria-expanded', String(show));
  }
  jump.addEventListener('click', () => {
    showPicker(picker.hidden);
    if (!picker.hidden) reference.focus();
  });
  for (const control of document.querySelectorAll('.load-reference')) {
    control.addEventListener('click', () => {
      showPicker(true);
      reference.focus();
    });
  }
  // Direct links can target a panel. Switching in place should not navigate or scroll.
  el('prompt-link').addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const top = window.scrollY;
    panels.get('prompt')();
    rememberPanels();
    // A shorter panel can put the old scroll position beyond the end of the page.
    // Give that space to the prompt text instead of letting the browser jump up.
    preview.style.minHeight = '';
    const shortage = top + window.innerHeight - document.documentElement.scrollHeight;
    if (shortage > 0) {
      // Allow for fractional pixels rounded by scrollHeight and offsetHeight.
      preview.style.minHeight = preview.offsetHeight + Math.ceil(shortage) + 1 + 'px';
    }
    window.scrollTo({top, behavior: 'instant'});
    el('prompt').focus({preventScroll: true});
  });
  function revealSection() {
    panels.get(location.hash.slice(1))?.();
    rememberPanels({keepFragment: true});
  }
  for (const id of history.state?.openPanels || []) panels.get(id)?.();
  window.addEventListener('hashchange', revealSection);
  revealSection();

  const decline = el('decline');
  const comment = decline.querySelector('blockquote');
  const copyDecline = el('copy-decline');
  const declineStatus = decline.querySelector('[role="status"]');
  copyDecline.hidden = false;
  copyDecline.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(comment.innerText);
      declineStatus.textContent = 'Comment copied.';
    } catch {
      window.getSelection().selectAllChildren(comment);
      declineStatus.textContent = 'Text selected. Use your device’s Copy command.';
    }
  });

  // Build links only from the configured repository and a validated PR number.
  function linkPull(number, loading = false) {
    const pr = number ? repo + '/pull/' + number : '';
    const link = el('pr-link');
    const label = number ? 'Open PR #' + number : 'Open pull requests';
    link.href = pr || repo + '/pulls';
    link.querySelector('span').textContent = loading ? 'Loading PR…' : label;
    submissionLink.hidden = loading;
    submissionLink.href = pr || exampleUrl;
    submissionLink.textContent = number ? label + ' ↗' : exampleText;
    el('decision-pr').textContent = number ? 'PR #' + number : 'this pull request';
    jump.hidden = el('pr-help').hidden = el('prompt-load').hidden = el('manual-load').hidden = !!number || loading;
    declineStatus.textContent = '';
    for (const tab of document.querySelectorAll('[data-pr-tab]')) {
      if (pr) {
        tab.href = pr + tab.dataset.prTab;
        tab.target = '_blank';
        tab.rel = 'noopener noreferrer';
      } else {
        tab.removeAttribute('href');
      }
    }
  }

  function prNumber() {
    const input = reference.value.trim();
    const prefix = repo + '/pull/';
    const match = input.startsWith(prefix)
      ? input.slice(prefix.length).match(/^([1-9]\d*)(?:\/(?:files|changes|checks))?\/?(?:[?#].*)?$/)
      : input.match(/^#?([1-9]\d*)$/);
    if (!match) throw new Error('Enter a PR number or a pull request URL from ' + repo + '.');
    return match[1];
  }

  async function github(path, signal) {
    const response = await fetch(api + path, {
      signal, credentials: 'omit', redirect: 'error', cache: 'no-store',
      headers: {Accept: 'application/vnd.github+json'}
    });
    if (!response.ok) {
      if (response.status === 404) throw new Error('Public PR or merchant file not found. Check the number.');
      if ([403, 429].includes(response.status)) throw new Error('GitHub limited access. Try again later or paste the JSON.');
      throw new Error('GitHub returned ' + response.status + '. Try again or paste the JSON.');
    }
    return response.json();
  }

  function parseRecord(raw) {
    if (raw.length > 16384) throw new Error('Merchant JSON is unusually large. Review the file manually.');
    let record;
    try { record = JSON.parse(raw); } catch {
      throw new Error('Use the full JSON file, without diff markers or Markdown.');
    }
    if (typeof record?.id !== 'string' || !/^[a-zA-Z0-9]{8}$/.test(record.id) ||
        !['name', 'url', 'description', 'image'].every(key => typeof record[key] === 'string') ||
        !Array.isArray(record.tags) || !record.tags.every(Number.isSafeInteger) ||
        (record.payment !== undefined && typeof record.payment !== 'string')) {
      throw new Error('Expected one merchant record with an ID, name, URL, description, image and tags.');
    }
    return record;
  }

  async function readProposal(number, signal) {
    const path = '/pulls/' + number;
    const [pr, files] = await Promise.all([
      github(path, signal), github(path + '/files?per_page=3', signal)
    ]);
    // A form submission can change just the image. Always get the complete
    // record at the proposed commit, never a patch or the copy on main.
    const recordFile = files.find(file => merchantPath.test(file.filename));
    const imageFile = files.find(file => imagePath.test(file.filename));
    const id = recordFile?.filename.match(merchantPath)[1] || imageFile?.filename.match(imagePath)[1];
    if (!id || pr.changed_files !== files.length ||
        files.some(file => ![recordFile, imageFile].includes(file) || !['added', 'modified'].includes(file.status)) ||
        (imageFile && imageFile.filename !== 'assets/img/merchants/' + id + '.webp')) {
      throw new Error('Unexpected file changes. Inspect the entire PR manually before using the prompt.');
    }
    const revision = pr.head.sha;
    const filename = '_data/merchants/' + id + '.json';
    const file = await github('/contents/' + filename + '?ref=' + revision, signal);
    if (file.type !== 'file' || file.encoding !== 'base64' || file.size > 16384 ||
        (recordFile && file.sha !== recordFile.sha)) {
      throw new Error('The record is unexpected or the PR changed. Inspect Files changed and reload.');
    }
    const bytes = Uint8Array.from(atob(file.content), char => char.charCodeAt(0));
    const record = parseRecord(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
    if (record.id !== id) throw new Error('The record ID does not match the filename. Check the PR manually.');
    const blob = repo + '/blob/' + revision + '/';
    const links = [
      'Revision ' + revision,
      'Proposed record ' + blob + filename,
      'Changed files ' + files.map(file => file.status + ' ' + file.filename).join(', ')
    ];
    let image;
    if (/^[\p{L}0-9 _-]+\.webp$/u.test(record.image)) {
      // Use the same commit as the record, even if the PR only changed the image.
      const path = 'assets/img/merchants/' + encodeURIComponent(record.image);
      image = {
        link: blob + path,
        src: 'https://raw.githubusercontent.com/' + repository + '/' + revision + '/' + path
      };
      links.push('Image on GitHub ' + image.link);
    }
    return {record, links, revision, image};
  }

  function isReviewDomain(domain) {
    // Leave IP addresses, single-label names and local or reserved suffixes unlinked.
    const labels = domain.split('.');
    return domain.length <= 253 && labels.length > 1 &&
      labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) &&
      /^(?:[a-z]{2,}|xn--.+)$/.test(labels.at(-1)) &&
      !/\.(?:arpa|example|home|internal|invalid|lan|local|localhost|onion|test)$/.test(domain);
  }

  function updateSafetyLinks(domain = '') {
    for (const {link, home} of safetyLinks) {
      link.href = domain ? new URL(link.dataset.lookup + encodeURIComponent(domain), home).href : home;
    }
    lookupHint.textContent = domain
      ? 'Opening a link sends the hostname to that service. Searches may be shared.'
      : manualHint;
  }

  function showProposal(number, record, links, image) {
    linkPull(number);
    const url = URL.canParse(record.url) ? new URL(record.url) : null;
    const validUrl = url && ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
    if (validUrl) {
      website.textContent = url.href;
      el('review-domain').textContent = url.hostname;
      const domain = url.hostname.replace(/\.$/, '');
      if (isReviewDomain(domain)) {
        website.href = url.href;
        if (number) updateSafetyLinks(domain);
      }
    } else {
      website.textContent = 'Do not visit this address. Request a public HTTP or HTTPS URL without credentials.';
    }
    const tag = record.tags.length === 1 && tags.get(record.tags[0]);
    renderPreview({
      name: record.name,
      description: record.description,
      payment: record.payment || 'No instructions submitted',
      hostname: validUrl ? url.hostname : 'Invalid website address',
      category: tag ? categories.get(tag.category) : 'Check category',
      tag: tag ? (tag.general ? 'General' : tag.name) : 'Tag IDs: ' + (record.tags.join(', ') || 'none')
    });
    setPreviewImage(image?.src, record.id);
    el('image-unavailable').hidden = !!image;
    el('proposed-image').hidden = !image;
    if (image) el('proposed-image').href = image.link;
    el('proposed-date').hidden = !record.submitted_on;
    el('proposed-date').textContent = record.submitted_on ? 'Submitted on ' + record.submitted_on : '';
    el('proposed-site').hidden = listing.hidden = false;
    const pr = repo + '/pull/' + number;
    const context = number ? ['PR ' + pr, 'Files changed ' + pr + '/files', ...links] : ['PR link unavailable'];
    // Substitute the JSON last, as plain text, even if it contains replacement tokens.
    preview.value = template.replace('[Insert the GitHub PR and Files changed links here]', () => context.join('\n'))
      .replace('[Paste the complete proposed merchant JSON here]', () => JSON.stringify(record, null, 2));
    el('prompt-description').hidden = false;
    copy.disabled = false;
    copy.querySelector('span').textContent = 'Copy prompt';
  }

  function message(text, error = false) {
    status.textContent = text;
    status.classList.toggle('review-error', error);
  }

  function clearPrompt(loading = false) {
    linkPull(null, loading);
    el('review-domain').textContent = 'the domain';
    updateSafetyLinks();
    el('proposed-site').hidden = listing.hidden = true;
    website.removeAttribute('href');
    proceed.removeAttribute('href');
    setPreviewImage(null);
    el('proposed-image').removeAttribute('href');
    preview.value = template;
    el('prompt-description').hidden = true;
    copy.disabled = Boolean(reference.value.trim() || manual.value.trim());
    copy.querySelector('span').textContent = 'Copy template';
    reset.hidden = !copy.disabled;
    feedback.textContent = '';
    message('');
  }

  function updateManual() {
    clearPrompt();
    if (!manual.value.trim()) return;
    try {
      const number = reference.value.trim() ? prNumber() : '';
      const record = parseRecord(manual.value);
      showProposal(number, record, ['Manually supplied JSON. Check it against the PR.']);
      message('Using pasted JSON for ' + record.name + '. Check it against the latest commit.');
    } catch (error) {
      message(error.message, true);
    }
  }

  async function loadProposal(branch) {
    clearPrompt(true);
    load.disabled = reference.disabled = manual.disabled = reset.disabled = true;
    copy.disabled = true;
    let resolved;
    try {
      const signal = AbortSignal.timeout(15000);
      if (branch) {
        message('Finding the open PR on GitHub…');
        const head = repository.split('/')[0] + ':' + branch;
        const pulls = await github('/pulls?state=open&head=' + encodeURIComponent(head), signal);
        if (pulls.length !== 1 || pulls[0].head.ref !== branch) {
          throw new Error('No matching open PR. Enter the PR number or paste the merchant JSON.');
        }
        reference.value = pulls[0].number;
        resolved = prNumber();
      }
      const number = prNumber();
      message('Reading PR #' + number + ' from GitHub…');
      const {record, links, revision, image} = await readProposal(number, signal);
      manual.value = '';
      el('manual-entry').open = false;
      showProposal(number, record, links, image);
      showPicker(false);
      if (!branch) history.replaceState(history.state, '', location.pathname + '?pr=' + number + location.hash);
      message('Loaded ' + record.name + ' from PR #' + number + ' at ' + revision.slice(0, 7) + '. Reload if the PR changes.');
    } catch (error) {
      updateManual();
      // The branch lookup can succeed even if the prompt cannot use the files.
      if (resolved) linkPull(resolved);
      showPicker(true);
      message(error instanceof TypeError || error.name === 'TimeoutError'
        ? 'Could not reach GitHub. Try again or paste the merchant JSON.' : error.message, true);
    } finally {
      reset.hidden = !(reference.value || manual.value);
      load.disabled = reference.disabled = manual.disabled = reset.disabled = false;
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    loadProposal();
  });
  function clearReference() {
    if (location.search) history.replaceState(history.state, '', location.pathname + location.hash);
  }
  form.addEventListener('input', () => {
    clearReference();
    updateManual();
  });
  reset.addEventListener('click', () => {
    form.reset();
    clearReference();
    el('manual-entry').open = false;
    clearPrompt();
    reference.focus();
  });
  const query = new URLSearchParams(location.search);
  const branch = query.get('branch');
  const number = query.get('pr');
  if (/^listing\/[a-f0-9]{24}$/.test(branch)) {
    loadProposal(branch);
  } else if (/^[1-9]\d*$/.test(number)) {
    reference.value = number;
    loadProposal();
  } else {
    updateManual();
  }
})();
