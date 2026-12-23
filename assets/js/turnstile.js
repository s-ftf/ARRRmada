// Use Cloudflare's visible test widget only for local, read-only previews.
export function renderTurnstile(sitekey, action, previewOnly, onError) {
  if (previewOnly && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    sitekey = '1x00000000000000000000AA';
  }
  const container = document.getElementById('verification');
  const script = document.createElement('script');
  let widget;
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.onerror = () => onError('Verification could not load. Allow challenges.cloudflare.com and refresh the page.');
  script.onload = () => {
    widget = window.turnstile.render(container, {
      sitekey, action, theme: 'dark', size: container.clientWidth < 300 ? 'compact' : 'normal',
      'error-callback': () => onError('Verification failed. Check your connection and try again.')
    });
  };
  document.head.append(script);
  return {
    token: () => widget && window.turnstile.getResponse(widget),
    reset: () => window.turnstile.reset(widget)
  };
}
