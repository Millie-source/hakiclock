// The Article 49 rule is the one thing in this codebase that must not be
// wrong. A false deadline either raises an alarm against a police station
// that did nothing wrong, or fails to raise one when a person's
// constitutional window is closing.

const test = require("node:test");
const assert = require("node:assert/strict");

const { computeDeadline, isCourtDay, urgency } = require("../src/core/clock");

test("a weekday arrest inside court hours is plain 24 hours", () => {
  const { deadline, rule } = computeDeadline("2026-08-11T10:00:00");
  assert.equal(rule, "24h");
  assert.equal(deadline.toISOString().slice(0, 16), "2026-08-12T07:00");
});

test("a Friday evening arrest rolls to the close of Monday, not Saturday", () => {
  // The case the README leads with: naive arrest+24h says Saturday 20:00 and
  // would fire an alarm at a station on a weekend.
  const { deadline, rule } = computeDeadline("2026-08-14T20:00:00");
  assert.equal(rule, "next-court-day");
  assert.equal(deadline.getDay(), 1, "expected a Monday");
  assert.equal(deadline.getHours(), 17);
});

test("expiry before the court opens resolves to that same court day", () => {
  // Arrested Monday 06:00 -> 24h lands Tuesday 06:00, before the court sits.
  // We take the purposive reading: the next sitting is that same morning.
  const { deadline, rule } = computeDeadline("2026-08-17T06:00:00");
  assert.equal(rule, "same-court-day");
  assert.equal(deadline.getDay(), 2, "expected a Tuesday");
  assert.equal(deadline.getHours(), 17);
});

test("a gazetted holiday is not a court day", () => {
  assert.equal(isCourtDay(new Date("2026-12-25T10:00:00")), false, "Christmas Day");
  assert.equal(isCourtDay(new Date("2026-08-15T10:00:00")), false, "a Saturday");
  assert.equal(isCourtDay(new Date("2026-08-11T10:00:00")), true, "an ordinary Tuesday");
});

test("the holiday set pushes the deadline past the holiday", () => {
  // Arrested 11 Dec 18:00 -> 24h lands 12 Dec 18:00, which is Jamhuri Day.
  const { deadline, rule } = computeDeadline("2026-12-11T18:00:00");
  assert.equal(rule, "next-court-day");
  assert.notEqual(deadline.toISOString().slice(0, 10), "2026-12-12");
});

test("an invalid arrest time is rejected rather than guessed at", () => {
  assert.throws(() => computeDeadline("not a date"), /invalid arrest time/);
});

test("urgency bands carry a label and an icon, never colour alone", () => {
  const now = new Date("2026-08-11T10:00:00");
  const at = (h) => urgency(new Date(now.getTime() + h * 3600e3), now);
  assert.equal(at(-1).band, "breached");
  assert.equal(at(0.5).band, "critical");
  assert.equal(at(3).band, "serious");
  assert.equal(at(8).band, "warning");
  assert.equal(at(20).band, "ok");
  for (const h of [-1, 0.5, 3, 8, 20]) {
    assert.ok(at(h).label.length > 0, "every band needs a written label");
    assert.ok(at(h).icon.length > 0, "every band needs an icon");
  }
});
