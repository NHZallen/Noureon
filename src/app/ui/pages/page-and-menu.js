// The left menu next to or over a page that is laid in the app (the projects, the scheduled tasks), the same on a phone and on a computer: the back button of the page opens the menu (on a phone a drawer over
// the page, which stays behind its dim layer; on a wide computer the menu is docked and the page moves over to make room, styles/projects-wide.css); with the menu already open the back leaves the page. A tap
// on the dim layer shuts the menu and leaves the page there; a choice in the menu leaves the page for what was chosen. One such page is open at a time.

export const PAGE_OPENS_EVENT = 'noureon:page-opens';

export function createMenuNeighbour({ document, name }) {
  let watched = null;
  // With the rail of a computer (ui/rail/) the left menu is beside the page or comes by itself on hover: the page neither brings it nor shuts it.
  const railDocked = () => ['pinned', 'hover'].includes(document.documentElement.getAttribute('data-rail-layout'));
  const drawerOpen = () => railDocked() || Boolean(document.getElementById('sidebar')?.classList.contains('open') || document.getElementById('sidebar-overlay')?.classList.contains('visible') || document.getElementById('app-container')?.classList.contains('sidebar-open'));
  return {
    /** Brings the menu over the page. False when it is there already (or cannot come): the page is left then. */
    bring() {
      if (drawerOpen()) return false;
      const toggle = document.getElementById('menu-toggle-btn');
      if (!toggle) return false;
      toggle.click();
      return true;
    },
    /** Choosing something in the menu shuts it, as choosing a chat of the history does (on a phone the drawer, on a wide computer the docked menu). */
    shut() { if (!railDocked() && drawerOpen()) document.getElementById('menu-toggle-btn')?.click(); },
    /** Another such page that is open goes away before this one comes. */
    opens() { document.dispatchEvent(new document.defaultView.CustomEvent(PAGE_OPENS_EVENT, { detail: { name } })); },
    /** Leaves `page` ({ element, close }) when something else is chosen in the menu. */
    watch(page) {
      if (watched === page) return;
      watched = page;
      const side = document.getElementById('sidebar');
      if (!side) return;
      const stop = () => {
        side.removeEventListener('click', onPick, true);
        document.removeEventListener('noureon:chat-picked', leave);
        document.removeEventListener(PAGE_OPENS_EVENT, onOther);
        if (watched === page) watched = null;
      };
      // (Also for a chat chosen in the search, which lies over the page.)
      const leave = () => { stop(); if (page.element?.isConnected) page.close({ restore: false }); };
      const onOther = (event) => { if (event.detail?.name !== name) leave(); };
      const onPick = (event) => {
        if (!page.element?.isConnected) { stop(); return; }
        const target = event.target;
        // Leaving: a chat or a Noura of the lists, a new chat, the Extensions (not the buttons inside a row: the ⋯ of a chat, selecting). Everything else (the entry of the projects, the projects themselves, the windows
        // of the menu: search, settings, account) keeps the page; a chat chosen in the search leaves it (above), and so does another page of this kind (it says that it opens).
        const row = target?.closest?.('#history-list .sidebar-item, #astras-list > *, [data-chat-id], #new-chat-btn, #open-cli-store-btn');
        if (!row || row.closest('#sidebar-projects-list') && !row.matches('[data-chat-id]')) return;
        const button = target.closest('button');
        if (button && button !== row) return;
        if (target.closest('.conv-select-checkbox') || document.querySelector('#history-list .conv-select-checkbox')) return;
        leave();
      };
      side.addEventListener('click', onPick, true);
      document.addEventListener('noureon:chat-picked', leave);
      document.addEventListener(PAGE_OPENS_EVENT, onOther);
    }
  };
}
