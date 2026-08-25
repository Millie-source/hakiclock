// The only module in the codebase that knows Africa's Talking exists.
//
// Everything above it — the escalation ladder, the USSD handler, the voice
// bridge — calls sendSMS()/callUser() and gets back the same result object
// whether the message went to the real gateway or to the simulator. That is
// what lets slice 2 be built, demoed and tested before the API key lands.
//
// Credentials are read lazily rather than at require() time so that dropping
// AT_API_KEY into .env and restarting is the *only* step needed to go live.

const { broadcast } = require("../realtime/ws");

let sdk = null;
let sdkKey = null;

function credentials() {
  return {
    username: process.env.AT_USERNAME || "sandbox",
    apiKey: process.env.AT_API_KEY || "",
    // Sender ID / shortcode. Sandbox has no shortcode, and the SDK must then
    // be called with `from` omitted entirely rather than set to an empty
    // string, which the gateway rejects.
    from: process.env.AT_SHORTCODE || "",
    // The number Voice dials *from*. On sandbox this is the +254 number
    // attached to the account; live it is the purchased number.
    voiceFrom: process.env.AT_VOICE_NUMBER || "",
  };
}

/** True once real credentials are present — the switch the whole file turns on. */
function isLive() {
  return Boolean(process.env.AT_API_KEY);
}

function client() {
  const { username, apiKey } = credentials();
  if (!apiKey) return null;
  // Rebuild if the key changed under us (test suites swap it per case).
  if (!sdk || sdkKey !== apiKey) {
    sdk = require("africastalking")({ username, apiKey });
    sdkKey = apiKey;
  }
  return sdk;
}

// Everything the gateway was asked to do, newest first. Kept in memory so the
// Justice Wall can show the escalation ladder actually firing during a demo,
// and so tests can assert on what would have been sent.
const outbox = [];
const MAX_OUTBOX = 60;

function record(entry) {
  const item = { at: new Date().toISOString(), simulated: !isLive(), ...entry };
  outbox.unshift(item);
  outbox.length = Math.min(outbox.length, MAX_OUTBOX);
  broadcast("at_traffic", item);
  return item;
}

/** Kenyan local numbers are typed as 07.. on a keypad; the gateway wants E.164. */
function normalizeMsisdn(raw) {
  const digits = String(raw || "").replace(/[^\d+]/g, "");
  if (!digits) return null;
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("254")) return `+${digits}`;
  if (digits.startsWith("0")) return `+254${digits.slice(1)}`;
  if (digits.length === 9) return `+254${digits}`;
  return `+${digits}`;
}

/**
 * Send an SMS. Never throws: an SMS failure must not take down the USSD
 * response the detainee's cousin is waiting on, so delivery problems are
 * recorded and returned, not raised.
 */
async function sendSMS({ to, message, tag = "sms" }) {
  const recipients = (Array.isArray(to) ? to : [to]).map(normalizeMsisdn).filter(Boolean);
  if (!recipients.length) {
    return record({ channel: "sms", tag, ok: false, error: "no valid recipient", message });
  }

  const at = client();
  if (!at) {
    return record({ channel: "sms", tag, ok: true, to: recipients, message });
  }

  const { from } = credentials();
  try {
    const payload = { to: recipients, message };
    if (from) payload.from = from;
    const res = await at.SMS.send(payload);
    return record({ channel: "sms", tag, ok: true, to: recipients, message, gateway: res });
  } catch (err) {
    return record({ channel: "sms", tag, ok: false, to: recipients, message, error: err.message });
  }
}

/**
 * The reverse-dial helpline: we call the user, so a person with no airtime
 * still reaches counsel. AT then hits POST /api/voice for the call flow.
 */
async function callUser({ to, tag = "helpline" }) {
  const destination = normalizeMsisdn(to);
  if (!destination) {
    return record({ channel: "voice", tag, ok: false, error: "no valid destination" });
  }

  const at = client();
  const { voiceFrom } = credentials();
  if (!at || !voiceFrom) {
    return record({
      channel: "voice",
      tag,
      ok: true,
      to: destination,
      message: "Outbound call placed to the user (no airtime required)",
    });
  }

  try {
    const res = await at.VOICE.call({ callFrom: voiceFrom, callTo: [destination] });
    return record({ channel: "voice", tag, ok: true, to: destination, gateway: res });
  } catch (err) {
    return record({ channel: "voice", tag, ok: false, to: destination, error: err.message });
  }
}

function recentOutbox(limit = 12) {
  return outbox.slice(0, limit);
}

module.exports = { isLive, sendSMS, callUser, normalizeMsisdn, recentOutbox, outbox, credentials };
