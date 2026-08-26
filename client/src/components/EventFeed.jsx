import { formatTimeAgo } from "../lib/api.js";

const KIND_LABEL = {
  clock: "Clock",
  accepted: "Accepted",
  report: "Report",
  petition: "Petition",
  sms: "SMS",
  voice: "Voice",
  escalation: "Escalation",
  breach: "Breach",
};

export default function EventFeed({ events, now }) {
  return (
    <section className="panel panel--tight">
      <header className="panel__head">
        <div>
          <h2 className="panel__title">Live activity</h2>
          <p className="panel__sub">Every entry arrived from a feature phone</p>
        </div>
      </header>
      <ul className="feed">
        {events.map((e) => (
          <li key={e.id} className="feed__item">
            <span className={`chip chip--${e.kind}`}>{KIND_LABEL[e.kind] || e.kind}</span>
            <span className="feed__text">{e.text}</span>
            <span className="feed__time">{formatTimeAgo(e.at, now)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
