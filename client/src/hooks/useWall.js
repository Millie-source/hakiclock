import { useCallback, useEffect, useRef, useState } from "react";
import { fetchWall } from "../lib/api.js";

/**
 * One REST fetch for the initial paint, then the WebSocket pushes full
 * snapshots. Falls back to polling if the socket can't be established, so the
 * wall never goes stale on a hostile venue network during a demo.
 */
export function useWall() {
  const [wall, setWall] = useState(null);
  const [error, setError] = useState(null);
  const [live, setLive] = useState(false);
  const socketRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setWall(await fetchWall());
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    const socket = new WebSocket(`${proto}://${window.location.host}/ws`);
    socketRef.current = socket;

    socket.onopen = () => setLive(true);
    socket.onclose = () => setLive(false);
    socket.onerror = () => setLive(false);
    socket.onmessage = (event) => {
      try {
        const { type, payload } = JSON.parse(event.data);
        if (type === "wall") setWall(payload);
      } catch {
        /* ignore malformed frames */
      }
    };

    return () => socket.close();
  }, []);

  // Polling backstop — only does work while the socket is down.
  useEffect(() => {
    if (live) return undefined;
    const id = setInterval(load, 10000);
    return () => clearInterval(id);
  }, [live, load]);

  return { wall, error, live, reload: load };
}

/** Ticks once a second so countdowns move without the server pushing. */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
