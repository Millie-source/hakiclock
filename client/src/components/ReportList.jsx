import { formatTimeAgo } from "../lib/api.js";

export default function ReportList({ reports, chainTip, now }) {
  return (
    <section className="panel panel--tight">
      <header className="panel__head">
        <div>
          <h2 className="panel__title">Anonymous reports</h2>
          <p className="panel__sub">No phone number is stored — only a hash-chained receipt</p>
        </div>
      </header>
      <ul className="reports">
        {reports.map((r) => (
          <li key={r.id} className="report">
            <div className="report__row">
              <span className="report__cat">{r.category}</span>
              <span className="report__time">{formatTimeAgo(r.filedAt, now)}</span>
            </div>
            <div className="report__meta">
              {r.stationName} · ref {r.id} · <code>{r.hash.slice(0, 12)}…</code>
            </div>
          </li>
        ))}
      </ul>
      {chainTip ? (
        <footer className="chaintip">
          Chain tip <code>{chainTip.slice(0, 24)}…</code>
        </footer>
      ) : null}
    </section>
  );
}
