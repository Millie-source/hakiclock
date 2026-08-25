// The escalation ladder: what happens to a case after the clock starts.
//
// This is the part that makes HakiClock a service rather than a countdown.
// Each step is a timer registered when the case is created, and every step is
// cancellable — a paralegal accepting at T+40s must silence the T+15m
// escalation, but must NOT silence the deadline warning, because "a lawyer is
// assigned" and "the detainee has been brought before a court" are different
// facts and only the second one stops the constitutional clock.
//
// Timings come from the environment so the ladder can be compressed for a
// stage demo and stretched to the real 15-minute rungs in production without
// touching this file.

const store = require("../store/memory");
const paralegals = require("../store/paralegals");
const at = require("../at/client");
const messages = require("../core/messages");
const { broadcast } = require("../realtime/ws");

const MINUTE = 60 * 1000;

function ms(name, fallback) {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw >= 0 ? raw : fallback;
}

function timings() {
  return {
    confirm: ms("ESCALATION_CONFIRM_MS", 5000),
    page: ms("ESCALATION_PAGE_MS", 30000),
    tier2: ms("ESCALATION_TIER2_MS", 15 * MINUTE),
    tier3: ms("ESCALATION_TIER3_MS", 30 * MINUTE),
    // How long before the deadline the "hours left" warning goes out. The
    // README's T+20h is this expressed from the other end; anchoring to the
    // deadline is correct because the deadline is not always arrest + 24h.
    warnBefore: ms("ESCALATION_WARN_BEFORE_MS", 4 * 60 * MINUTE),
  };
}

/** clockId -> Timeout[] */
const running = new Map();

function schedule(clockId, delayMs, fn) {
  // setTimeout silently fires immediately past 2^31-1 ms; clamp so a deadline
  // weeks out doesn't turn into an instant false breach.
  const delay = Math.min(Math.max(0, delayMs), 2 ** 31 - 1);
  const timer = setTimeout(() => {
    Promise.resolve(fn()).catch((err) => {
      console.error(`[ladder] step failed for ${clockId}:`, err.message);
    });
  }, delay);
  if (typeof timer.unref === "function") timer.unref();
  const timers = running.get(clockId) || [];
  timers.push(timer);
  running.set(clockId, timers);
  return timer;
}

function note(clock, kind, text) {
  store.pushEvent(kind, text);
  broadcast("wall", store.wallSnapshot());
  return text;
}

/** Paging steps stop once someone owns the case; the clock steps do not. */
function claimed(clock) {
  return clock.status === "accepted";
}

async function stepConfirm(clock) {
  await at.sendSMS({
    to: clock.reporter,
    message: messages.reporterConfirmation(clock),
    tag: `confirm:${clock.id}`,
  });
  if (clock.nextOfKin) {
    await at.sendSMS({
      to: clock.nextOfKin,
      message: messages.nextOfKinAlert(clock),
      tag: `nok:${clock.id}`,
    });
  }
  note(clock, "sms", `Deadline SMS sent for ${clock.id} — ${clock.stationName}`);
}

async function stepPage(clock) {
  if (claimed(clock)) return;
  const duty = paralegals.forCounty(clock.county);
  clock.escalationTier = 1;
  await at.sendSMS({
    to: duty.map((p) => p.phone),
    message: messages.paralegalPage(clock),
    tag: `page:${clock.id}`,
  });
  note(
    clock,
    "escalation",
    `${duty.length} duty paralegal(s) paged for ${clock.id} — ${clock.county}`
  );
}

async function stepEscalate(clock, tier) {
  if (claimed(clock)) return;
  const contacts = paralegals.escalationContacts().filter((c) => c.tier === tier);
  clock.escalationTier = tier;

  if (contacts.length) {
    await at.sendSMS({
      to: contacts.map((c) => c.phone),
      message: messages.escalation(clock, tier),
      tag: `tier${tier}:${clock.id}`,
    });
  }

  note(clock, "escalation", `${clock.id} unclaimed — escalated to tier ${tier}`);

  // Tier 3 is the end of our ladder. If it also produces nobody we say so
  // rather than letting the family assume a lawyer is coming.
  if (tier === 3) await stepNoAdvocate(clock);
}

/**
 * The failure path, built before the happy path is polished — see the README.
 * A family that believes counsel is on the way stops phoning anyone else.
 */
async function stepNoAdvocate(clock) {
  if (claimed(clock)) return;
  clock.status = "unclaimed";
  await at.sendSMS({
    to: clock.reporter,
    message: messages.noAdvocate(clock),
    tag: `no-advocate:${clock.id}`,
  });
  note(clock, "escalation", `${clock.id} — no advocate accepted, helplines sent to reporter`);
}

async function stepWarn(clock) {
  if (clock.breachLogged) return;
  await at.sendSMS({
    to: [clock.reporter, clock.nextOfKin].filter(Boolean),
    message: messages.deadlineWarning(clock),
    tag: `warn:${clock.id}`,
  });
  note(clock, "sms", `Deadline warning sent for ${clock.id} — ${messages.hoursLeft(clock.deadline)}h left`);
}

async function stepBreach(clock) {
  const fresh = store.recordBreach(clock);
  if (!fresh) return;
  await at.sendSMS({
    to: [clock.reporter, clock.nextOfKin].filter(Boolean),
    message: messages.breach(clock),
    tag: `breach:${clock.id}`,
  });
  note(
    clock,
    "breach",
    `Art 49 deadline BREACHED — ${clock.id} at ${clock.stationName}, logged publicly`
  );
  broadcast("breach", store.publicClock(clock));
}

/** Register every rung for a newly opened case. */
function start(clock, now = Date.now()) {
  cancel(clock.id);
  const t = timings();
  const untilDeadline = new Date(clock.deadline).getTime() - now;

  schedule(clock.id, t.confirm, () => stepConfirm(clock));
  schedule(clock.id, t.page, () => stepPage(clock));
  schedule(clock.id, t.tier2, () => stepEscalate(clock, 2));
  schedule(clock.id, t.tier3, () => stepEscalate(clock, 3));
  schedule(clock.id, untilDeadline - t.warnBefore, () => stepWarn(clock));
  schedule(clock.id, untilDeadline, () => stepBreach(clock));

  return running.get(clock.id).length;
}

function cancel(clockId) {
  const timers = running.get(clockId);
  if (!timers) return 0;
  timers.forEach(clearTimeout);
  running.delete(clockId);
  return timers.length;
}

function stopAll() {
  for (const id of [...running.keys()]) cancel(id);
}

function pending() {
  return running.size;
}

module.exports = {
  start,
  cancel,
  stopAll,
  pending,
  timings,
  // Exported for tests and for the mock engine, which drives the same rungs
  // without waiting fifteen real minutes.
  steps: { stepConfirm, stepPage, stepEscalate, stepNoAdvocate, stepWarn, stepBreach },
};
