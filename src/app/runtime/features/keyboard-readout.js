// ON THE TEST SITE ONLY, for one recording (2026-12-25): with `?kb` in the address the numbers an iPhone tells about its keyboard are written on the page, so that a screen recording shows them
// beside what is really seen. To be taken out before the next release (with its line in main.js).

const started = performance.now();
const events = [];
const note = (what) => { events.unshift(`${Math.round(performance.now() - started) % 100000} ${what}`); events.length = Math.min(events.length, 9); };
const view = window.visualViewport;
const round = (value) => Math.round((Number(value) || 0) * 10) / 10;
const name = (element) => element?.id || element?.className?.toString().slice(0, 18) || element?.tagName || '-';

const board = document.createElement('pre');
board.style.cssText = 'position:absolute;left:60px;top:0;z-index:2147483647;margin:0;padding:4px 6px;font:10px/1.25 ui-monospace,monospace;color:var(--text-primary);background:var(--modal-bg);border:1px solid var(--border-color);pointer-events:none;white-space:pre;';
document.body.append(board);

for (const type of ['focusin', 'focusout', 'touchend']) document.addEventListener(type, (event) => note(`${type} ${name(event.target)}`), { capture: true, passive: true });
view?.addEventListener('resize', () => note(`resize h${round(view.height)} in${window.innerHeight}`));
view?.addEventListener('scroll', () => note(`scroll o${round(view.offsetTop)} y${round(window.scrollY)}`));

const draw = () => {
  const root = document.documentElement;
  const box = document.getElementById('input-bar-container')?.getBoundingClientRect();
  const app = document.getElementById('app-container');
  const layer = document.querySelector('[data-on-page]');
  board.style.top = `${Math.max(window.scrollY, view?.pageTop || 0) + 60}px`;
  board.textContent = [
    `h${round(view?.height)} in${window.innerHeight} client${root.clientHeight} doc${root.scrollHeight}`,
    `y${round(window.scrollY)} pt${round(view?.pageTop)} ot${round(view?.offsetTop)} act ${name(document.activeElement)}`,
    `box ${round(box?.top)}-${round(box?.bottom)} app ${round(app?.getBoundingClientRect().top)}-${round(app?.getBoundingClientRect().bottom)} ${root.hasAttribute('data-typing') ? 'T' : '-'} tr${app?.style.translate || ''}`,
    `layer ${layer ? `${name(layer)} ${round(layer.getBoundingClientRect().top)} tr${layer.style.translate}` : '-'} pb${root.style.getPropertyValue('--vv-page-bottom')}`,
    ...events
  ].join('\n');
  requestAnimationFrame(draw);
};
draw();
