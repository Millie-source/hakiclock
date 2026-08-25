// One implementation of every action HakiClock can perform, shared by all
// channels. USSD, SMS, Voice and the web all call these functions and render
// the same result object — so a rule fixed here is fixed everywhere, and
// "what happens on the web instead?" is answered by construction rather than
// by a second implementation that drifts.
//
// Nothing in this file knows what a CON/END string is or what an HTTP status
// code is. That is the adapters' job.

const crypto = require("crypto");

const store = require("../store/memory");
const ladder = require("../escalation/ladder");
const at = require("../at/client");
const messages = require("../core/messages");
const { blindPhone, refCode } = require("../core/refcode");
const { broadcast } = require("../realtime/ws");

/**
 * The key that makes anonymous reports anonymous. If it is not configured we
 * generate one per process and never persist it — so reports remain
 * unlinkable, and a deployment that forgot to set it degrades into "we cannot
 * match your follow-up" rather than into "we can identify you".
 */
const HMAC_SECRET = process.env.REPORT_HMAC_SECRET || crypto.randomBytes(32).toString("hex");
if (!process.env.REPORT_HMAC_SECRET) {
  console.warn("[hakiclock] REPORT_HMAC_SECRET unset — anonymous report keys are per-process.");
}

// Blinded signature keys, held beside the petitions rather than on them: the
// petition objects are serialised straight onto the public wall, and a list of
// who signed which petition is exactly the thing we promised not to build.
// One verified number, one signature — without a register of signatories.
const signatureKeys = new Map();

function refresh() {
  broadcast("wall", store.wallSnapshot());
}

/**
 * Start the constitutional clock. The one function this whole product exists
 * to expose.
 */
function startCase({
  name,
  stationId,
  stationName,
  county,
  obNumber,
  arrestedAt,
  reporter,
  nextOfKin,
  source = "ussd",
}) {
  const clock = store.addClock({
    name: name || "Unknown Detainee",
    stationId,
    stationName,
    county,
    obNumber,
    arrestedAt: arrestedAt || new Date(),
    reporter: at.normalizeMsisdn(reporter),
    nextOfKin: at.normalizeMsisdn(nextOfKin),
    source,
  });

  store.pushEvent("clock", `New clock started at ${clock.stationName} — 24h countdown running`);
  ladder.start(clock);
  broadcast("clock_started", store.publicClock(clock));
  refresh();
  return clock;
}

/** Look up a case by the ref code on the caller's SMS receipt. */
function lookupCase(ref) {
  return store.findClockByRef(ref);
}

/**
 * A paralegal claims a case. Silences the paging rungs but deliberately not
 * the deadline ones — an assigned lawyer is not an arraigned detainee.
 */
async function acceptCase(code, paralegalPhone, paralegalName) {
  const result = store.acceptClock(code, paralegalName || paralegalPhone);
  if (!result) return { ok: false, reason: "unknown-code" };
  if (result.alreadyTaken) {
    return { ok: false, reason: "already-taken", clock: result.clock };
  }

  const { clock } = result;
  await at.sendSMS({
    to: paralegalPhone,
    message: messages.acceptConfirmation(clock),
    tag: `accepted:${clock.id}`,
  });
  if (clock.reporter) {
    await at.sendSMS({
      to: clock.reporter,
      message: messages.caseStatus(clock),
      tag: `accepted-reporter:${clock.id}`,
    });
  }

  store.pushEvent("accepted", `${clock.paralegal} accepted a case at ${clock.stationName}`);
  broadcast("case_accepted", store.publicClock(clock));
  refresh();
  return { ok: true, clock };
}

/**
 * File an anonymous report.
 *
 * The MSISDN reaches this function, is hashed, and is never written anywhere:
 * the receipt SMS goes out inside this call using the in-memory value, and
 * only the HMAC survives. There is no reverse lookup because there is nothing
 * to reverse.
 */
function fileReport({ category, stationId, msisdn, source = "ussd" }) {
  const report = store.addReport({ category, stationId, daysAgo: 0 });
  report.reporterKey = blindPhone(msisdn, HMAC_SECRET);
  report.source = source;

  // The receipt is sent in the background and the caller gets the ref code
  // immediately. A USSD session that blocks on the SMS gateway dies at the
  // network's timeout and takes the whole report with it — the reporter is
  // standing outside a police station, and there is no "try again later".
  const delivery = at.sendSMS({
    to: msisdn,
    message: messages.reportReceipt(report),
    tag: `receipt:${report.id}`,
  });

  store.pushEvent("report", `Anonymous report filed — ${report.stationName}`);
  refresh();
  return { report, delivery };
}

/**
 * The reverse-dial helpline. Everyone else builds "call this number"; our
 * users have no airtime, which is the problem itself. We call them.
 */
function requestCallback({ msisdn, ref = null, reason = "paralegal" }) {
  const delivery = Promise.all([
    at.callUser({ to: msisdn, tag: `helpline:${reason}` }),
    at.sendSMS({ to: msisdn, message: messages.callbackQueued(), tag: "callback-sms" }),
  ]).then(([call]) => call);

  store.pushEvent("voice", `Callback placed to a caller — ${reason}${ref ? ` (${ref})` : ""}`);
  refresh();
  return { queued: true, delivery };
}

/**
 * Sign a petition. One verified number, one signature — the duplicate check
 * is a hash so we are not building a list of who signed what.
 */
function signPetition({ petitionId, msisdn }) {
  const petition = store.state.petitions.find((p) => p.id === petitionId);
  if (!petition) return { ok: false, reason: "unknown-petition" };

  const key = blindPhone(msisdn, HMAC_SECRET);
  const signed = signatureKeys.get(petitionId) || new Set();
  if (signed.has(key)) {
    return { ok: false, reason: "already-signed", petition };
  }
  signed.add(key);
  signatureKeys.set(petitionId, signed);
  petition.signatures += 1;
  // Slice 6 replaces this with an Insights lookup; until then a signature
  // from a real, reachable number is counted as verified and everything else
  // is not, so the wall never claims a verification it did not perform.
  const ref = refCode("SG");
  const delivery = at
    .sendSMS({
      to: msisdn,
      message: messages.petitionSigned(petition, ref),
      tag: `petition:${petition.id}`,
    })
    .then((delivered) => {
      if (delivered.ok) petition.verified += 1;
      refresh();
      return delivered.ok;
    });

  store.pushEvent("petition", `1 new signature — ${petition.title.slice(0, 42)}…`);
  refresh();
  return { ok: true, petition, ref, delivery };
}

module.exports = {
  startCase,
  lookupCase,
  acceptCase,
  fileReport,
  requestCallback,
  signPetition,
};
