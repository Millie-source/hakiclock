// The USSD menu is tested as a pure function of (phoneNumber, text), which is
// how the gateway actually drives it — no HTTP server, no ports, no waiting.

const test = require("node:test");
const assert = require("node:assert/strict");

const ussd = require("../src/routes/ussd");
const store = require("../src/store/memory");
const ladder = require("../src/escalation/ladder");
const rights = require("../src/core/rights");
const { REPORT_CATEGORIES } = require("../src/core/categories");

const PHONE = "+254712345678";

function screen(text) {
  return ussd.handle({ phoneNumber: PHONE, text });
}

test.beforeEach(() => {
  store.seed();
  ladder.stopAll();
});

test.after(() => ladder.stopAll());

test("every reachable screen fits inside the USSD limit", () => {
  // A screen over ~182 bytes is not "a bit long" — the gateway cuts it off
  // mid-word and the user never sees the option they needed.
  const paths = [
    "",
    "1",
    "1*1",
    "1*8",
    "1*1*145/25",
    "1*1*145/25*1",
    "1*1*145/25*1*John Otieno",
    "1*9",
    "2",
    "2*HK-NOPE",
    "3",
    "3*1",
    "3*9",
    "4",
    "5",
    ...rights.TOPICS.map((_, i) => `5*${i + 1}`),
    "6",
    "9",
  ];
  for (const path of paths) {
    const out = screen(path);
    assert.ok(
      Buffer.byteLength(out) <= ussd.SCREEN_LIMIT,
      `screen "${path}" is ${Buffer.byteLength(out)} bytes: ${out}`
    );
    assert.match(out, /^(CON|END) /, `screen "${path}" must open with CON or END`);
  }
});

test("the full arrest intake starts a real clock and returns a ref code", () => {
  const out = screen("1*1*145/25*1*John Otieno*0733000111");
  assert.match(out, /^END /);
  const ref = out.match(/HK-[A-Z0-9]+/);
  assert.ok(ref, `expected a ref code in: ${out}`);

  const clock = store.findClockByRef(ref[0]);
  assert.ok(clock);
  assert.equal(clock.initials, "J.O");
  assert.equal(clock.stationName, "Kayole");
  assert.equal(clock.obNumber, "145/25");
  assert.equal(clock.source, "ussd");
  assert.equal(clock.reporter, PHONE);
  assert.equal(clock.nextOfKin, "+254733000111");
  // The deadline is the computed one, never arrest + 24h assumed.
  assert.ok(["24h", "same-court-day", "next-court-day"].includes(clock.rule));
});

test("0 skips the next of kin rather than storing a bogus number", () => {
  const out = screen("1*1*0*1*Amina Hassan*0");
  const clock = store.findClockByRef(out.match(/HK-[A-Z0-9]+/)[0]);
  assert.equal(clock.nextOfKin, null);
  assert.equal(clock.obNumber, null, "0 means 'I don't know the OB number'");
});

test("a station typed in as free text still starts a clock", () => {
  const out = screen("1*8*Ruaraka*77/25*1*Peter Mwangi*0");
  const clock = store.findClockByRef(out.match(/HK-[A-Z0-9]+/)[0]);
  assert.equal(clock.stationName, "Ruaraka");
  assert.equal(clock.county, "Nyingine");
});

test("an out-of-range choice ends the session with an instruction, not a crash", () => {
  assert.match(screen("1*99"), /^END /);
  assert.match(screen("3*99"), /^END /);
  assert.match(screen("5*99"), /^END /);
  assert.match(screen("9"), /^END /);
});

test("case lookup by ref works from the keypad", () => {
  const ref = screen("1*2*OB1*1*Grace Wanjiru*0").match(/HK-[A-Z0-9]+/)[0];
  const out = screen(`2*${ref}`);
  assert.match(out, new RegExp(ref));
  assert.match(screen("2*HK-NOPE"), /Hatujapata kesi/);
});

test("an anonymous report stores no phone number anywhere", () => {
  const out = screen("3*1*1");
  const ref = out.match(/RP-[A-Z0-9]+/);
  assert.ok(ref, out);

  const report = store.state.reports.find((r) => r.id === ref[0]);
  assert.equal(report.category, REPORT_CATEGORIES[0].wall);
  assert.ok(report.hash, "the receipt hash is what makes the report provable");

  const serialized = JSON.stringify(store.state.reports);
  assert.ok(!serialized.includes(PHONE), "the MSISDN must not appear in the report store");
  assert.ok(!serialized.includes("712345678"), "not in any form");
});

test("one number can only sign a petition once", () => {
  const first = screen("6*1");
  assert.match(first, /Asante/);
  const second = screen("6*1");
  assert.match(second, /Umeshasaini/);
});
