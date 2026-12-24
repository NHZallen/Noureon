// Every block an app can be made of: name → make(app) => { dom, slot?, set(props), done?() }. `slot` is where the blocks inside it go, `done` runs after they are there.
// `app` is what a block may ask for: { press, follow, copy, ask, words, language }.

import { calendar } from './calendar-block.js';
import { chart } from './chart-block.js';
import { CONTROL_BLOCKS } from './control-blocks.js';
import { DRAW_BLOCKS } from './draw-blocks.js';
import { LAYOUT_BLOCKS } from './layout-blocks.js';
import { METER_BLOCKS } from './meter-blocks.js';
import { order } from './order-block.js';
import { PICTURE_BLOCKS } from './picture-blocks.js';
import { slider } from './slider-block.js';
import { table } from './table-block.js';
import { TEXT_BLOCKS } from './text-blocks.js';

export const BLOCKS = Object.freeze({
  ...LAYOUT_BLOCKS, ...TEXT_BLOCKS, ...CONTROL_BLOCKS, ...METER_BLOCKS, ...DRAW_BLOCKS, ...PICTURE_BLOCKS,
  Slider: slider, Table: table, Calendar: calendar, Order: order, Chart: chart
});
