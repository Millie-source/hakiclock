const express = require("express");
const store = require("../store/memory");
const at = require("../at/client");
const { computeDeadline } = require("../core/clock");

const router = express.Router();

// The public Justice Wall feed. No auth: this is the accountability surface,
// and everything on it is already redacted to initials + station.
router.get("/wall", (_req, res) => {
  res.json(store.wallSnapshot());
});

// Exposed so the deadline rule can be demonstrated live during the pitch —
// "here's a Friday 8pm arrest, here's what the law actually gives you."
router.get("/deadline", (req, res) => {
  const { arrestedAt } = req.query;
  if (!arrestedAt) {
    return res.status(400).json({ error: "Pass ?arrestedAt=<ISO timestamp>" });
  }
  try {
    const result = computeDeadline(arrestedAt);
    res.json({
      arrestedAt: new Date(arrestedAt).toISOString(),
      deadline: result.deadline.toISOString(),
      rule: result.rule,
      plain: result.plain,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * What the gateway was asked to send, newest first. This is the escalation
 * ladder made visible: on a projector it shows the SMS ladder firing in real
 * time, and against a real key it is the first place to look when a page did
 * not arrive. Message bodies only — recipients are truncated, since these are
 * the phone numbers of detainees' families.
 */
router.get("/outbox", (_req, res) => {
  const items = at.recentOutbox(20).map((item) => ({
    at: item.at,
    channel: item.channel,
    tag: item.tag,
    ok: item.ok,
    simulated: item.simulated,
    account: item.account,
    message: item.message || null,
    recipients: (Array.isArray(item.to) ? item.to : [item.to])
      .filter(Boolean)
      .map((n) => `***${String(n).slice(-3)}`),
  }));
  res.json({ live: at.isLive(), items });
});

module.exports = { router };
