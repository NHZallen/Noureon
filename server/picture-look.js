// What this server sees in a picture from the web before anybody else does (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §27): whether it is a photograph or only a sign,
// and a small copy of it, for the sheet a model chooses from.
//
// A logo, a line of writing on a card, a drawing in a few strokes is mostly one colour and has few others; a thing photographed on white has a hundred shades. Measured on the 99 pictures
// of 15 real searches: signs 0.72 and more of one colour with 8 to 56 shades, plants on white 0.59 to 0.69 with about 100.

const SIDE = 64;
const GROUND = 0.7;
const SHADES = 60;
/** A shade counts from so many of the 4096 points on: the edges of letters make many that stand once. */
const POINTS = 3;
const LONG_SIDE = 1200;
const QUALITY = 80;
const [CELL_WIDTH, CELL_HEIGHT, GAP, COLUMNS, SHEET_QUALITY] = [432, 324, 6, 3, 78];
/** Two rows are drawn smaller. One row is not: Jev takes no picture with a side under about 280 (tried on 2026-12-25: 256 is refused, 288 is taken). */
const TWO_ROWS = 2 / 3;
/** The strokes of the numbers on the sheet, as on a pocket calculator: this server may have no letters at all. x, y, width, height in units. */
const STROKES = Object.freeze({ a: [1, 0, 2, 1], b: [3, 1, 1, 2], c: [3, 4, 1, 2], d: [1, 6, 2, 1], e: [0, 4, 1, 2], f: [0, 1, 1, 2], g: [1, 3, 2, 1] });
const DIGITS = Object.freeze(['', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc']);
/** So many stand on a sheet. */
export const SHEET_MOST = DIGITS.length - 1;

let canvasModule;
const canvas = async () => { canvasModule ??= await import('@napi-rs/canvas'); return canvasModule; };

/** The picture at most 1200 pixels long, as WebP (which keeps clear places). */
export async function shrink(bytes) {
  const { createCanvas, loadImage } = await canvas();
  const picture = await loadImage(bytes);
  const scale = Math.min(1, LONG_SIDE / Math.max(picture.width, picture.height));
  const [width, height] = [picture.width, picture.height].map((side) => Math.max(1, Math.round(side * scale)));
  const surface = createCanvas(width, height);
  surface.getContext('2d').drawImage(picture, 0, 0, width, height);
  return { bytes: await surface.encode('webp', QUALITY), type: 'image/webp' };
}

function isPlain(small) {
  const { data } = small.getContext('2d').getImageData(0, 0, SIDE, SIDE);
  const shades = new Map();
  for (let at = 0; at < data.length; at += 4) {
    const shade = ((data[at] >> 4) << 8) | ((data[at + 1] >> 4) << 4) | (data[at + 2] >> 4);
    shades.set(shade, (shades.get(shade) || 0) + 1);
  }
  const counts = [...shades.values()];
  return Math.max(...counts) >= GROUND * SIDE * SIDE && counts.filter((count) => count >= POINTS).length <= SHADES;
}

/** `{ width, height, plain, small }`: how large its link will be, whether it is only a sign, and its cell for the sheet. */
export async function glance(bytes) {
  const { createCanvas, loadImage } = await canvas();
  const picture = await loadImage(bytes);
  // Seen on white: a sign with nothing behind it is one too.
  const onWhite = (width, height) => { const surface = createCanvas(width, height); const context = surface.getContext('2d'); context.fillStyle = '#ffffff'; context.fillRect(0, 0, width, height); return [surface, context]; };
  const [square, inSquare] = onWhite(SIDE, SIDE);
  inSquare.drawImage(picture, 0, 0, SIDE, SIDE);
  const [small, inSmall] = onWhite(CELL_WIDTH, CELL_HEIGHT);
  const fit = Math.min(CELL_WIDTH / picture.width, CELL_HEIGHT / picture.height);
  inSmall.drawImage(picture, (CELL_WIDTH - picture.width * fit) / 2, (CELL_HEIGHT - picture.height * fit) / 2, picture.width * fit, picture.height * fit);
  const scale = Math.min(1, LONG_SIDE / Math.max(picture.width, picture.height));
  return { width: Math.max(1, Math.round(picture.width * scale)), height: Math.max(1, Math.round(picture.height * scale)), plain: isPlain(square), small };
}

/** The small copies side by side, three in a row, each with its number in the corner: a JPEG as base64. */
export async function sheetOf(smalls) {
  const { createCanvas } = await canvas();
  const scale = smalls.length > COLUMNS ? TWO_ROWS : 1;
  const [cellWidth, cellHeight] = [CELL_WIDTH * scale, CELL_HEIGHT * scale];
  const columns = Math.min(COLUMNS, smalls.length);
  const surface = createCanvas(columns * (cellWidth + GAP) - GAP, Math.ceil(smalls.length / COLUMNS) * (cellHeight + GAP) - GAP);
  const context = surface.getContext('2d');
  context.fillStyle = '#808080';
  context.fillRect(0, 0, surface.width, surface.height);
  smalls.slice(0, SHEET_MOST).forEach((small, i) => {
    const [left, top] = [(i % COLUMNS) * (cellWidth + GAP), Math.floor(i / COLUMNS) * (cellHeight + GAP)];
    context.drawImage(small, left, top, cellWidth, cellHeight);
    context.fillStyle = '#000000';
    context.fillRect(left, top, 26, 36);
    context.fillStyle = '#ffffff';
    for (const stroke of DIGITS[i + 1]) { const [x, y, width, height] = STROKES[stroke]; context.fillRect(left + 5 + x * 4, top + 4 + y * 4, width * 4, height * 4); }
  });
  return (await surface.encode('jpeg', SHEET_QUALITY)).toString('base64');
}
