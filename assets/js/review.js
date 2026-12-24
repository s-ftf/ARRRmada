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
  const preview = el('review-prompt');
  const copy = el('copy-prompt');
  const feedback = el('copy-status');
  const template = preview.defaultValue;
  const merchantPath = /^_data\/merchants\/([a-zA-Z0-9]{8})\.json$/;
  const imagePath = /^assets\/img\/merchants\/([a-zA-Z0-9]{8})\.webp$/;

  // With JavaScript off, all instructions stay readable without the switches.
  const panels = new Map();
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
      button.addEventListener('click', () => expand(panel.hidden ? button : null));
    }
    expand();
    group.hidden = false;
  }
  const jump = document.querySelector('.prompt-jump');
  const picker = el('pr-picker');
  const listing = el('proposal-preview');
  const categories = new Map(JSON.parse(listing.dataset.categories).map(item => [item.id, item.name]));
  const tagNames = new Map(JSON.parse(listing.dataset.tags).map(tag =>
    [tag.id, categories.get(tag.category) + ' › ' + (tag.general ? 'General' : tag.name)]));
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
  // Reveal the target before the browser scrolls, even if the URL already ends in #prompt.
  el('prompt-link').addEventListener('click', panels.get('prompt'));
  const revealSection = () => panels.get(location.hash.slice(1))?.();
  window.addEventListener('hashchange', revealSection);
  revealSection();

  const commentResets = [...document.querySelectorAll('#decision .comment-reason')].map(label => {
    const panel = label.closest('.review-panel');
    const reason = label.querySelector('select');
    const comment = panel.querySelector('blockquote');
    const text = comment.firstElementChild;
    const initial = text.textContent;
    const button = panel.querySelector('.prompt-actions button');
    const result = panel.querySelector('[role="status"]');
    button.hidden = false;
    function update() {
      text.textContent = reason.value || initial;
      result.textContent = '';
    }
    label.hidden = false;
    reason.addEventListener('change', update);
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(comment.textContent);
        result.textContent = 'Comment copied.';
      } catch {
        window.getSelection().selectAllChildren(comment);
        result.textContent = 'Text selected. Use your device’s Copy command.';
      }
    });
    return () => {
      reason.selectedIndex = 0;
      update();
    };
  });

  // Build links only from the configured repository and a validated PR number.
  function linkPull(number, loading = false) {
    const pr = number ? repo + '/pull/' + number : '';
    const link = el('pr-link');
    link.href = pr || repo + '/pulls';
    link.querySelector('span').textContent = loading ? 'Loading PR…' : number ? 'Open PR #' + number : 'Open pull requests';
    el('decision-pr').textContent = number ? 'PR #' + number : 'this pull request';
    jump.hidden = el('pr-help').hidden = el('prompt-load').hidden = el('manual-load').hidden = !!number || loading;
    el('question-link').textContent = pr ? '\n\n' + pr : '';
    for (const resetComment of commentResets) resetComment();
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
      image = blob + 'assets/img/merchants/' + encodeURIComponent(record.image);
      links.push('Image on GitHub ' + image);
    }
    return {record, links, revision, image};
  }

  function showProposal(number, record, links, image) {
    linkPull(number);
    el('proposed-name').textContent = record.name;
    el('proposed-description').textContent = record.description;
    el('proposed-payment').textContent = record.payment || 'No instructions submitted';
    el('proposed-tags').textContent = record.tags.map(id => tagNames.get(id) || 'Unknown tag ' + id).join(', ');
    el('proposed-date-label').hidden = el('proposed-date').hidden = !record.submitted_on;
    el('proposed-date').textContent = record.submitted_on || '';
    // Keep submitted URLs inert so a click cannot open them on the reviewer's host.
    const website = el('proposed-url');
    const url = URL.canParse(record.url) ? new URL(record.url) : null;
    if (url && ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) {
      website.textContent = url.href;
      el('review-domain').textContent = url.hostname;
    } else {
      website.textContent = 'Do not visit this address. Request a public HTTP or HTTPS URL without credentials.';
    }
    el('proposed-image').hidden = !image;
    if (image) el('proposed-image').href = image;
    else el('proposed-image').removeAttribute('href');
    el('proposed-site').hidden = listing.hidden = false;
    const pr = repo + '/pull/' + number;
    const context = number ? ['PR ' + pr, 'Files changed ' + pr + '/files', ...links] : ['PR link unavailable'];
    // Substitute the JSON last, as plain text, even if it contains replacement tokens.
    preview.value = template.replace('[Insert the GitHub PR and Files changed links here]', () => context.join('\n'))
      .replace('[Paste the complete proposed merchant JSON here]', () => JSON.stringify(record, null, 2));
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
    el('proposed-site').hidden = listing.hidden = true;
    preview.value = template;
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
      if (!branch) history.replaceState(null, '', location.pathname + '?pr=' + number + location.hash);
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
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);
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
