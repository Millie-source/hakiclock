export async function fetchWall() {
  const res = await fetch("/api/wall");
  if (!res.ok) throw new Error(`Wall feed returned ${res.status}`);
  return res.json();
}

export function formatCount(n) {
  if (n === null || n === undefined) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString();
}

/** Remaining time as HH:MM:SS, or overdue with a leading "+". */
export function formatRemaining(deadlineIso, now) {
  const ms = new Date(deadlineIso).getTime() - now;
  const overdue = ms < 0;
  const total = Math.floor(Math.abs(ms) / 1000);
  const h = String(Math.floor(total / 3600)).padStart(2, "0");
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  return { text: `${overdue ? "+" : ""}${h}:${m}:${s}`, overdue };
}

export function formatClock(iso) {
  return new Date(iso).toLocaleString("en-KE", {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function formatTimeAgo(iso, now) {
  const mins = Math.floor((now - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}
