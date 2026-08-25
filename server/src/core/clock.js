// The spine of HakiClock: Article 49(1)(f) of the Constitution of Kenya 2010.
//
//   An arrested person has the right "to be brought before a court as soon as
//   reasonably possible, but not later than — (i) twenty-four hours after being
//   arrested; or (ii) if the twenty-four hours ends outside ordinary court
//   hours, or on a day that is not an ordinary court day, the end of the next
//   court day."
//
// So the deadline is NOT simply arrest + 24h. A Friday 8pm arrest and a Tuesday
// 8pm arrest produce very different deadlines, and getting that wrong is the
// difference between a real alert and a false alarm.
//
// NOTE FOR REVIEW BY AN ADVOCATE: limb (ii) is ambiguous when the 24 hours
// expires on a court day but *before* the court opens (e.g. 6am Tuesday). Read
// literally it pushes to "the next court day" (Wednesday); read purposively the
// next sitting is later that same morning (Tuesday). We take the purposive
// reading — it is the one that favours the detainee — and flag it here so it
// can be corrected rather than silently assumed.

const COURT_OPEN_HOUR = 8;
const COURT_CLOSE_HOUR = 17;
const DAY_MS = 24 * 60 * 60 * 1000;

// Kenyan public holidays are gazetted annually; this is a placeholder set that
// should be loaded from config in production.
const DEFAULT_HOLIDAYS = new Set([
  "2026-01-01", // New Year's Day
  "2026-05-01", // Labour Day
  "2026-06-01", // Madaraka Day
  "2026-10-10", // Utamaduni Day
  "2026-10-20", // Mashujaa Day
  "2026-12-12", // Jamhuri Day
  "2026-12-25", // Christmas Day
  "2026-12-26", // Boxing Day
]);

function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isCourtDay(d, holidays = DEFAULT_HOLIDAYS) {
  const weekday = d.getDay();
  if (weekday === 0 || weekday === 6) return false;
  return !holidays.has(toISODate(d));
}

function endOfCourtDay(d) {
  const out = new Date(d);
  out.setHours(COURT_CLOSE_HOUR, 0, 0, 0);
  return out;
}

function nextCourtDay(from, holidays = DEFAULT_HOLIDAYS) {
  const d = new Date(from);
  d.setDate(d.getDate() + 1);
  // Guard the walk so a malformed holiday set can never spin forever.
  for (let i = 0; i < 30 && !isCourtDay(d, holidays); i += 1) {
    d.setDate(d.getDate() + 1);
  }
  return d;
}

/**
 * Compute the constitutional arraignment deadline for an arrest.
 * @param {Date|string|number} arrestedAt
 * @param {Set<string>} [holidays] ISO yyyy-mm-dd strings
 * @returns {{deadline: Date, rule: string, plain: string}}
 */
function computeDeadline(arrestedAt, holidays = DEFAULT_HOLIDAYS) {
  const arrested = new Date(arrestedAt);
  if (Number.isNaN(arrested.getTime())) {
    throw new Error("computeDeadline: invalid arrest time");
  }

  const raw = new Date(arrested.getTime() + DAY_MS);
  const hour = raw.getHours();
  const onCourtDay = isCourtDay(raw, holidays);
  const withinCourtHours = hour >= COURT_OPEN_HOUR && hour < COURT_CLOSE_HOUR;

  if (onCourtDay && withinCourtHours) {
    return {
      deadline: raw,
      rule: "24h",
      plain: "24 hours after arrest — the court is sitting when the clock expires.",
    };
  }

  // The 24h mark lands before the court opens on a day it does sit: the next
  // sitting is that same morning, so the deadline is the close of that day.
  if (onCourtDay && hour < COURT_OPEN_HOUR) {
    return {
      deadline: endOfCourtDay(raw),
      rule: "same-court-day",
      plain: "The 24 hours expired before court opened — deadline is the close of that court day.",
    };
  }

  const next = nextCourtDay(raw, holidays);
  return {
    deadline: endOfCourtDay(next),
    rule: "next-court-day",
    plain: "The 24 hours expired outside court hours — deadline is the close of the next court day.",
  };
}

/**
 * Urgency band for a running clock. Drives the status colour AND the icon +
 * label on the wall — the colour never carries the meaning on its own.
 */
function urgency(deadline, now = new Date()) {
  const msLeft = new Date(deadline).getTime() - now.getTime();
  const hoursLeft = msLeft / (60 * 60 * 1000);
  if (msLeft <= 0) return { band: "breached", label: "Deadline breached", icon: "!" };
  if (hoursLeft <= 1) return { band: "critical", label: "Under 1 hour", icon: "!" };
  if (hoursLeft <= 4) return { band: "serious", label: "Under 4 hours", icon: "▲" };
  if (hoursLeft <= 12) return { band: "warning", label: "Under 12 hours", icon: "•" };
  return { band: "ok", label: "On track", icon: "✓" };
}

module.exports = {
  computeDeadline,
  urgency,
  isCourtDay,
  nextCourtDay,
  toISODate,
  COURT_OPEN_HOUR,
  COURT_CLOSE_HOUR,
  DEFAULT_HOLIDAYS,
};
