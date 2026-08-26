// The dial code the whole service advertises.
//
// This is the one string in the product that a user has to type correctly into
// a keypad while standing outside a police station. A stale copy of it in any
// channel is a person who never reaches us, so the tests below assert that
// every channel reads the same configured value rather than a literal.

const test = require("node:test");
const assert = require("node:assert/strict");

const service = require("../src/core/service");
const ussd = require("../src/routes/ussd");
const voice = require("../src/routes/voice");
const messages = require("../src/core/messages");
const store = require("../src/store/memory");
const ladder = require("../src/escalation/ladder");
const cases = require("../src/services/cases");

const LIVE_CODE = "*789*900500#";

test.beforeEach(() => {
  store.seed();
  ladder.stopAll();
});

test.after(() => {
  ladder.stopAll();
  delete process.env.AT_USSD_CODE;
});

test("the SafeB code is what ships when nothing overrides it", () => {
  delete process.env.AT_USSD_CODE;
  assert.equal(service.ussdCode(), LIVE_CODE);
  assert.equal(service.appName(), process.env.AT_USERNAME || "SafeB");
});

test("an override reaches every channel that tells someone what to dial", () => {
  process.env.AT_USSD_CODE = "*111*222#";

  // USSD: the "wrong choice, dial again" screen.
  assert.match(ussd.handle({ phoneNumber: "+254712345678", text: "9" }), /\*111\*222#/);

  // SMS: the case receipt.
  const clock = cases.startCase({
    name: "John Otieno",
    stationId: "st-kayole",
    stationName: "Kayole",
    county: "Nairobi",
    obNumber: "145/25",
    arrestedAt: new Date(),
    reporter: "+254712345678",
    source: "ussd",
  });
  assert.match(messages.reporterConfirmation(clock), /\*111\*222#/);

  // Voice: spoken, not punctuated — a caller cannot see a screen.
  const readout = voice.handle({ isActive: "1", dtmfDigits: "2" });
  assert.match(readout, /nyota moja moja moja nyota mbili mbili mbili almasi/);
  assert.doesNotMatch(readout, /\*111/, "the voice prompt must never read punctuation aloud");

  delete process.env.AT_USSD_CODE;
});

test("a code that lost its trailing hash to dotenv is repaired, not shown raw", () => {
  // An unquoted AT_USSD_CODE=*789*900500# is parsed as a comment marker.
  process.env.AT_USSD_CODE = "*789*900500";
  assert.equal(service.ussdCode(), "*789*900500#");
  assert.match(ussd.handle({ phoneNumber: "+254712345678", text: "9" }), /\*789\*900500#/);
  delete process.env.AT_USSD_CODE;
});

test("the live code is spoken as digits a caller can key in", () => {
  assert.equal(
    service.spokenUssdCode(LIVE_CODE),
    "nyota saba nane tisa nyota tisa sifuri sifuri tano sifuri sifuri almasi"
  );
});

test("a session on an unexpected service code is still served, not refused", () => {
  // Logged, never rejected: our configuration being wrong is not a reason to
  // hang up on someone mid-arrest.
  assert.equal(service.matchesServiceCode(LIVE_CODE), true);
  assert.equal(service.matchesServiceCode("*789*900500"), true, "the trailing # is optional");
  assert.equal(service.matchesServiceCode("*384*4254#"), false);
  assert.equal(service.matchesServiceCode(undefined), true, "an absent code is not a mismatch");
});
