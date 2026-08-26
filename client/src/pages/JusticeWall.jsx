import { useState } from "react";
import { Link } from "react-router-dom";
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
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState("overview");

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
          <Link to="/" className="wordmark-link" style={{textDecoration: 'none', color: 'inherit'}}>
            <div className="wordmark">
              Haki<span>Clock</span>
            </div>
          </Link>
          <p className="tagline">Rights are deadlines. We run the clock.</p>
        </div>
        <div className="masthead__search">
          <input
            type="text"
            className="search-input"
            placeholder="Track Case (e.g. HK-4821)"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (activeTab !== "overview") setActiveTab("overview");
            }}
          />
        </div>
        <div className="masthead__right">
<<<<<<< HEAD
          <ContactPills ussdCode={ussdCode} helpline={helpline} helplineDisplay={helplineDisplay} />
=======
          <Link to="/" className="ghost-btn" style={{textDecoration: 'none'}}>Home</Link>
          <span className="dial">
            Dial <strong>*384*4254#</strong>
          </span>
>>>>>>> origin/main
          <span className={`live${live ? " live--on" : ""}`}>
            <span className="live__dot" aria-hidden="true" />
            {live ? "Live" : "Reconnecting"}
          </span>
          <button className="ghost-btn" onClick={onToggleTheme}>
            {theme === "dark" ? "Light" : "Dark"}
          </button>
        </div>
      </header>

      <nav className="tabs-nav">
        {["overview", "stations", "community"].map((tab) => (
          <button
            key={tab}
            className={`tab-btn ${activeTab === tab ? "tab-btn--active" : ""}`}
            onClick={() => setActiveTab(tab)}
          >
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </nav>

      <div className="layout-main">
        <div className="layout-content">
          
          {activeTab === "overview" && (
            <div className="tab-pane">
              <section className="kpi-group">
                <div className="kpi-hero">
                  <StatTile
                    hero
                    label="Constitutional clocks running now"
                    value={kpis.activeClocks}
                    note={`${kpis.atRisk} inside the last four hours`}
                  />
                </div>
                <div className="kpi-secondary">
                  <StatTile label="Missed Deadlines" value={kpis.breachesThisMonth} note="Article 49(1)(f) breaches this month" />
                  <StatTile label="Anonymous Reports" value={kpis.reports} note="Secure, hash-chained receipts" />
                  <StatTile
                    label="Verified Signatures"
                    value={kpis.verified}
                    note={`${formatCount(kpis.signatures - kpis.verified)} rejected as unverifiable`}
                  />
                </div>
              </section>

              <section className="zone">
                <header className="zone__header">
                  <div>
                    <h2 className="zone__title">Active Cases</h2>
                    <p className="zone__desc">Live constitutional countdowns for active arrests.</p>
                  </div>
                  <Legend />
                </header>
                <div className="clocks mt-4">
                  {clocks
                    .filter((c) => c.id.toLowerCase().includes(searchQuery.toLowerCase()))
                    .map((c) => (
                    <ClockCard key={c.id} clock={c} now={now} />
                  ))}
                  {clocks.filter((c) => c.id.toLowerCase().includes(searchQuery.toLowerCase())).length === 0 && (
                     <p className="empty-state">No cases found matching your search.</p>
                  )}
                </div>
              </section>
            </div>
          )}

          {activeTab === "stations" && (
            <div className="tab-pane">
              <section className="zone">
                <h2 className="zone__title">Station Accountability Board</h2>
                <p className="zone__desc">Leaderboard of police stations missing the 24-hour court deadline.</p>
                <div className="panel mt-4">
                  <StationBoard stations={stations} />
                </div>
              </section>
            </div>
          )}

          {activeTab === "community" && (
            <div className="tab-pane">
              <section className="zone">
                <h2 className="zone__title">Community Action</h2>
                <p className="zone__desc">Secure, anonymous reporting and cryptographically verified public petitions powered by citizens via USSD.</p>
                
                <div className="grid-half mt-4">
                  <div className="panel panel--tight">
                    <header className="panel__head">
                      <div>
                        <h3 className="panel__title">Verified Petitions</h3>
                        <p className="panel__sub">Only numbers verified by the Insights API count.</p>
                      </div>
                    </header>
                    <PetitionList petitions={petitions} />
                  </div>

                  <div className="panel panel--tight">
                    <header className="panel__head">
                      <div>
                        <h3 className="panel__title">Anonymous Reports</h3>
                        <p className="panel__sub">No phone numbers stored, tamper-evident.</p>
                      </div>
                    </header>
                    <ReportList reports={reports} chainTip={chainTip} now={now} />
                  </div>
                </div>
              </section>
            </div>
          )}

        </div>

        {/* Sidebar: Live Feed */}
        <aside className="layout-sidebar">
          <div className="sticky-panel">
            <EventFeed events={events} now={now} />
          </div>
        </aside>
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
