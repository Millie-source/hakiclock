// Africa's Talking SMS adapter — inbound commands and delivery reports.
//
// SMS is the channel that has to work when nothing else does: no data, no
// smartphone, no session. So the command grammar is one word plus an
// argument, case-insensitive, and every unrecognised message gets the help
// text rather than silence. A person texting the wrong word into this service
// is usually a person in trouble.
//
// AT delivers inbound messages as a POST from the gateway; there is no
// synchronous reply body, so a "reply" is an outbound send. We always answer
// 200 quickly — a non-200 makes the gateway retry and the user gets the same
// message twice.

const express = require("express");

const cases = require("../services/cases");
const store = require("../store/memory");
const at = require("../at/client");
const paralegals = require("../store/paralegals");
const optout = require("../store/optout");
const messages = require("../core/messages");
const service = require("../core/service");
const { REPORT_CATEGORIES } = require("../core/categories");
const { broadcast } = require("../realtime/ws");

const router = express.Router();

const HELP =
  `HakiClock: STATUS <kumb> kuangalia kesi. ACCEPT <namba> kuchukua kesi. ` +
  `PIGA tukupigie. Piga ${service.ussdCode()}. Msaada: ${messages.NLAS}`;

/**
 * Who is texting us. A paralegal claiming a case should appear on the wall by
 * name, not as a phone number — and an accept code arriving from a number
 * that is not on the rota is worth seeing as exactly that.
 */
function paralegalName(from) {
  const normalized = at.normalizeMsisdn(from);
  const match = paralegals.roster().find((p) => at.normalizeMsisdn(p.phone) === normalized);
  return match ? match.name : `Unlisted ${String(normalized).slice(-4)}`;
}

// Numbers that have asked us to stop. The set lives in store/optout.js rather
// than here because opt-out belongs to the number, not to the channel that
// recorded it — USSD sends its own end-of-session recap and has to honour the
// same list. Re-exported below so nothing that imported it from this module
// breaks.
const optedOut = optout.set;

function parse(text) {
  const clean = String(text || "").trim();
  const [word, ...rest] = clean.split(/\s+/);
  return { command: (word || "").toUpperCase(), arg: rest.join(" ") };
}

async function reply(to, message, tag) {
  if (optout.has(to)) return null;
  return at.sendSMS({ to, message, tag });
}

/**
 * "Reply 1 and we alert IPOA" — the T+20h warning's call to action. The case
 * is resolved from the sender's own number, because a person with four hours
 * left should not have to find a ref code first.
 */
async function alertIpoa(from) {
  const [clock] = store.findClocksByPhone(at.normalizeMsisdn(from));
  if (!clock) {
    return reply(from, `HakiClock: Hatujapata kesi inayohusiana na namba hii. ${HELP}`, "ipoa-miss");
  }

  clock.ipoaAlerted = true;
  const ipoaNumber = process.env.IPOA_ALERT_NUMBER;
  if (ipoaNumber) {
    await at.sendSMS({
      to: ipoaNumber,
      message: messages.breach(clock),
      tag: `ipoa:${clock.id}`,
    });
  }
  store.pushEvent("escalation", `IPOA alerted by the family — ${clock.id}, ${clock.stationName}`);
  broadcast("wall", store.wallSnapshot());
  return reply(
    from,
    `HakiClock: Tumearifu IPOA kuhusu kesi ${clock.id}. IPOA ${messages.IPOA}.`,
    `ipoa-ack:${clock.id}`
  );
}

