// Africa's Talking USSD adapter.
//
// The gateway POSTs sessionId, serviceCode, phoneNumber and text, where `text`
// is every input the user has given this session joined by "*". We reply with
// plain text beginning CON (keep the session open) or END (close it).
//
// Two constraints shape everything below.
//
// 1. A USSD screen truncates at ~182 bytes. Not "should be short" — the rest
//    is silently cut off, mid-word, on the user's screen. So every screen this
//    file can emit is length-checked by the test suite, not by eye.
//
// 2. The gateway drops the session if we are slow. So the handler never awaits
//    the SMS gateway: services/cases.js hands back the ref code synchronously
//    and delivery continues in the background. The person is standing outside
//    a police station; a timeout costs them the whole flow.
//
// This adapter contains no rules. It turns keypresses into calls on
// services/cases.js and stringifies the result — the same functions the web
// and SMS channels call.

const express = require("express");

const cases = require("../services/cases");
const store = require("../store/memory");
const at = require("../at/client");
const optout = require("../store/optout");
const messages = require("../core/messages");
const rights = require("../core/rights");
const service = require("../core/service");
const { REPORT_CATEGORIES } = require("../core/categories");

const router = express.Router();

const SCREEN_LIMIT = 182;

function con(text) {
  return `CON ${text}`;
}

function end(text) {
  return `END ${text}`;
}

/**
 * End the session AND leave the user something they still have afterwards.
 *
 * A USSD screen is gone the second the handset closes the session: the ref
 * code, the deadline and the article number are all on a screen the user
 * cannot scroll back to, and they are standing at a counter where they need to
 * quote exactly those. So every branch that completes an action also texts a
 * short summary of it.
 *
 * Three rules hold this together:
 *
 * 1. Never awaited. The gateway kills the session if we are slow, so the
 *    screen is returned synchronously and the send continues in the
 *    background — the same reason services/cases.js hands back a ref code
 *    without waiting on the gateway.
 * 2. Never sent twice. Branches 1, 3, 4 and 6 already produce an SMS deeper
 *    down (the escalation ladder's confirm rung, the report receipt, the
 *    callback confirmation, the signature receipt), so this is only wired to
 *    the two that used to end with a screen and nothing else.
 * 3. STOP is honoured. Dialling a menu must not re-subscribe a number that
 *    asked us to stop texting — see store/optout.js.
 */
function endWithRecap(screen, { to, message, tag }) {
  if (to && message && !optout.has(to)) {
    at.sendSMS({ to, message, tag }).catch((err) =>
      // sendSMS already swallows gateway errors; this catches the unexpected
      // ones so a background rejection cannot take the process down.
      console.error(`[ussd] recap ${tag} failed:`, err.message)
    );
  }
  return end(screen);
}

function numbered(items, render) {
  return items.map((item, i) => `${i + 1} ${render(item)}`).join("\n");
}

function mainMenu() {
  return con(
    "HakiClock - haki kwa simu yoyote\n" +
      "1 Nimekamatwa / Arrest\n" +
      "2 Kesi yangu\n" +
      "3 Ripoti kwa siri\n" +
      "4 Ongea na paralegal\n" +
      "5 Haki zako\n" +
      "6 Saini ombi"
  );
}

function stationMenu() {
  return con(`Kituo cha polisi:\n${numbered(store.STATIONS, (s) => s.name)}\n8 Nyingine`);
}

/**
 * Three fixed choices rather than a typed time. Asking someone to key in
 * HH:MM adds a screen and a failure mode, and the constitutional clock is
 * measured in hours — "jana usiku" is precise enough to be actionable and
 * honest about what the caller actually knows.
 */
const ARREST_CHOICES = {
  1: { label: "Sasa hivi", resolve: (now) => new Date(now) },
  2: {
    label: "Leo asubuhi",
    resolve: (now) => {
      const d = new Date(now);
      d.setHours(8, 0, 0, 0);
      // Before 08:00 "this morning" has not happened yet; the caller means now.
      return d.getTime() > now ? new Date(now) : d;
    },
  },
  3: {
    label: "Jana usiku",
    resolve: (now) => {
      const d = new Date(now);
      d.setDate(d.getDate() - 1);
      d.setHours(20, 0, 0, 0);
      return d;
    },
  },
};

