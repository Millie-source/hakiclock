import { formatCount } from "../lib/api.js";

/**
 * Stat tile contract: label (sentence case) · value · optional note.
 * Values use proportional figures — tabular-nums is reserved for columns.
 */
export default function StatTile({ label, value, note, hero = false }) {
  return (
    <div className={`tile${hero ? " tile--hero" : ""}`}>
      <div className="tile__label">{label}</div>
      <div className="tile__value">{typeof value === "number" ? formatCount(value) : value}</div>
      {note ? <div className="tile__note">{note}</div> : null}
    </div>
  );
}
