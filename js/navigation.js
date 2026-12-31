(function () {
  'use strict';

  const compact = window.matchMedia('(max-width: 960px)');
  const toggle = document.getElementById('navToggle');
  const drawer = document.getElementById('navDrawer');
  const links = drawer.querySelector('nav');
  const workspace = document.getElementById('navWorkspace');
  const support = document.getElementById('navSupport');

  // Move the original controls so permissions, translations and event handlers stay in sync.
  function placeLinks() {
    if (compact.matches) {
      const hadFocus = workspace.contains(document.activeElement) || support.contains(document.activeElement);
      links.append(workspace, support);
      if (hadFocus) toggle.focus({ preventScroll: true });
      return;
    }
    const wasOpen = drawer.open;
    drawer.close();
    document.querySelector('.nav-current').after(workspace);
    document.getElementById('languagePicker').after(support);
    if (wasOpen) document.getElementById('homeBtn').focus({ preventScroll: true });
  }

  compact.addEventListener('change', placeLinks);
  if (compact.matches) placeLinks();
  toggle.addEventListener('click', () => {
    toggle.focus({ preventScroll: true });
    drawer.showModal();
    links.scrollTop = 0;
  });
  // Dismiss before the selected action opens its own dialog and captures the return focus.
  drawer.addEventListener('click', event => {
    if (event.target === drawer || event.target.closest('button:enabled')) drawer.close();
  }, true);
})();
