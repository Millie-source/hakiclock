const express = require("express");
const store = require("../store/memory");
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

module.exports = router;
