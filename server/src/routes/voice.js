// Africa's Talking Voice adapter — the reverse-dial helpline.
//
// Everyone else in this category builds "call this number for legal help".
// Our users have no airtime; that is not an edge case, it is the problem
// itself. So the direction is inverted: pressing 4 on USSD makes *us* place
// the call (see at/client.callUser), and when the user picks up the gateway
// hits this endpoint for the call flow. The person with nothing in their
// pocket gets an advocate on the line.
//
// AT expects XML back. Anything we interpolate into it is escaped, because a
// station name typed on a keypad ends up inside a <Say> tag.

const express = require("express");

const store = require("../store/memory");
const paralegals = require("../store/paralegals");
const messages = require("../core/messages");
const service = require("../core/service");
const { broadcast } = require("../realtime/ws");

const router = express.Router();

function escapeXml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function xml(...nodes) {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${nodes.join("")}</Response>`;
}

function say(text) {
  return `<Say voice="woman" playBeep="false">${escapeXml(text)}</Say>`;
}

function dial(phoneNumbers) {
  // ringbackTone is omitted deliberately: silence while an advocate's phone
  // rings makes callers think the line dropped, but AT's default tone is
  // clearer than any file we would have to host.
  return `<Dial phoneNumbers="${escapeXml(phoneNumbers)}" record="false" sequential="true"/>`;
}

function getDigits(prompt, { numDigits = 1, timeout = 8 } = {}) {
  return (
    `<GetDigits timeout="${timeout}" finishOnKey="#" numDigits="${numDigits}" ` +
    `callbackUrl="${escapeXml(callbackUrl())}">${say(prompt)}</GetDigits>`
  );
}

function callbackUrl() {
  const base = process.env.PUBLIC_BASE_URL || "";
  return `${base}/api/voice`;
}

/**
 * Who we bridge to. DUTY_ADVOCATE takes precedence; otherwise the first real
 * number on the rota. If neither exists we must not pretend to connect
 * someone — we read out the helplines instead and say plainly that no advocate
 * is on the line.
 */
function advocateNumber() {
  if (process.env.DUTY_ADVOCATE) return process.env.DUTY_ADVOCATE;
  const real = paralegals.roster().find((p) => !p.demo);
  return real ? real.phone : null;
}

const GREETING =
  "Karibu HakiClock. Simu hii ni bure. Bonyeza moja kuongea na msaidizi wa " +
  "kisheria. Bonyeza mbili kusikia haki zako ukikamatwa.";

const NO_ADVOCATE =
  "Samahani, hakuna msaidizi wa kisheria kwa sasa. Piga simu bila malipo " +
  `namba sifuri nane sifuri sifuri, saba mbili sifuri, nne nne sifuri. Ni ${messages.NLAS}.`;

// The dial code is spelt out digit by digit rather than interpolated as
// "*789*900500#": this is read aloud to someone who cannot see a screen, and a
// text-to-speech voice given the punctuation says nothing they could dial.
const RIGHTS_READOUT = () =>
  "Ukikamatwa una haki ya kujua sababu, kukaa kimya, na kupata wakili. " +
  "Lazima ufikishwe kortini ndani ya saa ishirini na nne. Piga " +
  `${service.spokenUssdCode()} kuanzisha saa.`;

function bridgeOrApologise() {
  const advocate = advocateNumber();
  if (!advocate) return xml(say(NO_ADVOCATE));
  return xml(say("Tunakuunganisha na msaidizi wa kisheria. Subiri kidogo."), dial(advocate));
}

/**
 * The call flow. Pure function of the gateway's parameters so the branches can
 * be tested without a phone line.
 */
function handle(params) {
  const { isActive, direction, dtmfDigits, callerNumber, durationInSeconds, currentState } = params;

  // isActive "0" is the hangup notification, not a call in progress. AT wants
  // a 200 with no XML; replying with a flow here would be talking to nobody.
  if (String(isActive) === "0") {
    store.pushEvent(
      "voice",
      `Helpline call ended (${durationInSeconds || 0}s)${currentState ? ` — ${currentState}` : ""}`
    );
    broadcast("wall", store.wallSnapshot());
    return null;
  }

  // Outbound = we called them, from the USSD menu or an SMS "PIGA". They asked
  // for an advocate already, so there is no menu to sit through.
  if (String(direction).toLowerCase() === "outbound") {
    store.pushEvent("voice", `Reverse-dial connected — bridging ${callerNumber || "caller"} to counsel`);
    broadcast("wall", store.wallSnapshot());
    return bridgeOrApologise();
  }

  if (dtmfDigits) {
    switch (String(dtmfDigits).trim()) {
      case "1":
        return bridgeOrApologise();
      case "2":
        return xml(say(RIGHTS_READOUT()));
      default:
        return xml(getDigits(GREETING));
    }
  }

  store.pushEvent("voice", `Inbound helpline call from ${callerNumber || "a caller"}`);
  broadcast("wall", store.wallSnapshot());
  return xml(getDigits(GREETING));
}

router.post("/voice", (req, res) => {
  let response;
  try {
    response = handle(req.body || {});
  } catch (err) {
    console.error("[voice] call flow failed:", err);
    response = xml(say(NO_ADVOCATE));
  }
  if (response === null) return res.status(200).send("");
  res.set("Content-Type", "application/xml").send(response);
});

/**
 * AT posts call-queue and event notifications here. Logged rather than
 * ignored: a helpline that silently fails to connect is the failure mode this
 * whole product is built to avoid.
 */
router.post("/voice/event", (req, res) => {
  const { callSessionState, callerNumber, isActive } = req.body || {};
  console.log(`[voice] event ${callSessionState || "?"} ${callerNumber || ""} active=${isActive}`);
  res.status(200).json({ ok: true });
});

module.exports = { router, handle, advocateNumber };
