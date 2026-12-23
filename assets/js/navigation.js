(() => {
  const menu = document.querySelector('.site-menu');

  function closeOutside(event) {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  }

  document.addEventListener('click', closeOutside);
  document.addEventListener('focusin', closeOutside);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.open) {
      menu.open = false;
      menu.querySelector('summary').focus();
    }
  });
})();
