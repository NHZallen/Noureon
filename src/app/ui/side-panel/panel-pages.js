// The menus of the side panel: each is a full page over it, its name in the middle, with ✕ (or ‹ for one opened from another). Esc goes the same way.
import { iconButton, make } from './panel-parts.js';

/** `builders`: { name: ({ body, foot, pages, args }) => ({ title, right? }) }. `text(key)`. */
export function createPages({ document, root, text, builders }) {
  let stack = []; // the pages that are open, the one that is seen last: { name, args, top }
  let sheet = null;
  let opener = null;

  const heading = (title) => {
    const node = make(document, 'div', 'pn-t', title);
    node.setAttribute('role', 'heading');
    node.setAttribute('aria-level', '2');
    return node;
  };
  const close = () => {
    stack = [];
    sheet?.remove();
    sheet = null;
    const back = opener;
    opener = null;
    if (back?.isConnected) back.focus?.({ preventScroll: true });
  };
  const back = () => { stack.pop(); if (stack.length) draw(); else close(); };
  function draw({ still = true } = {}) {
    const { name, args, top } = stack.at(-1);
    const next = make(document, 'section', `pn-sheet${still ? ' is-still' : ''}`);
    next.dataset.page = name;
    next.setAttribute('role', 'dialog');
    const body = make(document, 'div', 'pn-sb');
    const foot = make(document, 'div', 'pn-sf');
    const { title, right } = builders[name]({ body, foot, pages, args });
    const head = make(document, 'header', 'pn-hd');
    const inner = stack.length > 1;
    head.append(iconButton(document, inner ? 'left' : 'x', text(inner ? 'back' : 'close'), back), heading(title), right || make(document, 'span'));
    next.setAttribute('aria-label', title);
    next.append(head, body, ...(foot.childNodes.length ? [foot] : []));
    sheet?.remove();
    sheet = next;
    root.append(next);
    body.scrollTop = top || 0;
    if (!still) (body.querySelector('[data-first]') || head.querySelector('button')).focus({ preventScroll: true });
  }
  const pages = {
    get open() { return stack.at(-1)?.name || ''; },
    /** Opens a page: over the one that is seen when `over`, else by itself. */
    show(name, { over = false, args = {} } = {}) {
      if (!over) stack = [];
      if (!stack.length) opener ||= document.activeElement;
      else stack.at(-1).top = sheet?.querySelector('.pn-sb')?.scrollTop || 0;
      stack.push({ name, args, top: 0 });
      draw({ still: false });
    },
    /** The page that is seen is made again, where it was (something in it changed). */
    again() { if (!stack.length) return; stack.at(-1).top = sheet?.querySelector('.pn-sb')?.scrollTop || 0; draw(); },
    back, close
  };
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !stack.length || event.defaultPrevented || event.isComposing) return;
    // (A window of the app over the page, a question for instance, closes first.)
    if (document.querySelector('.modal.visible, .bottom-sheet')) return;
    event.preventDefault();
    event.stopPropagation();
    back();
  }, true);
  return pages;
}
