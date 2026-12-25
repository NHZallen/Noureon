// What the styles need to know about the whole page, said as an attribute. A rule like `html:has(#app-container:not(.hidden))` makes the browser look through every element of the page
// each time one is added, which with a long chat was a third of the work of drawing an answer while it is written (2026-12-25, a phone at a quarter of the speed: 3.6 s of 11 s).
//   html[data-page-still]                    the page does not scroll and shows no scroll bar: the starting cover, the app or the store is on the screen, or the page of a visitor is fading out
//   #scroll-to-bottom-btn[data-under-menu]   the menu of the plus button is open over it (on a computer)
// index.html has the first one written in it, for the cover is there before any script.

export function watchPageStill(document, Observer = globalThis.MutationObserver) {
  if (!Observer || !document?.documentElement) return () => {};
  const byId = (id) => document.getElementById(id);
  const shown = (id) => { const node = byId(id); return Boolean(node && !node.classList.contains('hidden')); };
  const tell = () => {
    const still = Boolean(document.querySelector('#app > [data-startup-skeleton]')) || Boolean(byId('auth-container')?.classList.contains('fade-out')) || shown('app-container') || shown('store-container');
    document.documentElement.toggleAttribute('data-page-still', still);
    // (While a sent message is edited the menu stands at that message, not over the button.)
    const menu = byId('file-options-popover')?.classList;
    byId('scroll-to-bottom-btn')?.toggleAttribute('data-under-menu', Boolean(menu?.contains('visible') && !menu.contains('message-edit-shared-popover')));
  };
  const observer = new Observer((changes) => {
    if (changes.some((change) => change.type === 'childList')) attach();
    tell();
  });
  // The parts are put into #app when the app starts (bootstrap/mount-shell.js), so they are looked for again when its children change.
  function attach() {
    for (const node of [document.body, byId('app')]) if (node) observer.observe(node, { childList: true });
    for (const id of ['auth-container', 'app-container', 'store-container', 'file-options-popover']) {
      const node = byId(id);
      if (node) observer.observe(node, { attributes: true, attributeFilter: ['class'] });
    }
  }
  attach();
  tell();
  return () => observer.disconnect();
}
