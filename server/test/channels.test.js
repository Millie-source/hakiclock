// SMS, Voice and the escalation ladder.

const test = require("node:test");
const assert = require("node:assert/strict");

process.env.PARALEGALS = "W. Njoroge:Nairobi:+254700000001,A. Ochieng:Kisumu:+254700000002";

const sms = require("../src/routes/sms");
const voice = require("../src/routes/voice");
const store = require("../src/store/memory");
const cases = require("../src/services/cases");
const ladder = require("../src/escalation/ladder");
const at = require("../src/at/client");
const messages = require("../src/core/messages");

const REPORTER = "+254712345678";
const DUTY = "+254700000001";

function newCase(overrides = {}) {
  return cases.startCase({
    name: "John Otieno",
    stationId: "st-kayole",
    stationName: "Kayole",
    county: "Nairobi",
    obNumber: "145/25",
    arrestedAt: new Date(),
    reporter: REPORTER,
    nextOfKin: "+254733000111",
    source: "ussd",
    ...overrides,
  });
}

function sent(tagPrefix) {
  return at.outbox.filter((o) => String(o.tag).startsWith(tagPrefix));
}

test.beforeEach(() => {
  store.seed();
  ladder.stopAll();
  at.outbox.length = 0;
  sms.optedOut.clear();
});

test.after(() => ladder.stopAll());

test("every message the ladder can send fits a single SMS part", () => {
  // Two parts is two chances for the network to drop half of it, and the
  // half that arrives is the half without the helpline numbers.
  const clock = newCase({ stationName: "Mombasa Central", county: "Uasin Gishu" });
  const all = [
    messages.reporterConfirmation(clock),
    messages.nextOfKinAlert(clock),
    messages.paralegalPage(clock),
    messages.escalation(clock, 2),
    messages.escalation(clock, 3),
    messages.noAdvocate(clock),
    messages.deadlineWarning(clock),
    messages.breach(clock),
    messages.acceptConfirmation(clock),
    messages.caseStatus(clock),
    messages.callbackQueued(),
    sms.HELP,
  ];
  for (const text of all) {
    assert.equal(messages.smsParts(text), 1, `over one SMS part (${text.length}): ${text}`);
  }
});

test("the ladder pages the duty paralegal for the case's county", async () => {
  const clock = newCase();
  await ladder.steps.stepPage(clock);
  const page = sent(`page:${clock.id}`);
  assert.equal(page.length, 1);
  assert.deepEqual(page[0].to, [DUTY], "Nairobi case pages the Nairobi paralegal only");
  assert.match(page[0].message, new RegExp(`ACCEPT ${clock.acceptCode}`));
});

test("an accept code from the rota claims the case and names the paralegal", async () => {
  const clock = newCase();
  await sms.handleCommand({ from: DUTY, text: `accept ${clock.acceptCode}` });
  assert.equal(clock.status, "accepted");
  assert.equal(clock.paralegal, "W. Njoroge", "named from the rota, not the phone number");
  assert.equal(sent(`accepted:${clock.id}`).length, 1);
});

test("a second paralegal is told the case is already taken", async () => {
  const clock = newCase();
  await sms.handleCommand({ from: DUTY, text: `ACCEPT ${clock.acceptCode}` });
  await sms.handleCommand({ from: "+254700000002", text: `ACCEPT ${clock.acceptCode}` });
  assert.equal(sent("taken").length, 1);
});

test("accepting silences the paging rungs but never the deadline ones", async () => {
  const clock = newCase();
  clock.status = "accepted";
  clock.paralegal = "W. Njoroge";

  await ladder.steps.stepPage(clock);
  await ladder.steps.stepEscalate(clock, 2);
  assert.equal(sent("page:").length, 0, "no paging once someone owns the case");
  assert.equal(sent("tier2:").length, 0);

  // An assigned lawyer is not an arraigned detainee: the clock still runs.
  await ladder.steps.stepBreach(clock);
  assert.equal(sent(`breach:${clock.id}`).length, 1);
  assert.equal(clock.status, "breached");
});

