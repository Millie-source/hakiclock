// In-memory store for the Justice Wall slice. Deliberately swappable: every
// read the wall does goes through this module, so moving to SQLite later means
// reimplementing these functions, not touching the routes or the UI.

const { computeDeadline, urgency } = require("../core/clock");
const { refCode, chainHash } = require("../core/refcode");
const service = require("../core/service");

const HOUR = 60 * 60 * 1000;

const STATIONS = [
  { id: "st-kayole", name: "Kayole", county: "Nairobi" },
  { id: "st-kamukunji", name: "Kamukunji", county: "Nairobi" },
  { id: "st-central", name: "Nairobi Central", county: "Nairobi" },
  { id: "st-kisumu", name: "Kisumu Central", county: "Kisumu" },
  { id: "st-mombasa", name: "Mombasa Central", county: "Mombasa" },
  { id: "st-nakuru", name: "Nakuru Central", county: "Nakuru" },
  { id: "st-eldoret", name: "Eldoret", county: "Uasin Gishu" },
];

const state = {
  clocks: [],
  reports: [],
  petitions: [],
  events: [],
  breachesByStation: new Map(),
  chainTip: null,
};

function station(id) {
  return STATIONS.find((s) => s.id === id);
}

// Detainee names are demo fixtures. Real deployments show initials only on the
// public wall — the full name lives in the paralegal console behind auth.
function initials(name) {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .join(".")
    .toUpperCase();
}

/**
 * Find a real arrest time in the recent past whose *computed* deadline lands
 * closest to `targetHours` from now.
 *
 * Needed because the court-day rule means you cannot pick an arrest offset and
 * predict the urgency: an arrest 23h ago expiring at 10pm rolls to the close of
 * the next court day, which is ~19h out, not 1h. Seeding by arrest offset made
 * every demo clock read "on track" outside working hours. This searches
 * backwards so the wall shows a full spread of bands whatever time it is run,
 * while every deadline on screen is still the genuine Article 49 calculation.
 */
function arrestTimeForDeadlineIn(targetHours) {
  const targetMs = Date.now() + targetHours * HOUR;
  let best = null;
  for (let mins = 0; mins <= 96 * 60; mins += 15) {
    const candidate = new Date(Date.now() - mins * 60000);
    const { deadline } = computeDeadline(candidate);
    const diff = Math.abs(deadline.getTime() - targetMs);
    if (!best || diff < best.diff) best = { candidate, diff };
  }
  return best;
}

const REACHABLE_TOLERANCE_MS = 45 * 60 * 1000;

function addClock({
  name,
  stationId,
  stationName,
  county,
  hoursSinceArrest,
  deadlineInHours,
  arrestedAt: arrestedAtInput,
  obNumber = null,
  reporter = null,
  nextOfKin = null,
  source = "seed",
  status = "awaiting",
  paralegal = null,
  pinned = false,
}) {
  let arrestedAt;
  let synthetic = false;

  if (arrestedAtInput !== undefined) {
    // Real intake: the arrest time is a fact reported over USSD, never derived.
    arrestedAt = new Date(arrestedAtInput);
  } else if (deadlineInHours !== undefined) {
    const best = arrestTimeForDeadlineIn(deadlineInHours);
    // Outside court hours the reachable deadlines collapse onto 17:00
    // boundaries, so a short target like "40 minutes left" genuinely cannot
    // exist. Rather than silently show a deadline hours away from what the
    // fixture asked for, fall back to a synthetic one and label it.
    if (best.diff <= REACHABLE_TOLERANCE_MS) {
      arrestedAt = best.candidate;
    } else {
      synthetic = true;
      arrestedAt = new Date(Date.now() + deadlineInHours * HOUR - 24 * HOUR);
    }
  } else {
    arrestedAt = new Date(Date.now() - hoursSinceArrest * HOUR);
  }

  const computed = computeDeadline(arrestedAt);
  const deadline = synthetic ? new Date(Date.now() + deadlineInHours * HOUR) : computed.deadline;
  const rule = synthetic ? "demo-fixture" : computed.rule;
  const plain = synthetic
    ? "Demo fixture — deadline set directly so the wall shows every urgency band."
    : computed.plain;
  const clock = {
    id: refCode(),
    initials: initials(name),
    stationId,
    stationName: stationName || station(stationId).name,
    county: county || (station(stationId) || {}).county || "Unknown",
    arrestedAt: arrestedAt.toISOString(),
    deadline: deadline.toISOString(),
    rule,
    rulePlain: plain,
    synthetic,
    // Pinned clocks survive pruning. Without this the seeded fixtures — the
    // only ones spanning breached/critical/serious — get sliced off the front
    // as the engine spawns new ones, and after ~20 minutes the wall shows
    // nothing but "on track".
    pinned,
    status,
    paralegal,
    obNumber,
    // Phone numbers for the escalation ladder. They are never included in
    // wallSnapshot() — the public wall gets initials and a station, nothing
    // that could identify a detainee's family.
    reporter,
    nextOfKin,
    source,
    // Short code a paralegal SMSes back to claim the case. Ambiguous
    // characters are already excluded by refCode's alphabet.
    acceptCode: refCode("AC").split("-")[1],
    escalationTier: 0,
    breachLogged: false,
  };
  state.clocks.push(clock);
  return clock;
}

