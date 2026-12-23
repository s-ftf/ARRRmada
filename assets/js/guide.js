(() => {
  'use strict';

  for (const copy of document.querySelectorAll('button[data-copy]')) {
    const preview = document.getElementById(copy.dataset.copy);
    const feedback = copy.parentElement.querySelector('[role="status"]');
    copy.hidden = false;
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(preview.value);
        feedback.textContent = preview.value === preview.defaultValue && copy.dataset.templateMessage
          ? copy.dataset.templateMessage : 'Prompt copied.';
      } catch {
        preview.focus();
        preview.select();
        feedback.textContent = 'Text selected. Use your device’s Copy command.';
      }
    });
  }

  const steps = [...document.querySelectorAll('.review-nav ol a')];
  function highlightStep() {
    const current = steps.filter(link => document.querySelector(link.hash).getBoundingClientRect().top <= 100).pop() || steps[0];
    if (current.hasAttribute('aria-current')) return;
    for (const link of steps) {
      if (link === current) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }
  highlightStep();
  document.addEventListener('scroll', highlightStep, {passive: true});
})();
