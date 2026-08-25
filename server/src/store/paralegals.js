// Who gets paged, and in what order.
//
// The roster is read from the environment rather than hard-coded because the
// duty rota changes weekly and the people on it are real: a wrong number here
// is a case that nobody is paged for. Format, one entry per comma:
//
//   PARALEGALS="W. Njoroge:Nairobi:+254700000001,A. Ochieng:Kisumu:+254700000002"
//
// With PARALEGALS unset the demo roster below is used and its numbers are
// obviously fake, so a misconfigured deployment pages nobody rather than
// paging a stranger at 2am.

const DEMO_ROSTER = [
  { name: "W. Njoroge", county: "Nairobi", phone: "+254700000001", demo: true },
  { name: "J. Kariuki", county: "Nairobi", phone: "+254700000002", demo: true },
  { name: "A. Ochieng", county: "Kisumu", phone: "+254700000003", demo: true },
  { name: "M. Salim", county: "Mombasa", phone: "+254700000004", demo: true },
  { name: "P. Chebet", county: "Nakuru", phone: "+254700000005", demo: true },
  { name: "D. Kiplagat", county: "Uasin Gishu", phone: "+254700000006", demo: true },
];

function parseRoster(raw) {
  return String(raw)
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [name, county, phone] = entry.split(":").map((p) => (p || "").trim());
      return { name, county, phone, demo: false };
    })
    .filter((p) => p.name && p.phone);
}

function roster() {
  const raw = process.env.PARALEGALS;
  if (!raw) return DEMO_ROSTER;
  const parsed = parseRoster(raw);
  return parsed.length ? parsed : DEMO_ROSTER;
}

/**
 * Duty paralegals for a county, closest first. Falls back to the full roster
 * rather than returning nobody: a case in a county with no volunteer must
 * still page someone, since the alternative is silence while a clock runs.
 */
function forCounty(county) {
  const all = roster();
  const local = all.filter((p) => p.county === county);
  return local.length ? local : all;
}

/** Tier 2 and 3 of the ladder — county legal aid, then the national desk. */
function escalationContacts() {
  return [
    { tier: 2, name: "County legal aid desk", phone: process.env.LEGAL_AID_TIER2 || "" },
    { tier: 3, name: "NLAS national desk", phone: process.env.LEGAL_AID_TIER3 || "" },
  ].filter((c) => c.phone);
}

/** True when nobody has supplied real numbers — surfaced in the health check. */
function isDemoRoster() {
  return !process.env.PARALEGALS;
}

module.exports = { roster, forCounty, escalationContacts, isDemoRoster, DEMO_ROSTER };
