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

// The live SafeB voice number: the line the reverse-dial helpline calls FROM,
// and therefore the number that shows up on a caller's handset and the one
// they can call back. Same reasoning as the dial code — it is provisioned per
// account, so the wall reads it from the environment rather than carrying its
// own copy that would outlive the number.
const DEFAULT_HELPLINE = "+254711082059";

/**
 * The helpline in E.164, as a handset should dial it.
 *
 * Normalised rather than trusted: AT_VOICE_NUMBER gets typed as 0711082059 or
 * 254711082059 as often as it gets typed with the plus, and a wall that prints
 * a local-format number is a wall that does not dial from outside Kenya — or,
 * on some handsets, at all through a tel: link.
 */
function helplineNumber() {
  const raw = String(process.env.AT_VOICE_NUMBER || DEFAULT_HELPLINE).trim();
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return DEFAULT_HELPLINE;
  if (raw.startsWith("+")) return `+${digits}`;
  if (digits.startsWith("0")) return `+254${digits.slice(1)}`;
  return `+${digits}`;
}

/** "+254711082059" -> "+254 711 082 059", for a projector screen read at distance. */
function formatHelpline(number = helplineNumber()) {
  const m = /^\+254(7|1)(\d{2})(\d{3})(\d{3})$/.exec(number);
  return m ? `+254 ${m[1]}${m[2]} ${m[3]} ${m[4]}` : number;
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

module.exports = {
  appName,
  ussdCode,
  spokenUssdCode,
  matchesServiceCode,
  helplineNumber,
  formatHelpline,
  DEFAULT_USSD_CODE,
  DEFAULT_HELPLINE,
};
