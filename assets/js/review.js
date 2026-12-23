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
  const openPrompt = panels.get('prompt');
  const jump = document.querySelector('.prompt-jump');
  jump.addEventListener('click', openPrompt);
  const revealSection = () => panels.get(location.hash.slice(1))?.();
  window.addEventListener('hashchange', revealSection);
  revealSection();

  // Build links only from the configured repository and a validated PR number.
  function linkPull(number) {
    const pr = number ? repo + '/pull/' + number : '';
    const link = el('pr-link');
    link.href = pr || repo + '/pulls';
    link.querySelector('span').textContent = number ? 'Open PR #' + number : 'Open pull requests';
    el('decision-pr').textContent = number ? 'PR #' + number : 'this pull request';
    jump.textContent = number ? 'Change PR' : 'Load a PR';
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
      ? input.slice(prefix.length).match(/^([1-9]\d*)(?:\/(?:files|checks))?\/?(?:[?#].*)?$/)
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
        !Array.isArray(record.tags)) {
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
    if (/^[\p{L}0-9 _-]+\.webp$/u.test(record.image)) {
      links.push('Image on GitHub ' + blob + 'assets/img/merchants/' + encodeURIComponent(record.image));
    }
    return {record, links, revision};
  }

  function showPrompt(number, record, links = []) {
    linkPull(number);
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

  function clearPrompt() {
    linkPull();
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
      showPrompt(number, record, ['Manually supplied JSON. Check it against the PR.']);
      message('Using pasted JSON for ' + record.name + '. Check it against the latest commit.');
    } catch (error) {
      message(error.message, true);
    }
  }

  async function loadProposal(branch) {
    clearPrompt();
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
      const {record, links, revision} = await readProposal(number, signal);
      manual.value = '';
      el('manual-entry').open = false;
      showPrompt(number, record, links);
      message('Loaded ' + record.name + ' from PR #' + number + ' at ' + revision.slice(0, 7) + '. Reload if the PR changes.');
    } catch (error) {
      updateManual();
      // The branch lookup can succeed even if the prompt cannot use the files.
      if (resolved) linkPull(resolved);
      openPrompt();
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
  form.addEventListener('input', updateManual);
  reset.addEventListener('click', () => {
    form.reset();
    el('manual-entry').open = false;
    clearPrompt();
    reference.focus();
  });
  form.hidden = false;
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
