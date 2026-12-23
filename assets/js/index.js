(() => {
  'use strict';

  const el = id => document.getElementById(id);
  const directory = el('merchants-section');
  const query = el('query');
  const sort = el('sort');
  const details = el('details');
  const sectionTags = el('section-tags');
  const options = [...sectionTags.querySelectorAll('[data-tag]')];
  const categories = [...el('categories').querySelectorAll('[data-category]')];
  const categoryNames = new Map(categories.map(b => [b.dataset.category, b.querySelector('span').textContent]));
  const tags = new Map(options.map(b => [b.dataset.tag, b]));
  const views = [...document.querySelectorAll('[data-view]')];
  const compare = new Intl.Collator('en', {sensitivity: 'base', numeric: true}).compare;
  const normalize = value => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’']/g, '');
  const label = button => button.querySelector('span').textContent;
  const sectionOf = id => tags.get(id).dataset.section;
  const records = [...directory.querySelectorAll('.merchant')].map(card => {
    const name = card.querySelector('h3 span').textContent;
    const url = card.querySelector('.visit').href;
    const ids = card.dataset.tags.split(',');
    // A merchant can offer several things in a single section. Count it once.
    const sections = new Set(ids.map(sectionOf));
    const description = card.querySelector('.summary').textContent;
    const keywords = ids.flatMap(id => [label(tags.get(id)), tags.get(id).dataset.aliases]);
    const text = normalize([name, description, ...keywords, ...Array.from(sections, id => categoryNames.get(id)),
      url, card.dataset.payment].join(' '));
    return {card, name, url, ids, sections, description, text, title: normalize(name), topics: normalize(keywords.join(' '))};
  });

  // A previous link may contain several tags or a retired numeric ID.
  const params = new URLSearchParams(location.search);
  let category = categoryNames.has(params.get('category')) ? params.get('category') : '';
  let selected = '';
  for (const id of (params.get('tags') || '').split(',').filter(Boolean)) {
    const target = tags.get(id) || [...options, ...categories].find(b => b.dataset.legacy?.split(',').includes(id));
    if (!target) continue;
    selected = target.dataset.tag || '';
    category = target.dataset.section || target.dataset.category;
    break;
  }
  let view = params.get('view') === 'list' ? 'list' : 'grid';
  query.value = params.get('q') || '';
  const defaultSort = () => query.value.trim() ? 'relevance' : 'asc';
  sort.value = ['asc', 'desc'].includes(params.get('sort')) ? params.get('sort') : defaultSort();

  function saveFilters() {
    const current = new URL(location.href);
    const state = {
      q: query.value.trim(), category: selected ? '' : category, tags: selected,
      sort: sort.value === defaultSort() ? '' : sort.value, view: view === 'grid' ? '' : view
    };
    for (const [key, value] of Object.entries(state)) {
      if (value) current.searchParams.set(key, value);
      else current.searchParams.delete(key);
    }
    if (el(current.hash.slice(1))?.matches('.merchant[hidden]')) current.hash = '';
    history.replaceState(null, '', current);
  }

  const populatedTags = new Set(records.flatMap(record => record.ids));
  const merchantCount = el('merchant-count');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let displayedCount;
  let countTarget;
  let countFrame = 0;

  function updateMerchantCount(total) {
    if (total === countTarget) return;
    cancelAnimationFrame(countFrame);
    const duration = countTarget === undefined ? 600 : 260;
    countTarget = total;

    // A new filter can interrupt the animation. Continue from the number on screen.
    const from = displayedCount ?? 0;
    const start = performance.now();
    function tick() {
      const t = reducedMotion.matches ? 1 : Math.min(1, (performance.now() - start) / duration);
      const next = Math.round(from + (total - from) * t * (2 - t));
      if (next !== displayedCount) {
        displayedCount = next;
        merchantCount.textContent = '(' + next + ')';
      }
      if (next !== total) countFrame = requestAnimationFrame(tick);
    }
    tick();
  }

  function relevance(record, term) {
    if (record.title === term) return 4;
    if (record.title.startsWith(term)) return 3;
    if (record.title.includes(term)) return 2;
    if (record.topics.includes(term)) return 1;
    return 0;
  }

  function render() {
    const search = query.value.trim();
    const term = normalize(search);
    const words = term.split(/\s+/);
    const counts = new Map();
    const add = key => counts.set(key, (counts.get(key) || 0) + 1);
    let total = 0;
    for (const record of records) {
      const found = words.every(word => record.text.includes(word));
      if (found) {
        record.sections.forEach(add);
        record.ids.forEach(add);
      }
      record.card.hidden = !found || (selected ? !record.ids.includes(selected) : category && !record.sections.has(category));
      if (!record.card.hidden) total++;
      record.rank = term && found ? relevance(record, term) : 0;
    }
    updateMerchantCount(total);
    el('result-status').textContent = total + (total === 1 ? ' result' : ' results');
    el('empty').hidden = total !== 0;
    for (const button of categories) {
      button.setAttribute('aria-pressed', button.dataset.category === category);
      button.querySelector('small').textContent = counts.get(button.dataset.category) || 0;
    }
    sectionTags.hidden = !category;
    el('section-all').setAttribute('aria-pressed', !selected);
    for (const [id, button] of tags) {
      button.hidden = button.dataset.section !== category || !populatedTags.has(id);
      button.setAttribute('aria-pressed', id === selected);
      button.querySelector('small').textContent = counts.get(id) || 0;
    }
    directory.querySelectorAll('.tag').forEach(b => b.setAttribute('aria-pressed', b.dataset.tag === selected));
    el('selection').hidden = !search;
    el('clear-search').hidden = !search;
    el('clear-search').textContent = '“' + search + '”  ×';
    el('clear-search').setAttribute('aria-label', 'Clear search ' + search);
    sort.querySelector('[value=relevance]').hidden = !search;
    const ordered = [...records].sort((a, b) => {
      if (sort.value === 'relevance' && a.rank !== b.rank) return b.rank - a.rank;
      return (sort.value === 'desc' ? -1 : 1) * compare(a.name, b.name);
    });
    if (ordered.some((r, i) => r.card !== directory.children[i])) {
      directory.replaceChildren(...ordered.map(r => r.card));
    }
    saveFilters();
  }

  function layout() {
    directory.classList.toggle('list', view === 'list');
    views.forEach(button => button.setAttribute('aria-pressed', button.dataset.view === view));
    saveFilters();
  }

  const edit = el('detail-edit').href;
  const report = el('report').href;
  function showDetails(record) {
    const {card, name, url, description} = record;
    el('detail-image').src = card.querySelector('img').src;
    el('detail-name').textContent = name;
    el('detail-url').textContent = new URL(url).hostname;
    el('detail-description').textContent = description;
    el('detail-payment').textContent = card.dataset.payment;
    el('detail-payment').hidden = !card.dataset.payment;
    el('detail-checked').textContent = card.dataset.confirmed
      ? 'ARRR acceptance last confirmed on ' + card.dataset.confirmed
      : 'Check with this merchant before ordering. ARRR acceptance has no recorded confirmation date.';
    el('detail-visit').href = url;
    el('detail-edit').href = edit + '?id=' + card.id;
    el('report').href = report + '?' + new URLSearchParams({title: 'Listing issue — ' + name, body: 'Merchant ' + card.id + ' (' + url + ')\n\n'});
    el('share-url').value = location.origin + location.pathname + '#' + card.id;
    el('share-url').hidden = true;
    el('copy-link').textContent = 'Copy listing link';
    details.showModal();
  }

  el('copy-link').addEventListener('click', async () => {
    const link = el('share-url');
    try {
      await navigator.clipboard.writeText(link.value);
      el('copy-link').textContent = 'Link copied';
    } catch {
      link.hidden = false;
      link.select();
    }
  });
  details.addEventListener('click', event => {
    if (event.target !== details) return;
    const box = details.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) details.close();
  });
  document.querySelector('.directory').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.view) {
      view = button.dataset.view;
      layout();
      return;
    }
    if (button.classList.contains('more')) {
      showDetails(records.find(item => item.card === button.closest('.merchant')));
      return;
    }
    if (button.id === 'clear-search' || button.classList.contains('reset')) {
      query.value = '';
      if (sort.value === 'relevance') sort.value = 'asc';
      if (button.classList.contains('reset')) category = selected = '';
    } else if (button.id === 'section-all') {
      selected = '';
    } else if (button.dataset.tag) {
      selected = button.dataset.tag;
      category = sectionOf(selected);
    } else if (button.dataset.category) {
      selected = '';
      category = button.dataset.category === category ? '' : button.dataset.category;
    }
    render();
    if (button.id === 'clear-search' || button.classList.contains('reset')) {
      query.focus({preventScroll: true});
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey &&
        !details.open && document.activeElement !== query) {
      event.preventDefault();
      query.focus();
    }
  });
  query.addEventListener('input', () => {
    sort.value = defaultSort();
    render();
  });
  sort.addEventListener('change', render);
  directory.querySelectorAll('.tag').forEach(button => { button.disabled = false; });
  document.documentElement.classList.add('enhanced');
  render();
  layout();
})();
