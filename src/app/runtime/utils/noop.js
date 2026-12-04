// A function that does nothing, for the place where a caller may give a callback and need not (`log = noop`). It is typed to take any arguments: a default written `() => {}` is read by the type checker as a
// function with no parameters, and every call that passes something is then an error that is only noise. Pure, no browser globals (the server uses it).

/** @type {(...args: any[]) => any} */
export const noop = () => {};
