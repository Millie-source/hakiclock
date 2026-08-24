import { formatRemaining, formatClock } from "../lib/api.js";

const TWENTY_FOUR_H = 24 * 60 * 60 * 1000;

/**
 * A single running constitutional clock.
 *
 * The urgency band drives the status colour, but it always ships alongside the
 * icon and the written label ("Under 1 hour") — colour never carries the state
 * on its own, which is the rule for the reserved status palette.
 */
export default function ClockCard({ clock, now }) {
  const { text, overdue } = formatRemaining(clock.deadline, now);
  const { band, label, icon } = clock.urgency;

  const arrested = new Date(clock.arrestedAt).getTime();
  const deadline = new Date(clock.deadline).getTime();
  const span = Math.max(deadline - arrested, TWENTY_FOUR_H);
  const elapsed = Math.min(Math.max(now - arrested, 0), span);
  const pct = Math.round((elapsed / span) * 100);

  return (
    <article className={`clock clock--${band}`}>
      <header className="clock__head">
        <div>
          <div className="clock__ref">{clock.id}</div>
          <div className="clock__who">
            {clock.initials} · {clock.stationName}
          </div>
        </div>
        <span className="clock__badge">
          <span aria-hidden="true">{icon}</span>
          {label}
        </span>
      </header>

      <div className="clock__count" aria-label={`${overdue ? "Overdue by" : "Time remaining"} ${text}`}>
        {text}
      </div>
      <div className="clock__countnote">{overdue ? "past the deadline" : "until arraignment deadline"}</div>

      <div className="meter" role="img" aria-label={`${pct}% of the constitutional window elapsed`}>
        <div className="meter__fill" style={{ width: `${pct}%` }} />
      </div>

      <footer className="clock__foot">
        <span>Due {formatClock(clock.deadline)}</span>
        <span className="clock__status">
          {clock.status === "accepted" ? `Advocate: ${clock.paralegal}` : "Awaiting advocate"}
        </span>
      </footer>
    </article>
  );
}
