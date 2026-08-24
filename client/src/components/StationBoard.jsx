import { useState } from "react";

/**
 * Breaches by station — a single-series magnitude chart, so one hue and no
 * legend box (the title names what is plotted). Length carries the value;
 * colour is not doing double duty.
 *
 * A table view is always available, which is also what discharges the relief
 * rule for anyone who can't read the bars.
 */
export default function StationBoard({ stations }) {
  const [asTable, setAsTable] = useState(false);
  const [hovered, setHovered] = useState(null);
  const max = Math.max(...stations.map((s) => s.breaches), 1);

  return (
    <section className="panel">
      <header className="panel__head">
        <div>
          <h2 className="panel__title">Missed 24-hour deadlines by station</h2>
          <p className="panel__sub">Confirmed Article 49(1)(f) breaches, this month</p>
        </div>
        <button className="ghost-btn" onClick={() => setAsTable((v) => !v)}>
          {asTable ? "Chart view" : "Table view"}
        </button>
      </header>

      {asTable ? (
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Station</th>
              <th scope="col">County</th>
              <th scope="col" className="num">Breaches</th>
              <th scope="col" className="num">Active clocks</th>
            </tr>
          </thead>
          <tbody>
            {stations.map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>{s.county}</td>
                <td className="num">{s.breaches}</td>
                <td className="num">{s.active}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="bars">
          {stations.map((s) => (
            <li
              key={s.id}
              className="bars__row"
              onMouseEnter={() => setHovered(s.id)}
              onMouseLeave={() => setHovered(null)}
            >
              <span className="bars__label">{s.name}</span>
              <span className="bars__track">
                <span className="bars__fill" style={{ width: `${(s.breaches / max) * 100}%` }} />
                <span className="bars__value">{s.breaches}</span>
                {hovered === s.id ? (
                  <span className="tooltip" role="status">
                    <strong>{s.name}</strong>
                    <span>{s.breaches} breaches · {s.county}</span>
                    <span>{s.active} clock{s.active === 1 ? "" : "s"} running now</span>
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
