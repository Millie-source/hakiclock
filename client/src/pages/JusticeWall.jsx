import { useWall, useNow } from "../hooks/useWall.js";
import StatTile from "../components/StatTile.jsx";
import ClockCard from "../components/ClockCard.jsx";
import StationBoard from "../components/StationBoard.jsx";
import EventFeed from "../components/EventFeed.jsx";
import PetitionList from "../components/PetitionList.jsx";
import ReportList from "../components/ReportList.jsx";
import { formatCount } from "../lib/api.js";

export default function JusticeWall({ theme, onToggleTheme }) {
  const { wall, error, live } = useWall();
  const now = useNow();

  if (error && !wall) {
    return (
      <div className="state state--error">
        <h1>Wall feed unavailable</h1>
        <p>{error}</p>
        <p className="state__hint">Is the HakiClock server running on port 4000?</p>
      </div>
    );
  }

  if (!wall) {
    return (
      <div className="state">
        <p>Loading the wall…</p>
      </div>
    );
  }

  const { kpis, clocks, stations, events, petitions, reports, chainTip } = wall;
  // Served by the API so the wall and the gateway can never disagree about
  // what the public should dial. The fallbacks are the live SafeB code and
  // voice number, so a wall that loses the field still sends people somewhere
  // that answers.
  const ussdCode = wall.ussdCode || "*789*900500#";
  const helpline = wall.helpline || "+254711082059";
  const helplineDisplay = wall.helplineDisplay || helpline;

  return (
    <div className="wall">
      <header className="masthead">
        <div className="masthead__brand">
          <div className="wordmark">
            Haki<span>Clock</span>
          </div>
          <p className="tagline">Rights are deadlines. We run the clock.</p>
        </div>
        <div className="masthead__right">
          <ContactPills ussdCode={ussdCode} helpline={helpline} helplineDisplay={helplineDisplay} />
          <span className={`live${live ? " live--on" : ""}`}>
            <span className="live__dot" aria-hidden="true" />
            {live ? "Live" : "Reconnecting"}
          </span>
          <button className="ghost-btn" onClick={onToggleTheme}>
            {theme === "dark" ? "Light" : "Dark"}
          </button>
        </div>
      </header>

      <section className="kpis">
        <StatTile
          hero
          label="Constitutional clocks running now"
          value={kpis.activeClocks}
          note={`${kpis.atRisk} inside the last four hours`}
        />
        <StatTile label="Deadlines missed this month" value={kpis.breachesThisMonth} note="Article 49(1)(f) breaches" />
        <StatTile label="Anonymous reports" value={kpis.reports} note="Hash-chained, no numbers stored" />
        <StatTile
          label="Verified petition signatures"
          value={kpis.verified}
          note={`${formatCount(kpis.signatures - kpis.verified)} rejected as unverifiable`}
        />
      </section>

      <div className="grid">
        <section className="panel panel--clocks">
          <header className="panel__head">
            <div>
              <h2 className="panel__title">Live countdowns</h2>
              <p className="panel__sub">
                Every clock started from a feature phone. Deadlines are court-day aware.
              </p>
            </div>
            <Legend />
          </header>
          <div className="clocks">
            {clocks.map((c) => (
              <ClockCard key={c.id} clock={c} now={now} />
            ))}
          </div>
        </section>

        <EventFeed events={events} now={now} />
      </div>

      <div className="grid grid--thirds">
        <StationBoard stations={stations} />
        <PetitionList petitions={petitions} />
        <ReportList reports={reports} chainTip={chainTip} now={now} />
      </div>

      <footer className="wallfoot">
        <p className="wallfoot__dial">
          Dial <strong>{ussdCode}</strong> from any phone, or call{" "}
          <a href={`tel:${helpline}`}>{helplineDisplay}</a>. No airtime? Choose option 4 and we call you back.
        </p>
        <p>Names are reduced to initials on the public wall. Demo data — no real detainee information is shown.</p>
      </footer>
    </div>
  );
}

/**
 * What to dial, and what to call. Both are `tel:` links because the wall is
 * read on a handset as often as it is projected — the USSD hash is
 * percent-encoded, since a bare "#" in an href is a fragment and the dialler
 * would receive a code that does not dial.
 */
function ContactPills({ ussdCode, helpline, helplineDisplay }) {
  return (
    <div className="contact">
      <a className="dial" href={`tel:${encodeURIComponent(ussdCode)}`}>
        Dial <strong>{ussdCode}</strong>
      </a>
      <a className="dial dial--call" href={`tel:${helpline}`}>
        <span aria-hidden="true">☎</span> Call <strong>{helplineDisplay}</strong>
      </a>
    </div>
  );
}

/** Status is never colour-alone: each key carries its icon and its words. */
function Legend() {
  const keys = [
    { band: "ok", icon: "✓", label: "On track" },
    { band: "warning", icon: "•", label: "Under 12h" },
    { band: "serious", icon: "▲", label: "Under 4h" },
    { band: "critical", icon: "!", label: "Under 1h" },
    { band: "breached", icon: "!", label: "Breached" },
  ];
  return (
    <ul className="legend">
      {keys.map((k) => (
        <li key={k.band} className={`legend__item legend__item--${k.band}`}>
          <span className="legend__swatch" aria-hidden="true" />
          <span aria-hidden="true" className="legend__icon">{k.icon}</span>
          {k.label}
        </li>
      ))}
    </ul>
  );
}
