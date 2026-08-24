const crypto = require("crypto");

// Ambiguous characters (0/O, 1/I) are excluded — these codes get read aloud
// over a bad phone line and typed into a feature-phone keypad.
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function refCode(prefix = "HK") {
  const bytes = crypto.randomBytes(4);
  let out = "";
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return `${prefix}-${out}`;
}

/**
 * Anonymous reports must not be reversible to a phone number, so we never
 * store the MSISDN — only a keyed hash of it, which still lets the same
 * reporter follow up without us being able to identify them.
 */
function blindPhone(msisdn, secret) {
  return crypto.createHmac("sha256", secret).update(String(msisdn)).digest("hex");
}

/**
 * Tamper-evident chaining: each report's hash folds in the previous one, so a
 * reporter's SMS receipt proves their report existed at that position in the
 * chain and nothing before it was edited after the fact.
 */
function chainHash(prevHash, payload) {
  return crypto
    .createHash("sha256")
    .update(String(prevHash || "genesis"))
    .update(JSON.stringify(payload))
    .digest("hex");
}

module.exports = { refCode, blindPhone, chainHash };