/** Look a case up the way a caller does: by the ref code on their SMS receipt. */
function findClockByRef(ref) {
  const wanted = String(ref || "").trim().toUpperCase();
  if (!wanted) return null;
  const normalized = wanted.startsWith("HK-") ? wanted : `HK-${wanted}`;
  return state.clocks.find((c) => c.id.toUpperCase() === normalized) || null;
}

/** Claim a case with the accept code SMSed to the duty paralegal. */
function acceptClock(code, paralegal) {
  const wanted = String(code || "").trim().toUpperCase();
  const clock = state.clocks.find((c) => c.acceptCode === wanted);
  if (!clock) return null;
  if (clock.status === "accepted") return { clock, alreadyTaken: true };
  clock.status = "accepted";
  clock.paralegal = paralegal;
  return { clock, alreadyTaken: false };
}

/** Every case a given phone number is attached to, most recent first. */
function findClocksByPhone(msisdn) {
  if (!msisdn) return [];
  return state.clocks
    .filter((c) => c.reporter === msisdn || c.nextOfKin === msisdn)
    .sort((a, b) => new Date(b.arrestedAt) - new Date(a.arrestedAt));
}

/**
 * A breach is the whole point of the wall, so it is recorded once and only
 * once per case — the ladder can fire repeatedly without inflating a station's
 * count.
 */
function recordBreach(clock) {
  if (clock.breachLogged) return false;
  clock.breachLogged = true;
  clock.status = "breached";
  const current = state.breachesByStation.get(clock.stationId) || 0;
  state.breachesByStation.set(clock.stationId, current + 1);
  return true;
}

function addReport({ category, stationId, daysAgo }) {
  const filedAt = new Date(Date.now() - daysAgo * 24 * HOUR);
  const payload = { category, stationId, filedAt: filedAt.toISOString() };
  const hash = chainHash(state.chainTip, payload);
  state.chainTip = hash;
  const report = {
    id: refCode("RP"),
    category,
    stationName: station(stationId).name,
    county: station(stationId).county,
    filedAt: filedAt.toISOString(),
    hash,
    // No phone number is stored at all — see core/refcode.js blindPhone().
    anonymous: true,
  };
  state.reports.push(report);
  return report;
}

function pushEvent(kind, text) {
  const event = { id: refCode("EV"), kind, text, at: new Date().toISOString() };
  state.events.unshift(event);
  state.events = state.events.slice(0, 40);
  return event;
}