function arrestTimeMenu() {
  return con(
    `Alikamatwa lini?\n${Object.entries(ARREST_CHOICES)
      .map(([n, c]) => `${n} ${c.label}`)
      .join("\n")}`
  );
}

/** Branch 1 — start the clock. The reason the rest of this exists. */
function handleArrest(input, phoneNumber) {
  const [choice] = input;
  if (input.length === 0) return stationMenu();

  const custom = choice === "8";
  if (custom && input.length === 1) return con("Andika jina la kituo:");

  const station = custom ? null : store.STATIONS[Number(choice) - 1];
  if (!custom && !station) {
    return end(`Chaguo si sahihi. Piga ${service.ussdCode()} tena.`);
  }
  const stationName = custom ? input[1] : station.name;
  const offset = custom ? 1 : 0;

  if (input.length === 1 + offset) return con("Namba ya OB (bonyeza 0 kama hujui):");
  if (input.length === 2 + offset) return arrestTimeMenu();

  const arrestChoice = ARREST_CHOICES[input[2 + offset]];
  if (!arrestChoice) return end(`Chaguo si sahihi. Piga ${service.ussdCode()} tena.`);

  if (input.length === 3 + offset) return con("Andika jina la aliyekamatwa:");
  if (input.length === 4 + offset) return con("Namba ya jamaa wa karibu (0 kuruka):");

  const obRaw = input[1 + offset];
  const nokRaw = input[4 + offset];
  const clock = cases.startCase({
    name: input[3 + offset],
    stationId: station ? station.id : `st-other-${slug(stationName)}`,
    stationName,
    county: station ? station.county : "Nyingine",
    obNumber: obRaw === "0" ? null : obRaw,
    arrestedAt: arrestChoice.resolve(Date.now()),
    reporter: phoneNumber,
    nextOfKin: nokRaw === "0" ? null : nokRaw,
    source: "ussd",
  });

  return end(
    `Kumb: ${clock.id}\nMuda wa kisheria: ${messages.formatDeadline(clock.deadline)}\n` +
      `Tutakutumia SMS na kutafuta wakili. Hifadhi namba hii.`
  );
}

function slug(name) {
  return String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24) || "unknown";
}

/** Branch 2 — check a case by its ref code. */
function handleMyCase(input, phoneNumber) {
  if (input.length === 0) return con("Weka namba ya kesi (mf. HK-4821):");
  const clock = cases.lookupCase(input[0]);
  // A miss gets no SMS. There is nothing to summarise, and a mistyped ref is
  // the one input a person is likely to repeat several times in a row.
  if (!clock) return end("Hatujapata kesi hiyo. Angalia namba kwenye SMS yako.");
  return endWithRecap(messages.caseStatus(clock), {
    to: phoneNumber,
    message: messages.caseStatusRecap(clock),
    tag: `ussd-status:${clock.id}`,
  });
}

/** Branch 3 — anonymous report. No phone number is stored, at any step. */
function handleReport(input, phoneNumber) {
  if (input.length === 0) {
    return con(`Ripoti (hatuhifadhi namba yako):\n${numbered(REPORT_CATEGORIES, (c) => c.label)}`);
  }
  const category = REPORT_CATEGORIES[Number(input[0]) - 1];
  if (!category) return end(`Chaguo si sahihi. Piga ${service.ussdCode()} tena.`);

  if (input.length === 1) return con(`Kituo:\n${numbered(store.STATIONS, (s) => s.name)}`);
  const station = store.STATIONS[Number(input[1]) - 1];
  if (!station) return end(`Chaguo si sahihi. Piga ${service.ussdCode()} tena.`);

  const { report } = cases.fileReport({
    category: category.wall,
    stationId: station.id,
    msisdn: phoneNumber,
    source: "ussd",
  });

  return end(
    `Kumb: ${report.id}\nUthibitisho: ${report.hash.slice(0, 12)}\n` +
      `Hatuna namba yako. Tumekutumia SMS - ihifadhi.`
  );
}

