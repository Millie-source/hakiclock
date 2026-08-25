// "Know your rights" — the one part of HakiClock that IS a brochure.
//
// It earns its place only because it is the menu item people press before they
// need the clock. Each entry is written to fit a single USSD screen (USSD
// truncates hard at ~182 bytes including the "END " prefix), in Kiswahili
// first, and every one names the article so it can be quoted at a counter.
//
// Scope is deliberately narrow: arrest, search, bail, children and treatment
// in custody. Deadlines for other proceedings — appeal windows, notice
// periods, small-claims filing — are NOT here and must not be added without an
// advocate's verification, for the same reason they are absent from clock.js.

const TOPICS = [
  {
    key: "arrest",
    label: "Nimekamatwa",
    text:
      "Art 49: Una haki ya kujua sababu ya kukamatwa, kukaa kimya, na kupata wakili. " +
      "Lazima ufikishwe kortini ndani ya saa 24. Bonyeza 1 kuanzisha saa.",
  },
  {
    key: "bail",
    label: "Dhamana / Bail",
    text:
      "Art 49(1)(h): Una haki ya kuachiliwa kwa dhamana kwa masharti nafuu, " +
      "isipokuwa kuna sababu ya kutosha ya kukataa. Dhamana si adhabu.",
  },
  {
    key: "search",
    label: "Upekuzi nyumbani",
    text:
      "Art 31: Nyumba yako inalindwa. Polisi wanahitaji hati ya upekuzi (warrant) " +
      "isipokuwa hali ya dharura. Omba kuona hati na uandike namba ya afisa.",
  },
  {
    key: "child",
    label: "Mtoto amekamatwa",
    text:
      "Art 53: Mtoto hashikiliwi na watu wazima. Kizuizi ni suluhisho la mwisho, " +
      "kwa muda mfupi zaidi. Mzazi na afisa wa watoto lazima wajulishwe.",
  },
  {
    key: "custody",
    label: "Kutendwa vibaya",
    text:
      "Art 25 & 29: Haki ya kutoteswa HAIWEZI kuondolewa kamwe. Kupigwa au " +
      "kunyimwa matibabu ni kinyume cha sheria. Ripoti IPOA 0800 720 601.",
  },
];

function list() {
  return TOPICS.map((t, i) => ({ ...t, index: i + 1 }));
}

function byIndex(n) {
  return TOPICS[Number(n) - 1] || null;
}

module.exports = { TOPICS, list, byIndex };