test("when nobody accepts, the reporter is told so and given the helplines", async () => {
  const clock = newCase();
  await ladder.steps.stepEscalate(clock, 3);
  const fallback = sent(`no-advocate:${clock.id}`);
  assert.equal(fallback.length, 1, "the failure path must fire, not fail silently");
  assert.match(fallback[0].message, new RegExp(messages.NLAS));
  assert.equal(clock.status, "unclaimed");
});

test("a breach is counted against the station exactly once", async () => {
  const clock = newCase();
  const before = store.state.breachesByStation.get("st-kayole") || 0;
  await ladder.steps.stepBreach(clock);
  await ladder.steps.stepBreach(clock);
  assert.equal(store.state.breachesByStation.get("st-kayole"), before + 1);
  assert.equal(sent(`breach:${clock.id}`).length, 1);
});

test("STOP is honoured, and the confirmation still gets through", async () => {
  newCase();
  await sms.handleCommand({ from: REPORTER, text: "STOP" });
  assert.equal(sent("optout").length, 1);
  at.outbox.length = 0;
  await sms.handleCommand({ from: REPORTER, text: "STATUS HK-NOPE" });
  assert.equal(at.outbox.length, 0, "nothing may be sent to a number that opted out");
});

test("an unrecognised message gets help rather than silence", async () => {
  await sms.handleCommand({ from: REPORTER, text: "nisaidie tafadhali" });
  assert.equal(sent("help").length, 1);
});

test("replying 1 alerts IPOA for the sender's own case", async () => {
  const clock = newCase();
  await sms.handleCommand({ from: REPORTER, text: "1" });
  assert.equal(clock.ipoaAlerted, true);
  assert.equal(sent(`ipoa-ack:${clock.id}`).length, 1);
});

test("voice bridges an outbound reverse-dial straight to counsel", () => {
  process.env.DUTY_ADVOCATE = "+254733112233";
  const xml = voice.handle({ isActive: "1", direction: "Outbound", callerNumber: REPORTER });
  assert.match(xml, /<Dial phoneNumbers="\+254733112233"/);
  assert.ok(!xml.includes("<GetDigits"), "they already asked for an advocate");
  delete process.env.DUTY_ADVOCATE;
});

test("voice never pretends to connect someone when nobody is on the rota", () => {
  // With no DUTY_ADVOCATE and only the placeholder rota, there is genuinely
  // nobody to bridge to. Dialling a demo number would connect a person in a
  // detention emergency to a stranger, and saying nothing would leave them
  // holding a silent line.
  const rota = process.env.PARALEGALS;
  delete process.env.DUTY_ADVOCATE;
  delete process.env.PARALEGALS;
  try {
    const xml = voice.handle({ isActive: "1", direction: "Inbound", dtmfDigits: "1" });
    assert.ok(!xml.includes("<Dial"), "must not dial a placeholder number");
    assert.match(xml, /Samahani/);
    assert.match(xml, /0800 720 440/, "the real helpline is read out instead");
  } finally {
    process.env.PARALEGALS = rota;
  }
});

test("voice escapes anything interpolated into the XML", () => {
  process.env.DUTY_ADVOCATE = '+254"><Say>pwned</Say><Dial phoneNumbers="+1';
  const xml = voice.handle({ isActive: "1", direction: "Outbound" });
  assert.ok(!xml.includes("<Say>pwned</Say>"), "injected markup must not survive");
  assert.match(xml, /&quot;/);
  delete process.env.DUTY_ADVOCATE;
});

test("a hangup notification returns no call flow", () => {
  assert.equal(voice.handle({ isActive: "0", durationInSeconds: "42" }), null);
});

test("local keypad numbers are normalised to E.164 for the gateway", () => {
  assert.equal(at.normalizeMsisdn("0722000111"), "+254722000111");
  assert.equal(at.normalizeMsisdn("254722000111"), "+254722000111");
  assert.equal(at.normalizeMsisdn("+254722000111"), "+254722000111");
  assert.equal(at.normalizeMsisdn("722000111"), "+254722000111");
  assert.equal(at.normalizeMsisdn(""), null);
});
