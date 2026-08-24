import { formatCount } from "../lib/api.js";

/**
 * Signature counts show verified vs raw. The gap is the point: verification
 * against the Insights API is what makes the total defensible to the office
 * the petition is aimed at.
 */
export default function PetitionList({ petitions }) {
  return (
    <section className="panel panel--tight">
      <header className="panel__head">
        <div>
          <h2 className="panel__title">Open petitions</h2>
          <p className="panel__sub">Signed by USSD · one verified number, one signature</p>
        </div>
      </header>
      <ul className="petitions">
        {petitions.map((p) => {
          const pct = Math.min(100, Math.round((p.verified / p.goal) * 100));
          return (
            <li key={p.id} className="petition">
              <div className="petition__title">{p.title}</div>
              <div className="petition__target">To: {p.target}</div>
              <div className="meter meter--series">
                <div className="meter__fill" style={{ width: `${pct}%` }} />
              </div>
              <div className="petition__nums">
                <span>
                  <strong>{formatCount(p.verified)}</strong> verified of {formatCount(p.goal)} goal
                </span>
                <span className="petition__raw">{formatCount(p.signatures - p.verified)} unverified</span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