function seed() {
  state.clocks = [];
  state.reports = [];
  state.events = [];
  state.breachesByStation = new Map();

  // Seeded by target deadline so every urgency band is on screen at once,
  // whatever hour the demo runs at.
  addClock({ name: "John Otieno", stationId: "st-kayole", deadlineInHours: -0.6 , pinned: true });
  addClock({ name: "Amina Hassan", stationId: "st-kamukunji", deadlineInHours: 0.7, status: "accepted", paralegal: "W. Njoroge" , pinned: true });
  addClock({ name: "Peter Mwangi", stationId: "st-central", deadlineInHours: 2.5 , pinned: true });
  addClock({ name: "Grace Wanjiru", stationId: "st-kisumu", deadlineInHours: 3.6, status: "accepted", paralegal: "A. Ochieng" , pinned: true });
  addClock({ name: "Samuel Kiptoo", stationId: "st-nakuru", deadlineInHours: 7.5 , pinned: true });
  addClock({ name: "Fatuma Ali", stationId: "st-mombasa", deadlineInHours: 11, status: "accepted", paralegal: "M. Salim" , pinned: true });
  addClock({ name: "Brian Kimani", stationId: "st-eldoret", deadlineInHours: 20 , pinned: true });

  // Historical breach counts — what the wall exists to make visible.
  const breaches = [
    ["st-kayole", 14],
    ["st-kamukunji", 11],
    ["st-central", 9],
    ["st-kisumu", 6],
    ["st-mombasa", 5],
    ["st-nakuru", 3],
    ["st-eldoret", 2],
  ];
  for (const [id, count] of breaches) state.breachesByStation.set(id, count);

  const categories = [
    "Held past 24 hours",
    "Bribe demanded for release",
    "Denied access to a lawyer",
    "Assault in custody",
    "Held past 24 hours",
    "Denied medical attention",
  ];
  categories.forEach((category, i) =>
    addReport({ category, stationId: STATIONS[i % STATIONS.length].id, daysAgo: i * 1.5 })
  );

  state.petitions = [
    {
      id: "pt-legalaid",
      title: "Fund the National Legal Aid Service in the 2026/27 budget",
      target: "National Assembly Budget Committee",
      signatures: 4218,
      goal: 10000,
      verified: 4106,
    },
    {
      id: "pt-obregister",
      title: "Publish every OB register entry within 24 hours",
      target: "Inspector General of Police",
      signatures: 2874,
      goal: 5000,
      verified: 2790,
    },
    {
      id: "pt-holdingcells",
      title: "Independent inspection of all Nairobi holding cells",
      target: "IPOA",
      signatures: 1560,
      goal: 3000,
      verified: 1512,
    },
  ];

  pushEvent("accepted", "W. Njoroge accepted a case at Kamukunji");
  pushEvent("clock", "New clock started at Kayole — 24h countdown running");
  pushEvent("report", "Anonymous report filed — Nairobi Central");
}

/**
 * The public projection of a clock. Written as an allow-list, not a delete
 * list: the wall is a public URL, and a field added to intake later must not
 * reach it just because nobody remembered to strip it here. Phone numbers,
 * OB numbers and accept codes stay server-side.
 */
function publicClock(c, now = new Date()) {
  return {
    id: c.id,
    initials: c.initials,
    stationId: c.stationId,
    stationName: c.stationName,
    county: c.county,
    arrestedAt: c.arrestedAt,
    deadline: c.deadline,
    rule: c.rule,
    rulePlain: c.rulePlain,
    synthetic: c.synthetic,
    pinned: c.pinned,
    status: c.status,
    paralegal: c.paralegal,
    source: c.source,
    escalationTier: c.escalationTier,
    urgency: urgency(c.deadline, now),
  };
}

function wallSnapshot() {
  const now = new Date();

  const clocks = state.clocks.map((c) => publicClock(c, now)).sort(
    (a, b) => new Date(a.deadline) - new Date(b.deadline)
  );

  const stations = STATIONS.map((s) => ({
    ...s,
    breaches: state.breachesByStation.get(s.id) || 0,
    active: clocks.filter((c) => c.stationId === s.id).length,
  })).sort((a, b) => b.breaches - a.breaches);

  const signatures = state.petitions.reduce((sum, p) => sum + p.signatures, 0);
  const verified = state.petitions.reduce((sum, p) => sum + p.verified, 0);

  return {
    generatedAt: now.toISOString(),
    // The wall tells the public what to dial. It reads the code from here
    // rather than carrying its own copy, so a re-provisioned short code cannot
    // leave the projector screen advertising a dead number.
    ussdCode: service.ussdCode(),
    // Same reason as the code above: a caller with no airtime is told to call
    // this number, so the wall must be showing the line the gateway actually
    // dials from rather than a number typed into the markup a deployment ago.
    helpline: service.helplineNumber(),
    helplineDisplay: service.formatHelpline(),
    kpis: {
      activeClocks: clocks.filter((c) => c.urgency.band !== "breached").length,
      atRisk: clocks.filter((c) => ["critical", "serious"].includes(c.urgency.band)).length,
      breachesThisMonth: [...state.breachesByStation.values()].reduce((a, b) => a + b, 0),
      reports: state.reports.length,
      signatures,
      verified,
    },
    clocks,
    stations,
    reports: state.reports.slice(0, 8),
    petitions: state.petitions,
    events: state.events.slice(0, 12),
    chainTip: state.chainTip,
  };
}

module.exports = {
  seed,
  wallSnapshot,
  addClock,
  addReport,
  pushEvent,
  publicClock,
  findClockByRef,
  findClocksByPhone,
  acceptClock,
  recordBreach,
  state,
  STATIONS,
};
