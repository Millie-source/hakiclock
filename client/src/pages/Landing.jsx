import { Link } from "react-router-dom";

export default function Landing({ theme, onToggleTheme }) {
  return (
    <div className="landing-page">
      <header className="masthead masthead--landing">
        <div className="masthead__brand">
          <div className="wordmark">
            Haki<span>Clock</span>
          </div>
        </div>
        <div className="masthead__right">
          <button className="ghost-btn" onClick={onToggleTheme}>
            {theme === "dark" ? "Light" : "Dark"}
          </button>
        </div>
      </header>

      <main className="landing-main">
        {/* HERO SECTION */}
        <section className="landing-section section-hero">
          <div className="landing-container">
            <h1 className="hero-title">Rights are deadlines.<br/>We run the clock.</h1>
            <p className="hero-subtitle">
              A USSD and Voice service that turns every legal right into a running countdown with an owner — and escalates to a human when the countdown expires.
            </p>
            <Link to="/dashboard" className="btn-primary">
              View Public Dashboard
            </Link>
          </div>
        </section>

        {/* THE PROBLEM SECTION */}
        <section className="landing-section section-problem section--alt">
          <div className="landing-container">
            <div className="text-block">
              <h2>The Problem We're Actually Solving</h2>
              <p>
                Rights in Kenya are rarely lost because people don't know them. They're lost because <strong>rights are deadlines, and nobody is watching the clock.</strong>
              </p>
              <p>
                Article 49(1)(f) of the Constitution gives an arrested person the right to be brought before a court within 24 hours. That window closes quietly — at night, on weekends, in stations nobody is watching. Nobody is counting, so nobody is accountable.
              </p>
              <p>
                So HakiClock's product is not information. Every other rights service is a brochure shaped like a phone menu. Ours takes <strong>custody of the clock</strong>: a countdown, a named escalation ladder, and a public paper trail.
              </p>
            </div>
          </div>
        </section>

        {/* HOW IT WORKS / TIMELINE */}
        <section className="landing-section section-timeline">
          <div className="landing-container">
            <div className="timeline-header">
              <h2>How It Works: The Escalation Ladder</h2>
              <p className="section-desc">A detainee's family member dials <strong>*384*4254#</strong> from any phone, even a KSh 300 feature phone with no airtime. They press `1` to report an arrest, and the ladder starts running.</p>
            </div>
            
            <div className="timeline">
              <div className="timeline-item">
                <div className="timeline-time">T+0s</div>
                <div className="timeline-content panel panel--tight">
                  <h4>Clock Started</h4>
                  <p>Station, OB number, and arrest time captured via USSD. Court-day-aware deadline is computed.</p>
                </div>
              </div>
              
              <div className="timeline-item">
                <div className="timeline-time">T+5s</div>
                <div className="timeline-content panel panel--tight">
                  <h4>Receipt Issued</h4>
                  <p>SMS sent to reporter and next-of-kin with the strict deadline and a tracking reference code.</p>
                </div>
              </div>

              <div className="timeline-item">
                <div className="timeline-time">T+30s</div>
                <div className="timeline-content panel panel--tight">
                  <h4>Paralegal Paged</h4>
                  <p>Duty paralegal for that specific county is paged via SMS with an accept code.</p>
                </div>
              </div>

              <div className="timeline-item">
                <div className="timeline-time">T+15m</div>
                <div className="timeline-content panel panel--tight">
                  <h4>Escalation</h4>
                  <p>No acceptance? We immediately escalate to county legal-aid, then to tier 3 advocates.</p>
                </div>
              </div>

              <div className="timeline-item timeline-item--critical">
                <div className="timeline-time">T+24h</div>
                <div className="timeline-content panel panel--tight clock--breached">
                  <h4>Breach Logged</h4>
                  <p>If the deadline expires without arraignment, the breach is logged, timestamped, and the station is tagged publicly on the Justice Wall.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* THREE CORE FEATURES */}
        <section className="landing-section section-features section--alt">
          <div className="landing-container">
            <h2 className="text-center">Three Things That Make This Different</h2>
            <div className="grid-thirds mt-4">
              <div className="panel">
                <h3 className="panel__title">Zero-Airtime Helpline</h3>
                <p className="panel__sub mt-4">
                  Everyone builds "call this number," but our users have no airtime. Option 4 triggers an outbound Voice call <strong>to the user</strong>, then bridges an advocate. The person with nothing in their pocket gets a lawyer on the line.
                </p>
              </div>
              <div className="panel">
                <h3 className="panel__title">Tamper-Evident Reports</h3>
                <p className="panel__sub mt-4">
                  We store <strong>no phone numbers</strong> — only an HMAC, so we cannot be compelled to reveal identities. Each report hashes into a chain, giving whistleblowers cryptographic proof of when they reported.
                </p>
              </div>
              <div className="panel">
                <h3 className="panel__title">Unstuffable Petitions</h3>
                <p className="panel__sub mt-4">
                  Signatures are validated through the Insights API (one verified number, one signature). A petition total that can't survive scrutiny is worth nothing to the office it's aimed at.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="wallfoot mt-4 landing-container pb-8">
        Built for the Africa's Talking Women in Tech Hackathon — Legal & Policy Advocacy, Nairobi.
      </footer>
    </div>
  );
}
