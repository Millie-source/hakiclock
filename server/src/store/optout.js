// Numbers that have texted STOP.
//
// Lives here rather than inside routes/sms.js because opt-out is a property of
// the number, not of the channel that happened to record it. The USSD adapter
// now sends its own end-of-session recap, and a person who asked us to stop
// texting must not be re-subscribed by dialling a menu.
//
// In memory alongside the rest of the demo state. A real deployment persists
// this before anything else in the store — an opt-out that is forgotten on
// restart is the one piece of state whose loss is a regulatory problem rather
// than a demo inconvenience.

const at = require("../at/client");

const optedOut = new Set();

function add(msisdn) {
  const normalized = at.normalizeMsisdn(msisdn);
  if (normalized) optedOut.add(normalized);
  return normalized;
}

function has(msisdn) {
  return optedOut.has(at.normalizeMsisdn(msisdn));
}

function clear() {
  optedOut.clear();
}

module.exports = { add, has, clear, set: optedOut };
