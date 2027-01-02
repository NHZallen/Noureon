// The line icons of the side panel (24 × 24, in the colour of the text), as in the approved demo.
const PATHS = Object.freeze({
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  pen: '<path d="M12 20h8.5M16.2 4.3a2 2 0 0 1 2.9 2.9L8 18.3l-4 1 1-4z"/>',
  clock: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5M3.5 4v4.5H8M12 7.5V12l3 2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.3-4.3"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="9.5" r="1.5"/><path d="m4 17 5-5 3 3 2-2 6 5"/>',
  file: '<path d="M14 3.5H6v17h12V7.5zM14 3.5v4h4M9 12.5h6M9 15.5h4"/>',
  cam: '<path d="M4 8h3l1.5-2.5h7L17 8h3v10.5H4z"/><circle cx="12" cy="13" r="3.3"/>',
  crop: '<path d="M7 2.5V17h14.5M2.5 7H17v14.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  hand: '<path d="M8 12V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v7.5c0 4-2.5 7-6 7-3 0-4.5-1.5-6-4L3.5 13a1.5 1.5 0 0 1 2.6-1.5L8 14"/>',
  auto: '<path d="M12 3.5 5.5 6v5.5c0 4.3 2.7 7.3 6.5 9 3.8-1.7 6.5-4.7 6.5-9V6zM9 12l2.2 2.2L15.2 10"/>',
  fast: '<path d="m5 6 7 6-7 6zM12.5 6l7 6-7 6z"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  cursor: '<path d="m5 3.5 14.5 7.5-6.3 1.8-2.7 6z"/>',
  type: '<path d="M5 7V5h14v2M12 5v14M9.5 19h5"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h3"/>',
  off: '<path d="M3 3l18 18M8.5 8.7A9 9 0 0 0 4 11.5M12 7c3 0 5.7 1.3 8 4.5M9 15a4.5 4.5 0 0 1 4-1.2M12 19h.01"/>',
  screen: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M9 20h6M12 16.5V20"/>',
  pin: '<path d="M9 4h6l-1 6 3.5 3.5H6.5L10 10zM12 13.5V20"/>',
  share: '<path d="M12 14V4M8 7.5 12 3.5l4 4M5 12v7.5h14V12"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>',
  list: '<path d="M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c-5 5-5 12 0 17M12 3.5c5 5 5 12 0 17"/>',
  research: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8M7.5 11.5l2-2 1.5 1.5 2.5-2.5"/>',
  study: '<path d="m3 9 9-4 9 4-9 4zM7 11v4.5c3 2 7 2 10 0V11M21 9v5"/>'
});

/** The markup of an icon. */
export const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PATHS[name] || ""}</svg>`;
