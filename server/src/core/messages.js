// Every word HakiClock sends to a phone lives here.
//
// The copy is part of the product, not a detail of the SMS adapter: the same
// sentence has to work read off a cracked feature-phone screen, spoken aloud
// by a paralegal, and quoted back in a complaint to IPOA. Keeping it in core/
// means the USSD, SMS and Voice adapters cannot drift into three different
// descriptions of the same right.
//
// Kiswahili leads on the messages a detainee's family reads under stress;
// English leads on the ones a paralegal or an officer reads.

const service = require("./service");

const NAIROBI = "Africa/Nairobi";

// A single GSM-7 SMS part is 160 characters. Anything longer is billed and
// delivered as multiple parts, which on a bad network can arrive out of order.
const SMS_PART = 160;

/** "Wed 26 Aug, 14:16" — East Africa Time, because that is where the court is. */
function formatDeadline(iso) {
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: NAIROBI,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function hoursLeft(deadlineIso, now = new Date()) {
  return Math.max(0, Math.round((new Date(deadlineIso).getTime() - now.getTime()) / 3600000));
}

/** Number of 160-char parts a message will cost. Surfaced so the ladder's
 *  cost per case is visible rather than discovered on the bill. */
function smsParts(text) {
  return Math.max(1, Math.ceil(text.length / SMS_PART));
}

const NLAS = "0800 720 440";
const IPOA = "0800 720 601";
const HELPLINES = `NLAS ${NLAS} / LSK 0800 720 434`;

const messages = {
  /** T+5s to whoever dialled. This is the receipt for the whole service. */
  reporterConfirmation(clock) {
    return (
      `HakiClock: Kesi ${clock.id} imeanza. ${clock.initials}, ${clock.stationName}. ` +
      `Sheria inasema afikishwe kortini kabla ya ${formatDeadline(clock.deadline)}. ` +
      `Piga ${service.ussdCode()} kuangalia.`
    );
  },

  /** T+5s to next of kin, if one was given. */
  nextOfKinAlert(clock) {
    return (
      `HakiClock: ${clock.initials} ameshikiliwa ${clock.stationName} (OB ${clock.obNumber || "-"}). ` +
      `Muda wa kisheria unaisha ${formatDeadline(clock.deadline)}. Kumb ${clock.id}. ` +
      `Msaada bure: ${NLAS}`
    );
  },

  /** T+30s to the duty paralegal for that county. The accept code is the
   *  whole interaction — a paralegal on a feature phone replies with 4
   *  characters and the case is theirs. */
  paralegalPage(clock) {
    return (
      `HakiClock case ${clock.id}: ${clock.initials} at ${clock.stationName}, ${clock.county}. ` +
      `Art 49 deadline ${formatDeadline(clock.deadline)} (${hoursLeft(clock.deadline)}h). ` +
      `Reply ACCEPT ${clock.acceptCode} to take it.`
    );
  },

  /** T+15m, tier 2: nobody took it, widen to county legal aid. */
  escalation(clock, tier) {
    return (
      `HakiClock ESCALATION T${tier}: ${clock.id} unclaimed. ${clock.initials}, ` +
      `${clock.stationName}. Deadline ${formatDeadline(clock.deadline)}. ` +
      `Reply ACCEPT ${clock.acceptCode}.`
    );
  },

  /**
   * The message that matters most in this file.
   *
   * A service that promises a lawyer in a detention emergency and quietly
   * produces nobody is worse than no service, because the family stops looking
   * elsewhere. When the ladder runs out we say so plainly and hand over the
   * numbers that still work at 2am.
   */
  noAdvocate(clock) {
    return (
      `HakiClock: Kesi ${clock.id} - hatujapata wakili. Usisubiri sisi tu. ` +
      `Piga: ${HELPLINES}. IPOA ${IPOA}. Muda: ${formatDeadline(clock.deadline)}.`
    );
  },

  /** T+20h — the last useful moment to act before the window closes. */
  deadlineWarning(clock, now = new Date()) {
    const h = hoursLeft(clock.deadline, now);
    return (
      `HakiClock: Saa ${h} zimebaki. ${clock.initials}, ${clock.stationName}, kesi ${clock.id}. ` +
      `Jibu 1 tuarifu IPOA.`
    );
  },

  /** T+24h. Written to be quotable in a complaint. */
  breach(clock) {
    return (
      `HakiClock: Kesi ${clock.id} - muda wa Art 49(1)(f) umepita ${formatDeadline(clock.deadline)} ` +
      `bila ${clock.initials} kufikishwa kortini. Imeandikwa dhidi ya ${clock.stationName}. ` +
      `IPOA ${IPOA}.`
    );
  },

  /** Sent to a paralegal the moment they claim a case. */
  acceptConfirmation(clock) {
    return (
      `HakiClock: You have case ${clock.id}. ${clock.initials}, ${clock.stationName} ` +
      `(OB ${clock.obNumber || "-"}). Deadline ${formatDeadline(clock.deadline)}. ` +
      `Reply STATUS ${clock.id} any time.`
    );
  },

  /** Answer to an SMS or USSD case lookup. */
  caseStatus(clock, now = new Date()) {
    const state =
      clock.status === "accepted"
        ? `Wakili: ${clock.paralegal}`
        : "Bado hatujapata wakili";
    return (
      `${clock.id}: ${clock.initials}, ${clock.stationName}. ` +
      `Muda unaisha ${formatDeadline(clock.deadline)} (saa ${hoursLeft(clock.deadline, now)}). ${state}.`
    );
  },

  /**
   * The anonymous report receipt. The hash prefix is what makes the receipt
   * worth keeping: it lets a whistleblower prove later that this report
   * existed before whatever happened to them next.
   */
  reportReceipt(report) {
    return (
      `HakiClock: Ripoti ${report.id} imepokelewa. Hatuna namba yako. ` +
      `Uthibitisho: ${report.hash.slice(0, 12)}. Hifadhi ujumbe huu.`
    );
  },

  petitionSigned(petition, ref) {
    return (
      `HakiClock: Sahihi yako imepokelewa (${ref}). "${petition.title.slice(0, 60)}". ` +
      `Jumla: ${petition.signatures}. Asante.`
    );
  },

  callbackQueued() {
    return `HakiClock: Tunakupigia sasa hivi. Usilipe chochote - simu ni yetu.`;
  },

  /**
   * The "haki zako" screen, texted so it survives the session.
   *
   * A USSD screen is gone the moment the user presses OK — which is exactly
   * when they walk up to the counter and need to quote the article. Sent
   * verbatim, prefix included, because each topic in core/rights.js is already
   * written to one screen and the prefix keeps it inside one 160-char SMS part.
   */
  rightsCopy(topic) {
    return `HakiClock: ${topic.text}`;
  },

  /**
   * Sent when someone looks their case up from the USSD menu. Deliberately the
   * same sentence caseStatus() puts on the screen and answers a STATUS text
   * with: three renderings of one fact would drift, and this one has to be
   * quotable at a counter.
   */
  caseStatusRecap(clock, now = new Date()) {
    return `${messages.caseStatus(clock, now)} Piga ${service.ussdCode()}.`;
  },
};

module.exports = { ...messages, formatDeadline, hoursLeft, smsParts, HELPLINES, NLAS, IPOA, SMS_PART };
