// The categories an anonymous report can be filed under.
//
// Fixed and short on purpose. Free-text on a feature-phone keypad costs the
// reporter real time standing somewhere they may not want to be standing, and
// a closed list is what makes "held past 24 hours at Kayole" countable across
// reports instead of forty spellings of the same abuse.

const REPORT_CATEGORIES = [
  { key: "over24", label: "Kushikiliwa zaidi ya saa 24", wall: "Held past 24 hours" },
  { key: "bribe", label: "Kuombwa hongo", wall: "Bribe demanded for release" },
  { key: "nolawyer", label: "Kunyimwa wakili", wall: "Denied access to a lawyer" },
  { key: "assault", label: "Kupigwa/kuteswa", wall: "Assault in custody" },
  { key: "nomedical", label: "Kunyimwa matibabu", wall: "Denied medical attention" },
];

function byIndex(n) {
  return REPORT_CATEGORIES[Number(n) - 1] || null;
}

module.exports = { REPORT_CATEGORIES, byIndex };
