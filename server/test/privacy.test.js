// The README makes four promises about privacy. They are the kind of promise
// that is easy to keep on the day it is written and easy to break six commits
// later by adding a field to intake, so they are asserted here rather than
// remembered.

const test = require("node:test");
const assert = require("node:assert/strict");

const store = require("../src/store/memory");
const cases = require("../src/services/cases");
const ladder = require("../src/escalation/ladder");
const at = require("../src/at/client");

const REPORTER = "+254712345678";
const NEXT_OF_KIN = "+254733000111";

test.beforeEach(() => {
  store.seed();
  ladder.stopAll();
  at.outbox.length = 0;
});

test.after(() => ladder.stopAll());

test("the public wall carries no phone number, OB number or accept code", () => {
  const clock = cases.startCase({
    name: "John Otieno",
    stationId: "st-kayole",
    obNumber: "145/25",
    arrestedAt: new Date(),
    reporter: REPORTER,
    nextOfKin: NEXT_OF_KIN,
  });

  const wall = JSON.stringify(store.wallSnapshot());
  assert.ok(!wall.includes(REPORTER), "reporter MSISDN leaked to the public wall");
  assert.ok(!wall.includes(NEXT_OF_KIN), "next-of-kin MSISDN leaked to the public wall");
  assert.ok(!wall.includes("712345678"), "MSISDN leaked in local form");
  assert.ok(!wall.includes("145/25"), "OB number leaked to the public wall");
  assert.ok(!wall.includes(clock.acceptCode), "accept code leaked — anyone could claim the case");
});

test("a field added to intake does not reach the wall by default", () => {
  // publicClock is an allow-list. This test is the reason it has to stay one.
  const clock = cases.startCase({
    name: "Amina Hassan",
    stationId: "st-kamukunji",
    arrestedAt: new Date(),
    reporter: REPORTER,
  });
  clock.detaineeFullName = "Amina Hassan";
  clock.arrestingOfficer = "Sgt. Example";

  const wall = JSON.stringify(store.wallSnapshot());
  assert.ok(!wall.includes("Amina Hassan"), "full names must never reach the public wall");
  assert.ok(!wall.includes("Sgt. Example"));
});

test("the wall shows initials, not names", () => {
  cases.startCase({ name: "Grace Wanjiru", stationId: "st-kisumu", arrestedAt: new Date(), reporter: REPORTER });
  const shown = store.wallSnapshot().clocks.find((c) => c.initials === "G.W");
  assert.ok(shown, "expected the case to appear as initials");
  assert.ok(!JSON.stringify(shown).includes("Wanjiru"));
});

test("an anonymous report keeps only an unlinkable key", () => {
  const { report } = cases.fileReport({
    category: "Held past 24 hours",
    stationId: "st-central",
    msisdn: REPORTER,
  });

  const stored = JSON.stringify(store.state.reports);
  assert.ok(!stored.includes(REPORTER));
  assert.ok(!stored.includes("712345678"));
  assert.equal(report.reporterKey.length, 64, "a SHA-256 HMAC, not a number");
  assert.notEqual(report.reporterKey, REPORTER);
  assert.ok(!store.wallSnapshot().reports.some((r) => r.id === report.id && r.reporterKey === REPORTER));
});

test("report hashes chain, so a receipt proves nothing before it was edited", () => {
  const a = cases.fileReport({ category: "Bribe demanded for release", stationId: "st-kayole", msisdn: REPORTER }).report;
  const b = cases.fileReport({ category: "Assault in custody", stationId: "st-kayole", msisdn: "+254799999999" }).report;
  assert.notEqual(a.hash, b.hash);
  assert.equal(store.state.chainTip, b.hash, "the tip must advance with each report");
});

test("signing a petition does not build a register of who signed what", () => {
  cases.signPetition({ petitionId: "pt-legalaid", msisdn: REPORTER });
  const wall = JSON.stringify(store.wallSnapshot());
  assert.ok(!wall.includes(REPORTER));
  assert.ok(!wall.includes("712345678"));
  const petition = store.state.petitions.find((p) => p.id === "pt-legalaid");
  assert.ok(!("signers" in petition), "signature keys are held beside petitions, not on them");
});

test("the outbox redacts recipients", () => {
  // The outbox exists to debug the ladder, and it is served over the same
  // unauthenticated API as the public wall.
  const { router } = require("../src/routes/wall");
  const route = router.stack.find((l) => l.route && l.route.path === "/outbox");
  assert.ok(route, "expected an /outbox route");

  at.sendSMS({ to: REPORTER, message: "test", tag: "unit" });
  let payload;
  route.route.stack[0].handle({}, { json: (body) => (payload = body) });
  assert.ok(!JSON.stringify(payload).includes(REPORTER));
  assert.ok(payload.items.every((i) => i.recipients.every((r) => r.startsWith("***"))));
});
