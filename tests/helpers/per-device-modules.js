// Modules that hold what is in the memory of one page (the open vault, the services), loaded once for each device of a test: a module asked for with `?device=phone` brings its own copies of everything
// under src/ that it imports.
import { register } from 'node:module';

const hook = `export async function resolve(specifier, context, next) {
  const found = await next(specifier, context);
  const device = /[?&]device=(\\w+)/.exec(context.parentURL || '')?.[1];
  return device && found.url.includes('/src/') && !found.url.includes('device=') ? { ...found, url: found.url + '?device=' + device } : found;
}`;
let ready = false;

export function importForDevice(url, device) {
  if (!ready) register(`data:text/javascript,${encodeURIComponent(hook)}`);
  ready = true;
  return import(`${url.href}?device=${device}`);
}
