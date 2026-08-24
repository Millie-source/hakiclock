// Drives the demo wall so it is visibly alive on a projector. Everything here
// writes through the same store functions the real USSD/SMS handlers will use,
// so swapping the mock out is deleting this file — not rewriting the wall.

const store = require("../store/memory");
const { broadcast } = require("../realtime/ws");

const NAMES = ["Alice Wambui", "Kevin Odhiambo", "Halima Yusuf", "Dennis Maina", "Rose Achieng"];
const CATEGORIES = [
  "Held past 24 hours",
  "Bribe demanded for release",
  "Denied access to a lawyer",
  "Denied medical attention",
];
const PARALEGALS = ["W. Njoroge", "A. Ochieng", "M. Salim", "J. Kariuki"];

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function emitSnapshot() {
  broadcast("wall", store.wallSnapshot());
}

function tick() {
  const roll = Math.random();

  // Weighted away from new clocks: outside court hours every fresh arrest
  // resolves to the same "close of the next court day" deadline, so spawning
  // them quickly fills the grid with identical countdowns.
  if (roll < 0.18) {
    const st = pick(store.STATIONS);
    const clock = store.addClock({
      name: pick(NAMES),
      stationId: st.id,
      hoursSinceArrest: Math.random() * 6,
    });
    store.pushEvent("clock", `New clock started at ${st.name} — 24h countdown running`);
    broadcast("clock_started", clock);
  } else if (roll < 0.62) {
    const waiting = store.state.clocks.filter((c) => c.status === "awaiting");
    if (waiting.length) {
      const clock = pick(waiting);
      clock.status = "accepted";
      clock.paralegal = pick(PARALEGALS);
      store.pushEvent("accepted", `${clock.paralegal} accepted a case at ${clock.stationName}`);
      broadcast("case_accepted", clock);
    }
  } else if (roll < 0.85) {
    const st = pick(store.STATIONS);
    store.addReport({ category: pick(CATEGORIES), stationId: st.id, daysAgo: 0 });
    store.pushEvent("report", `Anonymous report filed — ${st.name}`);
  } else {
    const petition = pick(store.state.petitions);
    const added = 1 + Math.floor(Math.random() * 12);
    petition.signatures += added;
    // Insights-style verification rejects a slice as unverifiable/duplicate.
    petition.verified += Math.max(0, added - (Math.random() < 0.3 ? 1 : 0));
    store.pushEvent("petition", `${added} new signatures — ${petition.title.slice(0, 42)}…`);
  }

  emitSnapshot();
}

// Keep the wall from growing without bound during a long demo.
const MAX_SPAWNED_CLOCKS = 5;

function prune() {
  const pinned = store.state.clocks.filter((c) => c.pinned);
  const spawned = store.state.clocks.filter((c) => !c.pinned);
  // Only engine-spawned clocks age out. The seeded fixtures are the ones
  // carrying the breached/critical/serious bands, so pruning by raw recency
  // would quietly drain the wall of every urgent state during a long demo.
  store.state.clocks = [...pinned, ...spawned.slice(-MAX_SPAWNED_CLOCKS)];
}

function start(intervalMs = 6000) {
  return setInterval(() => {
    tick();
    prune();
  }, intervalMs);
}

module.exports = { start, tick };