async function handleCommand({ from, text }) {
  const { command, arg } = parse(text);

  switch (command) {
    case "STOP":
    case "ACHA":
      optout.add(from);
      // Sent before the opt-out is enforced, so the confirmation gets through.
      return at.sendSMS({
        to: from,
        message: `HakiClock: Umeondolewa. Hutapokea SMS tena. Piga ${service.ussdCode()} kurudi.`,
        tag: "optout",
      });

    case "ACCEPT": {
      const result = await cases.acceptCase(arg, from, paralegalName(from));
      if (result.ok) return null; // acceptCase already sent the confirmation.
      if (result.reason === "already-taken") {
        return reply(from, `HakiClock: Kesi ${result.clock.id} imeshachukuliwa na mwingine.`, "taken");
      }
      return reply(from, `HakiClock: Namba ya kukubali si sahihi. ${HELP}`, "accept-miss");
    }

    case "STATUS":
    case "KESI":
    case "HAKI": {
      if (!arg) return reply(from, HELP, "help");
      const clock = cases.lookupCase(arg);
      if (!clock) return reply(from, "HakiClock: Hatujapata kesi hiyo. Angalia kumbukumbu.", "miss");
      return reply(from, messages.caseStatus(clock), `status:${clock.id}`);
    }

    case "PIGA":
    case "CALL":
      cases.requestCallback({ msisdn: from, reason: "sms" });
      return null; // requestCallback sends its own confirmation.

    case "RIPOTI": {
      const [catIndex, stationIndex] = arg.split(/\s+/);
      const category = REPORT_CATEGORIES[Number(catIndex) - 1];
      const station = store.STATIONS[Number(stationIndex) - 1];
      if (!category || !station) {
        return reply(
          from,
          `HakiClock: Tuma RIPOTI <aina> <kituo>. Aina: ${REPORT_CATEGORIES.map(
            (c, i) => `${i + 1}=${c.label}`
          )
            .join(" ")
            .slice(0, 90)}`,
          "report-help"
        );
      }
      // fileReport hashes the number and sends the receipt itself.
      cases.fileReport({
        category: category.wall,
        stationId: station.id,
        msisdn: from,
        source: "sms",
      });
      return null;
    }

    case "SAINI": {
      const petition = store.state.petitions[Number(arg) - 1];
      if (!petition) {
        return reply(
          from,
          `HakiClock: Tuma SAINI <namba>. ${store.state.petitions
            .map((p, i) => `${i + 1}=${p.title.slice(0, 28)}`)
            .join(" ")
            .slice(0, 110)}`,
          "petition-help"
        );
      }
      const result = cases.signPetition({ petitionId: petition.id, msisdn: from });
      if (!result.ok) {
        return reply(from, "HakiClock: Umeshasaini ombi hili.", "petition-dup");
      }
      return null; // signPetition sends the confirmation.
    }

    case "1":
      return alertIpoa(from);

    default:
      // Deliberately not silence. Someone texting "msaada" or a misspelling
      // into this number is usually someone who needs it to answer.
      return reply(from, HELP, "help");
  }
}

router.post("/sms/incoming", (req, res) => {
  const { from, text, id } = req.body || {};
  // Answer the gateway first, then do the work: a slow reply is retried, and
  // a retried inbound message becomes a duplicate outbound one.
  res.status(200).json({ ok: true });
  handleCommand({ from, text }).catch((err) =>
    console.error(`[sms] inbound ${id} from ${from} failed:`, err.message)
  );
});

/**
 * Delivery reports. Worth wiring up rather than ignoring: "the paralegal never
 * replied" and "the paralegal's phone was off and the page never landed" are
 * different failures, and only one of them is fixed by escalating faster.
 */
router.post("/sms/delivery", (req, res) => {
  const { id, status, phoneNumber, failureReason } = req.body || {};
  const failed = status && !["Success", "Sent", "Submitted"].includes(status);
  if (failed) {
    console.warn(`[sms] delivery failed to ${phoneNumber}: ${status} ${failureReason || ""}`);
    store.pushEvent("sms", `SMS undelivered to a recipient (${status}) — escalation may be blind`);
    broadcast("wall", store.wallSnapshot());
  }
  broadcast("at_delivery", { id, status, phoneNumber, at: new Date().toISOString() });
  res.status(200).json({ ok: true });
});

module.exports = { router, handleCommand, optedOut, HELP };
