// Puts the clock of a test file back to the day its fixtures were written for (2026-10-30), still running forward from there. A test that gives its notes dates of that day and lets
// the code read the real clock (the fading of old notes, the days since a tidy) fails a few weeks later for no fault of the code: this is imported first in such a file.
const RealDate = Date;
const offset = RealDate.parse('2026-10-30T12:00:00.000Z') - RealDate.now();

class FixedDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(RealDate.now() + offset);
    else super(...args);
  }

  static now() {
    return RealDate.now() + offset;
  }
}

globalThis.Date = FixedDate;
