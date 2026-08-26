// Who this service is on the network: the Africa's Talking app it runs as, and
// the short code people actually dial.
//
// The dial code used to be a literal typed into nine places — six USSD error
// screens, an SMS help text, a spoken voice prompt and the wall header. A
// short code is provisioned per account and changes between sandbox and live,
// so a literal guarantees that one day we tell someone in a police station to
// dial a number that rings nowhere. It is read from the environment here, once.

const APP_NAME = process.env.AT_USERNAME || "SafeB";

// The live SafeB code. Overridable because sandbox issues its own, and because
// a second deployment (a county pilot, a partner NGO) gets a different one.
const DEFAULT_USSD_CODE = "*789*900500#";

function appName() {
  return process.env.AT_USERNAME || APP_NAME;
}

/**
 * The code as it should be dialled, always ending in "#".
 *
 * The trailing hash is restored rather than trusted: an unquoted
 * AT_USSD_CODE=*789*900500# in a .env is read by dotenv as a comment marker and
 * arrives here as "*789*900500". That is not a cosmetic difference — a code
 * without its hash does not dial, and the failure is invisible until someone in
 * a police station types what our screen told them to.
 */
function ussdCode() {
  const raw = String(process.env.AT_USSD_CODE || DEFAULT_USSD_CODE).trim();
  if (!raw) return DEFAULT_USSD_CODE;
  return raw.endsWith("#") ? raw : `${raw}#`;
}

// Kiswahili digit names. Voice reads the code aloud to someone who cannot see
// a screen, and "star seven eight nine" in a Kiswahili sentence is not
// something a text-to-speech voice pronounces usefully.
const SPOKEN = {
  0: "sifuri",
  1: "moja",
  2: "mbili",
  3: "tatu",
  4: "nne",
  5: "tano",
  6: "sita",
  7: "saba",
  8: "nane",
  9: "tisa",
  "*": "nyota",
  "#": "almasi",
};

/** "*789*900500#" -> "nyota saba nane tisa nyota tisa sifuri sifuri tano sifuri sifuri almasi" */
function spokenUssdCode(code = ussdCode()) {
  return String(code)
    .split("")
    .map((ch) => SPOKEN[ch])
    .filter(Boolean)
    .join(" ");
}

/**
 * The gateway tells us which code the session came in on. A mismatch means
 * traffic from a code we did not think we owned — worth a log line, never a
 * refusal: the person on the other end is mid-arrest, and guessing wrong about
 * our own configuration is not a reason to hang up on them.
 */
function matchesServiceCode(incoming) {
  if (!incoming) return true;
  const strip = (s) => String(s).replace(/[^\d]/g, "");
  return strip(incoming) === strip(ussdCode());
}

module.exports = { appName, ussdCode, spokenUssdCode, matchesServiceCode, DEFAULT_USSD_CODE };
