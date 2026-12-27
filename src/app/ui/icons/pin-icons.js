// The pin of everything that can be pinned (chats, Nouras, projects, spaces): a pin to pin, the same pin struck through to let go (Allen, 2026-12-27: without the stroke the two entries looked the same).

const drawn = (paths, size, width) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const pinIcon = (size = 18, width = 2) => drawn('<path d="M12 17v5"></path><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"></path>', size, width);
/** (The outline is open where the stroke crosses it: at 18 px the two lines would run into one.) */
export const unpinIcon = (size = 18, width = 2) => drawn('<path d="M12 17v5"></path><path d="M9.8 7.8 9 3h6l-1 6 3 3v2h-.9"></path><path d="M8.3 10.7 7 12v2h4.9"></path><path d="m4 4 16 16"></path>', size, width);
