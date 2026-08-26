// SMS and Voice on separate Africa's Talking accounts.
//
// While testing, SMS runs on sandbox and Voice stays live. The tests that
// matter here are the ones about what must NOT happen: a sandbox intent
// turning into live SMS to a detainee's family, or a live sender ID being
// attached to a sandbox message.

const test = require("node:test");
const assert = require("node:assert/strict");

const at = require("../src/at/client");

const LIVE = { AT_USERNAME: "SafeB", AT_API_KEY: "live-key", AT_SHORTCODE: "AFTKNG" };
const SMS_KEYS = ["AT_SMS_USERNAME", "AT_SMS_API_KEY", "AT_SMS_SHORTCODE"];

function env(vars) {
  for (const k of [...Object.keys(LIVE), ...SMS_KEYS]) delete process.env[k];
  Object.assign(process.env, vars);
}

test.afterEach(() => env({}));

test("one account by default — every channel shares it", () => {
  env(LIVE);
  assert.equal(at.credentials("sms").username, "SafeB");
  assert.equal(at.credentials("voice").username, "SafeB");
  assert.equal(at.credentials("sms").from, "AFTKNG");
  assert.equal(at.isLive("sms"), true);
  assert.equal(at.isLive("voice"), true);
});

test("AT_SMS_* moves SMS to sandbox and leaves Voice live", () => {
  env({ ...LIVE, AT_SMS_USERNAME: "sandbox", AT_SMS_API_KEY: "sandbox-key" });

  assert.equal(at.credentials("sms").username, "sandbox");
  assert.equal(at.credentials("sms").apiKey, "sandbox-key");
  assert.equal(at.credentials("voice").username, "SafeB", "Voice must stay on the live account");
  assert.equal(at.credentials("voice").voiceFrom, process.env.AT_VOICE_NUMBER || "");
});

test("the live sender ID is not carried onto a sandbox message", () => {
  // Sandbox rejects a `from` it does not own, and AFTKNG belongs to the live
  // account. Inheriting it would fail every sandbox send.
  env({ ...LIVE, AT_SMS_USERNAME: "sandbox", AT_SMS_API_KEY: "sandbox-key" });
  assert.equal(at.credentials("sms").from, "", "sandbox SMS must go out with no sender ID");
  assert.equal(at.credentials("voice").from, "AFTKNG", "the live account keeps its own");
});

test("SMS pinned to sandbox with no key simulates — it does not fall back to live", () => {
  // The failure this guards against sends real SMS to real families under the
  // belief that we were pointed at a simulator.
  env({ ...LIVE, AT_SMS_USERNAME: "sandbox" });

  assert.equal(at.credentials("sms").apiKey, "", "no key means no key");
  assert.equal(at.isLive("sms"), false, "SMS must simulate");
  assert.notEqual(at.credentials("sms").apiKey, LIVE.AT_API_KEY, "never the live key");
  assert.equal(at.isLive("voice"), true, "Voice is unaffected");
  assert.equal(at.isLive(), true, "some channel is live, so the mock feed stays off");
});

test("an outbox line records which account it went out on", async () => {
  env({ ...LIVE, AT_SMS_USERNAME: "sandbox" });
  at.outbox.length = 0;

  await at.sendSMS({ to: "+254712345678", message: "test", tag: "acct-test" });
  const [line] = at.outbox;
  assert.equal(line.account, "sandbox");
  assert.equal(line.simulated, true, "no sandbox key yet, so nothing was really sent");

  at.outbox.length = 0;
});
