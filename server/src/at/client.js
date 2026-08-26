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

// One SDK instance per account, because the two channels can be on different
// ones. Keyed by username *and* key: the SDK picks the sandbox or the live
// endpoint from the username at construction time, so an instance built for
// one account can never be reused for the other.
const clients = new Map();

/**
 * True when SMS is pinned to its own account, whether or not a key is present
 * yet. Setting AT_SMS_USERNAME alone is enough — see credentials() for why
 * that matters more than it looks.
 */
function smsAccountPinned() {
  return Boolean(process.env.AT_SMS_USERNAME || process.env.AT_SMS_API_KEY);
}

/**
 * Credentials for one channel.
 *
 * SMS and Voice do not have to live on the same Africa's Talking account, and
 * while testing they should not: SMS on the sandbox app, where a wrong message
 * reaches the simulator instead of a detainee's family and costs nothing,
 * while Voice stays on the live app because a sandbox account cannot dial a
 * real handset.
 *
 * AT_SMS_* overrides AT_* for SMS alone. With none of it set every channel
 * shares one account, which is what a real deployment wants.
 *
 * The important case is AT_SMS_USERNAME set with no AT_SMS_API_KEY: SMS is
 * then pinned to an account we hold no key for, so it simulates. It must NOT
 * quietly fall back to the live account — "we pointed SMS at sandbox" and "we
 * sent live SMS to real families" are not results anyone should be able to
 * confuse, and the fallback would pick the second one.
 */
function credentials(channel = "default") {
  if (channel === "sms" && smsAccountPinned()) {
    return {
      username: process.env.AT_SMS_USERNAME || "sandbox",
      apiKey: process.env.AT_SMS_API_KEY || "",
      // Not inherited from AT_SHORTCODE. A live alphanumeric sender ID is not
      // registered on the sandbox account, and sandbox rejects a `from` it
      // does not own — so this defaults to empty and the field is omitted.
      from: process.env.AT_SMS_SHORTCODE || "",
      voiceFrom: "",
    };
  }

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

/**
 * True once real credentials are present for a channel — the switch this file
 * turns on. With no argument: is *any* channel live, which is what the mock
 * feed and the boot banner mean by the question.
 */
function isLive(channel) {
  if (channel) return Boolean(credentials(channel).apiKey);
  return Boolean(credentials("default").apiKey || credentials("sms").apiKey);
}

function client(channel) {
  const { username, apiKey } = credentials(channel);
  if (!apiKey) return null;
  // Cache per account, and rebuild if the key changed under us (test suites
  // swap it per case).
  const cacheKey = `${username}|${apiKey}`;
  if (!clients.has(cacheKey)) {
    clients.set(cacheKey, require("africastalking")({ username, apiKey }));
  }
  return clients.get(cacheKey);
}

// Everything the gateway was asked to do, newest first. Kept in memory so the
// Justice Wall can show the escalation ladder actually firing during a demo,
// and so tests can assert on what would have been sent.
const outbox = [];
const MAX_OUTBOX = 60;

function record(entry) {
  // Per channel, not global: with SMS on sandbox and Voice live, one line of
  // the outbox is a real phone call and the next reached nobody. The outbox is
  // read during a demo to tell exactly those two apart.
  const item = {
    at: new Date().toISOString(),
    simulated: !isLive(entry.channel),
    account: credentials(entry.channel).username,
    ...entry,
  };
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

  const at = client("sms");
  if (!at) {
    return record({ channel: "sms", tag, ok: true, to: recipients, message });
  }

  const { from } = credentials("sms");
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

  const at = client("voice");
  const { voiceFrom } = credentials("voice");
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