/** Branch 4 — the reverse-dial helpline. We call them; they pay nothing. */
function handleCallback(phoneNumber) {
  cases.requestCallback({ msisdn: phoneNumber, reason: "ussd-menu" });
  return end("Tunakupigia sasa hivi. Usilipe chochote - simu ni yetu.");
}

/** Branch 5 — know your rights. */
function handleRights(input, phoneNumber) {
  if (input.length === 0) {
    return con(`Haki zako:\n${numbered(rights.TOPICS, (t) => t.label)}`);
  }
  const topic = rights.byIndex(input[0]);
  if (!topic) return end(`Chaguo si sahihi. Piga ${service.ussdCode()} tena.`);
  return endWithRecap(topic.text, {
    to: phoneNumber,
    message: messages.rightsCopy(topic),
    tag: `ussd-rights:${topic.key}`,
  });
}

/** Branch 6 — sign a petition. */
function handlePetition(input, phoneNumber) {
  const petitions = store.state.petitions;
  if (input.length === 0) {
    return con(`Saini ombi:\n${numbered(petitions, (p) => p.title.slice(0, 38))}`);
  }
  const petition = petitions[Number(input[0]) - 1];
  if (!petition) return end(`Chaguo si sahihi. Piga ${service.ussdCode()} tena.`);

  const result = cases.signPetition({ petitionId: petition.id, msisdn: phoneNumber });
  if (!result.ok && result.reason === "already-signed") {
    return end("Umeshasaini ombi hili. Sahihi moja kwa kila namba.");
  }
  return end(`Asante. Sahihi yako imepokelewa (${result.ref}). Jumla: ${result.petition.signatures}.`);
}

/**
 * The whole menu as a pure function of (phoneNumber, text). Exported
 * separately from the route so the test suite can walk every branch without
 * an HTTP server, and so the same state machine could be driven from a
 * simulator during a demo.
 */
function handle({ phoneNumber, text }) {
  const input = String(text || "")
    .split("*")
    .filter((p) => p !== "");

  if (input.length === 0) return mainMenu();

  const rest = input.slice(1);
  switch (input[0]) {
    case "1":
      return handleArrest(rest, phoneNumber);
    case "2":
      return handleMyCase(rest, phoneNumber);
    case "3":
      return handleReport(rest, phoneNumber);
    case "4":
      return handleCallback(phoneNumber);
    case "5":
      return handleRights(rest, phoneNumber);
    case "6":
      return handlePetition(rest, phoneNumber);
    default:
      return end(`Chaguo si sahihi. Piga ${service.ussdCode()} tena.`);
  }
}

router.post("/ussd", (req, res) => {
  const { phoneNumber, text, sessionId, serviceCode } = req.body || {};
  // Never a refusal — see core/service.matchesServiceCode. A session arriving
  // on an unexpected code still gets the full menu; we only want it in the log,
  // because the usual cause is AT_USSD_CODE not matching what the dashboard has
  // mapped to this callback.
  if (!service.matchesServiceCode(serviceCode)) {
    console.warn(
      `[ussd] session ${sessionId} arrived on ${serviceCode}, expected ${service.ussdCode()}`
    );
  }
  let response;
  try {
    response = handle({ phoneNumber, text });
  } catch (err) {
    // A crash here shows the user a gateway error with no explanation, so we
    // always return a usable screen and keep the stack for ourselves.
    console.error(`[ussd] session ${sessionId} failed:`, err);
    response = end("Samahani, kuna hitilafu. Jaribu tena au piga 0800 720 440.");
  }
  res.set("Content-Type", "text/plain").send(response);
});

// Exported as a named object, not by assigning onto `router`. An express
// Router is itself a function carrying a `.handle` method that express calls
// to dispatch every request — hanging our own `handle` off it overwrites that
// and the router silently stops routing.
module.exports = { router, handle, SCREEN_LIMIT, ARREST_CHOICES };
