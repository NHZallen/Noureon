// How long making small copies of pictures (server/picture-thumb.js, server/slides/render.js) keeps the server from doing anything else: the longest wait of a timer while
// twelve large pictures are made small. `node scripts/perf/server/pictures.mjs`
import { createCanvas } from '@napi-rs/canvas';
import { createHash } from 'node:crypto';
import { makeThumbnail } from '../../../server/picture-thumb.js';

const canvas = createCanvas(3200, 2400);
const context = canvas.getContext('2d');
for (let index = 0; index < 4000; index += 1) {
  context.fillStyle = `hsl(${(index * 37) % 360} 70% ${30 + (index % 40)}%)`;
  context.fillRect((index * 131) % 3100, (index * 71) % 2300, 140, 110);
}
const bytes = canvas.toBuffer('image/png');

let longest = 0;
let last = performance.now();
const beat = setInterval(() => { const now = performance.now(); longest = Math.max(longest, now - last - 5); last = now; }, 5);
await new Promise((resolve) => setTimeout(resolve, 50));
longest = 0;
last = performance.now();
const started = performance.now();
const made = await Promise.all(Array.from({ length: 12 }, () => makeThumbnail(bytes, 'image/png')));
const took = performance.now() - started;
await new Promise((resolve) => setTimeout(resolve, 20));
clearInterval(beat);
console.log(`12 pictures of ${canvas.width}x${canvas.height} made small in ${took.toFixed(0)}ms; the longest wait of everything else: ${longest.toFixed(0)}ms (${createHash('sha1').update(made[0].data).digest('hex').slice(0, 10)})`);
