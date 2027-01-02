// The page the person had beside the side panel when they sent a message: { title, url }, kept with the message (metadata `besidePage`) so that it stands above it (ui/side-panel/start-side-panel.js). Nothing on
// the website itself.
let read = () => null;
export const readBesidePageWith = (reader) => { read = reader; };
export function besidePageOf() {
  const page = read();
  return page?.url ? { besidePage: { title: String(page.title || '').slice(0, 200), url: String(page.url).slice(0, 600) } } : null;
}
