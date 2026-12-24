/** Whether the person asked their device for less movement. */
export const calmMotion = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
