(() => {
  'use strict';

  const el = id => document.getElementById(id);
  const form = el('transfer-values');
  const status = el('values-status');
  const prompt = el('setup-prompt');
  const repoInput = el('destination-repo');
  const siteInput = el('destination-site');
  const workerInput = el('destination-worker');
  const examples = [...document.querySelectorAll('[data-value]')];
  const defaults = new Map(examples.map(item => [item.dataset.value, item.textContent]));

  function display(values, details, message) {
    for (const item of examples) {
      item.textContent = values[item.dataset.value] ?? defaults.get(item.dataset.value);
    }
    prompt.value = prompt.defaultValue + details;
    el('copy-status').textContent = '';
    status.textContent = message;
  }

  function invalid(field, message) {
    field.setCustomValidity(message);
    field.reportValidity();
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const repo = repoInput.value.trim().replace(/^https:\/\/github\.com\//i, '').replace(/\/$/, '');
    if (!/^[a-z\d][a-z\d-]*\/[\w.-]+$/i.test(repo) || /\/\.{1,2}$/.test(repo)) {
      return invalid(repoInput, 'Use a GitHub owner/repository name, such as example-org/ARRRmada.');
    }
    const [owner, project] = repo.split('/');
    const pagesHost = owner.toLowerCase() + '.github.io';
    const defaultBase = project.toLowerCase() === pagesHost ? '' : '/' + project;
    // Only public HTTPS names and simple paths belong in the examples and shell commands.
    const site = siteInput.value.trim().replace(/\/$/, '') || 'https://' + pagesHost + defaultBase;
    if (!/^https:\/\/(?:[a-z\d-]+\.)+[a-z]+(?:\/[\w.-]+)*$/i.test(site) || /\/\.{1,2}(\/|$)/.test(site)) {
      return invalid(siteInput, 'Use a public HTTPS site URL without credentials, query parameters or fragments.');
    }
    const {origin, hostname, pathname} = new URL(site);
    const base = pathname === '/' ? '' : pathname;
    const values = {repo, owner, origin, hostname, base, site: origin + base};
    if (!hostname.endsWith('.github.io')) {
      values.routeHost = hostname;
      // A public hostname alone cannot identify the zone managed in Cloudflare.
      values.routeZone = hostname.split('.').length === 2 ? hostname : 'YOUR_CLOUDFLARE_ZONE';
    }
    let details = '\n\nDestination repository https://github.com/' + repo + '\nPublic site ' + values.site;
    const worker = workerInput.value.trim().toLowerCase().replace(/\/$/, '');
    if (worker) {
      if (!/^https:\/\/[a-z\d-]+\.[a-z\d-]+\.workers\.dev$/.test(worker)) {
        return invalid(workerInput, 'Use the production https://name.account.workers.dev URL without an API path.');
      }
      values.worker = worker;
      values.workerName = new URL(worker).hostname.split('.')[0];
      details += '\nProduction Worker ' + worker;
    }
    display(values, details, 'Updated the prompt and examples for ' + values.site + '.' +
      (worker ? '' : ' The Worker address is still an example.'));
  });

  const initialStatus = status.textContent;
  form.addEventListener('reset', () => {
    for (const field of form.querySelectorAll('input')) field.setCustomValidity('');
    display({}, '', initialStatus);
  });
  form.addEventListener('input', event => {
    event.target.setCustomValidity('');
    status.textContent = 'Choose Update examples to apply your changes.';
  });
  form.hidden = false;
})();
