// What the page was doing when it stood still: the steps of a start and of a sync say their name here, and the meter (touch-meter.js, `?meter=1`) writes the names beside the times. Without the meter nothing is kept.
let take = null;

export const listenToSteps = (listener) => { take = listener; };
export const noteStep = (name) => { take?.(name); };
