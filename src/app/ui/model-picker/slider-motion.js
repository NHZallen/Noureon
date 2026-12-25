// How the large slider of a phone comes and goes (council-controls-phone.js), as the reference app has it (Allen's recording, 2026-12-25, picture by picture): it grows out of the button of the
// model, whose name rises to stand above it, and shrinks back into the button. Only places, sizes and opacity that a phone draws without laying the page out. (`translate` and `scale`, not
// `transform`: that one is held at none for every button, settings.css.)

const OPEN = { duration: 340, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const CLOSE = { duration: 200, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' };
/** The size it begins with, and how far into the slider the button lies (px). */
const SMALL = 0.22;
const REACH = 48;
const REST = { translate: '0px 0px', scale: '1' };

const parts = (container) => {
  const panel = container.querySelector('#model-depth-popover');
  return {
    panel,
    chip: container.querySelector('#model-picker-btn .mp-trigger-name'),
    title: panel?.querySelector('.mp-quick-title'),
    name: panel?.querySelector('.mp-quick-name'),
    slider: panel?.querySelector('.mp-slider-wrap'),
    haze: [...container.querySelectorAll('.mp-haze')]
  };
};

/** Where the two begin (and end): the slider small on the button, its title on the button's name. */
const small = ({ chip, title, name, slider }, win) => {
  const button = chip.getBoundingClientRect();
  const words = name.getBoundingClientRect();
  const bar = title.getBoundingClientRect();
  const track = slider.getBoundingClientRect();
  const size = (element) => Number.parseFloat(win.getComputedStyle(element).fontSize) || 16;
  const middle = (rect) => rect.top + rect.height / 2;
  title.style.transformOrigin = `${words.left - bar.left}px 50%`;
  slider.style.transformOrigin = `${REACH}px 50%`;
  return {
    title: { translate: `${button.left - words.left}px ${middle(button) - middle(words)}px`, scale: String(size(chip) / size(name)) },
    slider: { translate: `${button.left - track.left - REACH / 2}px ${middle(button) - middle(track)}px`, scale: String(SMALL) }
  };
};

const canMove = (win, at) => Boolean(at.panel && at.chip && at.title && at.name && at.slider && typeof at.slider.animate === 'function' && !win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

/** Plays the slider that has just been opened. */
export function raiseSlider(container, win) {
  const at = parts(container);
  if (!canMove(win, at)) return;
  const from = small(at, win);
  at.slider.animate([{ ...from.slider, opacity: 0 }, { opacity: 1, offset: 0.22 }, { ...REST, opacity: 1 }], OPEN);
  at.title.animate([from.title, REST], OPEN);
  at.title.querySelector('svg')?.animate([{ opacity: 0 }, { opacity: 1 }], OPEN);
  // (Each layer by itself: one that is less than whole around them would leave them nothing to blur.)
  for (const layer of at.haze) layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
}

/** Plays the slider back into its button, then `done()` (at once where nothing moves). */
export function lowerSlider(container, win, done) {
  const at = parts(container);
  if (!at.panel?.classList.contains('visible') || !canMove(win, at)) {
    done();
    return;
  }
  // (A second press while it goes changes nothing.)
  if (at.panel.classList.contains('is-leaving')) return;
  at.panel.classList.add('is-leaving');
  const to = small(at, win);
  const timing = { ...CLOSE, fill: 'forwards' };
  at.title.animate([{ ...REST, opacity: 1 }, { opacity: 1, offset: 0.7 }, { ...to.title, opacity: 0.4 }], timing);
  at.title.querySelector('svg')?.animate([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }], timing);
  for (const layer of at.haze) layer.animate([{ opacity: 1 }, { opacity: 0 }], timing);
  const last = at.slider.animate([{ ...REST, opacity: 1 }, { opacity: 1, offset: 0.55 }, { ...to.slider, opacity: 0 }], timing);
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    done();
  };
  last.finished.then(end, end);
  win.setTimeout(end, CLOSE.duration + 120);
}
