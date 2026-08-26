# HakiClock

**Rights are deadlines. We run the clock.**

A USSD/SMS/Voice service that turns every legal right into a running countdown
with an owner — and escalates to a human when the countdown expires. Reachable
from any phone, including a KSh 300 feature phone with no airtime.

Built for the Africa's Talking Women in Tech Hackathon — Legal & Policy
Advocacy, Nairobi.

![The Justice Wall in light mode](docs/justice-wall-light.png)

---

## The problem we're actually solving

Rights in Kenya are rarely lost because people don't know them. They're lost
because **rights are deadlines, and nobody is watching the clock.**

Article 49(1)(f) of the Constitution gives an arrested person the right to be
brought before a court within 24 hours. That window closes quietly — at night,
on weekends, in stations nobody is watching. Nobody is counting, so nobody is
accountable.

So HakiClock's product is not information. Every other rights service is a
brochure shaped like a phone menu. Ours takes **custody of the clock**: a
countdown, a named escalation ladder, and a public paper trail.

## How it works

A detainee's cousin dials `*789*900500#` from any phone:

```
CON HakiClock - haki kwa simu yoyote
1 Nimekamatwa / Arrest        <- starts the 24h clock
2 Kesi yangu                  <- my case & court date
3 Ripoti kwa siri             <- report anonymously
4 Ongea na paralegal          <- we call you back
5 Haki zako                   <- know your rights
6 Saini ombi                  <- sign a petition
```

That is the literal response body from `POST /api/ussd`, not a mockup. It is
136 bytes; the gateway truncates at ~182 and there is a test that fails if any
screen crosses it. Whichever branch they pick, the session ends with an SMS
summarising it — the screen disappears the moment the handset closes.

Press `1`, and the escalation ladder starts running:

| T+ | What happens | Channel |
|---|---|---|
| 0s | Station, OB number and arrest time captured. Court-day-aware deadline computed. | USSD |
| 5s | SMS to reporter and next-of-kin with the deadline and a ref code. | SMS |
| 30s | Duty paralegal for that county paged with an accept code. | SMS |
| 15m | No acceptance → escalate to county legal-aid, then tier 3. | SMS |
| Any | Press `4` and **we call you**, then bridge to an advocate. No airtime needed. | Voice |
| T+20h | "4 hours left. Reply 1 and we alert IPOA." | SMS |
| T+24h | Breach logged, timestamped, station tagged on the public wall. | SMS + web |

That last row is the point: an invisible abuse becomes a counted, attributable,
public statistic — filed from a feature phone.

## Three things that make this different

**1. Zero-airtime helpline (Voice, reversed).** Everyone builds "call this
number." Our users have no airtime — that *is* the problem. Option 4 triggers an
outbound call **to the user**, then bridges an advocate. The person with nothing
in their pocket gets a lawyer on the line.

**2. Tamper-evident anonymous reports.** Option 3 stores **no phone number** —
only an HMAC, so we cannot be compelled to reveal identities. Each report hashes
into a chain with the previous one, and the reporter gets an SMS receipt:
*"Ref RP-9F2C. Keep this. It proves your report existed on 13 Aug 2026."* A
whistleblower can later prove they reported *before* the retaliation.

**3. Petitions that can't be stuffed.** One number, one signature — enforced by
a blinded hash, so the count is deduplicated without us building a register of
who signed what. The wall shows verified against unverified, because a petition
total that can't survive scrutiny is worth nothing to the office it's aimed at.
Today "verified" means the confirmation SMS was accepted for a reachable
number; slice 6 replaces that with an Insights lookup, and the wall will not
claim the stronger word until it can.

## Africa's Talking APIs

| API | Role | Status |
|---|---|---|
| **USSD** | Case intake, anonymous reports, petitions, rights menus | ✅ built |
| **SMS** | Escalation ladder, deadline warnings, receipts, campaigns | ✅ built |
| **Voice** | Reverse-dial helpline — we call the user, then bridge counsel | ✅ built |
| **Insights** | Signature verification and anti-fraud | Slice 6 |
| **Airtime** | Paralegal incentives on case acceptance | Slice 7 |

All three built channels run against the real SDK, and run *without* an API key
too — see [Going live](#going-live-with-africas-talking) below.

## Current state — slices 1–4

### The Justice Wall

The public accountability dashboard.

- **Live countdowns** — one card per running clock, ticking in real time, banded
  by urgency (on track / under 12h / under 4h / under 1h / breached).
- **Station board** — missed 24-hour deadlines by police station.
- **Anonymous reports** — hash-chained receipts, no phone numbers stored.
- **Petitions** — verified vs unverified signature counts.
- **Live activity feed** — pushed over WebSocket.

### The three channels

- **USSD** (`/api/ussd`) — the full `*789*900500#` menu. Start a clock, check a
  case by ref, file an anonymous report, request a callback, read your rights,
  sign a petition. Every screen is length-checked against the gateway's ~182
  byte truncation by the test suite, because a screen that is cut off
  mid-sentence loses the option the caller needed.
  Every branch that completes an action also texts the caller a one-part
  summary of it — the ref code, the deadline, the article number. A USSD screen
  cannot be scrolled back to, and those are exactly what gets asked for at the
  counter. The SMS is never awaited: the screen returns first, because the
  gateway drops a session we keep waiting.
- **SMS** (`/api/sms/incoming`, `/api/sms/delivery`) — the escalation ladder
  outbound, and `ACCEPT`/`STATUS`/`PIGA`/`RIPOTI`/`SAINI`/`STOP` inbound.
  The inbound half needs a numeric short code that can receive: an
  alphanumeric sender ID such as `AFTKNG` is send-only, and on one a paralegal's
  `ACCEPT` never reaches us — see `AT_SHORTCODE` in `server/.env.example`.
  Delivery reports are consumed, not ignored: "the paralegal never replied" and
  "the page never reached their handset" are different failures and only one is
  fixed by escalating faster.
- **Voice** (`/api/voice`) — the reverse-dial bridge. Pressing 4 on USSD makes
  *us* place the call.

**The clock engine is real. Without an API key, the traffic feeding it is
mocked and every message is simulated.**

Light and dark are both deliberately-chosen palettes rather than an inversion,
and every urgency state carries an icon and a written label, so colour never
carries meaning on its own.

![The Justice Wall in dark mode](docs/justice-wall-dark.png)

## Run it

```bash
npm run install:all
npm run dev
npm test
```

- Wall: http://localhost:5174
- API: http://localhost:4000

Ports are 5174/4000 deliberately, so this can run alongside another project on
the usual 5173/3000.

No credentials are needed. With `AT_API_KEY` unset every SMS and call is
simulated: the message that *would* have gone out is recorded, pushed to the
wall's activity feed, and served from `GET /api/outbox` with recipients
truncated. So the whole escalation ladder — page, escalate, give up, warn,
breach — is watchable on a laptop with no signal.

```bash
curl -s localhost:4000/api/outbox | jq '.items[] | {tag, message}'
```

## Going live with Africa's Talking

Setting `AT_API_KEY` is the only switch. Nothing else changes: the same
`sendSMS()` and `callUser()` calls that fed the simulator start hitting the
gateway, because [`server/src/at/client.js`](server/src/at/client.js) is the
only module in the codebase that imports the SDK.

1. Copy `server/.env.example` to `server/.env` and fill in `AT_USERNAME`,
   `AT_API_KEY`, `AT_SHORTCODE`, `AT_VOICE_NUMBER` and `AT_USSD_CODE`. The live
   deployment runs as the **SafeB** app on `*789*900500#`, dialling out from
   `+254711082059`. Leave `AT_SHORTCODE` empty until a sender ID is approved —
   the gateway rejects a blank sender ID, so we omit the field entirely rather
   than send one.

   Quote `AT_USSD_CODE`. Unquoted, dotenv reads the trailing `#` as the start of
   a comment and the code silently loses its hash; `core/service.js` puts it
   back, but the quotes are what keeps `/health` honest.

   Nothing that tells a user what to dial carries its own copy of the code —
   the six USSD error screens, the SMS receipt and help text, the spoken voice
   prompt and the wall header all read `AT_USSD_CODE`. Reprovisioning the short
   code is a one-line change, not a search-and-replace across three channels.
2. Expose the server (`ngrok http 4000`) and set `PUBLIC_BASE_URL` to that
   HTTPS URL. Africa's Talking dials in to us; a relative path is not something
   it can reach.
3. Map the callbacks in the AT dashboard. `GET /health` prints them ready to
   paste, and so does the server on boot:

   | Dashboard field | URL |
   |---|---|
   | USSD callback | `<PUBLIC_BASE_URL>/api/ussd` |
   | SMS inbound (shortcode) | `<PUBLIC_BASE_URL>/api/sms/incoming` |
   | SMS delivery reports | `<PUBLIC_BASE_URL>/api/sms/delivery` |
   | Voice callback | `<PUBLIC_BASE_URL>/api/voice` |
   | Voice event notifications | `<PUBLIC_BASE_URL>/api/voice/event` |

4. Set `PARALEGALS` to the real duty rota (`Name:County:Phone`, comma
   separated) and `DUTY_ADVOCATE` to the number Voice should bridge to. Until
   you do, `/health` reports `roster.demo: true`, the ladder pages obviously
   fake numbers, and a caller pressing 1 hears the NLAS helpline read out
   rather than being connected to a placeholder.
5. Set `REPORT_HMAC_SECRET` to a stable secret. Without it a fresh key is
   generated per process — reports stay unlinkable, which is the safe direction
   to fail in, but follow-ups by ref code stop matching across restarts.

Check what is actually wired up:

```bash
curl -s localhost:4000/health | jq
```

`africastalking.live: true` means a key is *present*, not that it works. To
check the pair actually authenticates before a real case depends on it, read
the SMS inbox — it is the only check here that neither sends nor dials:

```bash
curl -s -H "apiKey: $AT_API_KEY" \
  "https://api.africastalking.com/version1/messaging?username=$AT_USERNAME&lastReceivedId=0"
```

`{"SMSMessageData":{"Messages":[]}}` is a pass.

Do **not** use `/version1/user` for this. Africa's Talking scopes its newer
`atsk_` keys per service, and a key with SMS and Voice but no application-data
scope answers that endpoint with 401 while working perfectly for everything
this project does. It looks exactly like a revoked key and is not one.

Be careful what you reach for instead: `POST /api/ussd` with `text=4` places a
real outbound call to the number in the request, because that is the menu
option that does so. Diagnostics against live Voice credentials are not
read-only.

### Running SMS and Voice on different accounts

`AT_SMS_USERNAME` / `AT_SMS_API_KEY` / `AT_SMS_SHORTCODE` override `AT_*` for
SMS alone, so SMS can sit on the sandbox app while USSD and Voice stay live.
Sandbox SMS reaches the AT simulator and never a handset, which is what makes
it safe to exercise the escalation ladder against invented numbers.

Two behaviours are deliberate. The live sender ID is not inherited — sandbox
rejects a `from` it does not own. And `AT_SMS_USERNAME` set with no
`AT_SMS_API_KEY` simulates rather than falling back to the live account: an
intent to point SMS at a simulator must never be able to become live SMS to a
detainee's family. `/health` reports `channels.sms` and `channels.voice`
separately, and `/api/outbox` labels each line with the account it went out on.

The mock feed switches **off** automatically once a real key is present, so an
invented case and a real one can never appear on the same wall by accident. Set
`MOCK_LIVE=true` to override that during a rehearsal.

### Trying it without a phone

The AT simulator drives the same endpoints. Or POST them directly:

```bash
# Walk the USSD intake — the gateway sends the whole input history in `text`
curl -X POST localhost:4000/api/ussd \
  -d 'sessionId=1&phoneNumber=+254712345678&text='
curl -X POST localhost:4000/api/ussd \
  -d 'sessionId=1&phoneNumber=+254712345678&text=1*1*145/25*1*John Otieno*0733000111'

# Claim the case as the duty paralegal (accept code arrives by SMS)
curl -X POST localhost:4000/api/sms/incoming \
  -d 'from=+254700000001&text=ACCEPT 4T9K'
```

Compress the ladder so all of it fires inside a two-minute demo:

```bash
ESCALATION_PAGE_MS=3000 ESCALATION_TIER2_MS=8000 ESCALATION_TIER3_MS=15000 npm run dev
```

## The clock engine

[`server/src/core/clock.js`](server/src/core/clock.js) implements Article
49(1)(f): within 24 hours, **or** — if that expires outside court hours or on a
day the court doesn't sit — by the close of the next court day. Weekend- and
holiday-aware.

Try it:

```bash
# Friday 20:00 arrest -> Monday 17:00, NOT Saturday 20:00
curl "http://localhost:4000/api/deadline?arrestedAt=2026-08-14T20:00:00"

# Tuesday 10:00 arrest -> plain 24 hours
curl "http://localhost:4000/api/deadline?arrestedAt=2026-08-11T10:00:00"
```

Verified output:

| Arrest | Deadline | Rule |
|---|---|---|
| Fri 20:00 | **Mon 17:00** | `next-court-day` |
| Tue 10:00 | Wed 10:00 | `24h` |

The Friday case is why this matters. Naive `arrest + 24h` says Saturday 8pm —
wrong, and it would fire a false alarm at a police station on a weekend.

### A consequence worth knowing about

Because the rule is correct, **short deadlines cannot exist outside court
hours.** At 11pm every fresh arrest resolves to "close of the next court day,"
so "40 minutes left" is not a reachable state. Our first demo seed asked for
urgent clocks by arrest offset and got a wall of "on track" — not a bug, the
law.

The seed now searches backwards for an arrest time whose *genuine* deadline hits
the target band, and falls back to a deadline explicitly labelled
`demo-fixture` only when the real rule can't reach it. Nothing on the wall
silently pretends to be real law.

## Architecture

Channel-agnostic core, thin adapters. Every channel calls the same functions and
renders the same result object, so a rule fixed once is fixed everywhere — and
"what happens on the web instead?" is answered by construction.

```
server/src/core/       clock.js, messages.js, rights.js, categories.js, refcode.js
                       ^ no HTTP, no USSD, no Africa's Talking
server/src/services/   cases.js               <- one implementation per action
server/src/escalation/ ladder.js              <- the T+ timeline
server/src/at/         client.js              <- the ONLY file that knows AT exists
server/src/store/      memory.js, paralegals.js
server/src/routes/     wall.js, ussd.js, sms.js, voice.js   <- thin adapters
server/src/realtime/   ws.js
server/src/mock/       engine.js              <- off by default once a key is set
client/src/            the Justice Wall
```

The adapters hold no rules. `routes/ussd.js` turns keypresses into calls on
`services/cases.js` and stringifies the result into `CON`/`END`; the web renders
the same result as a countdown. `startCase()` is called identically by all four
channels, so the Friday-8pm deadline fix in `core/clock.js` was a fix
everywhere at once.

Two boundaries are load-bearing:

- **`at/client.js` is the only module that imports the SDK.** Everything above
  it calls `sendSMS()`/`callUser()` and gets back the same result object
  whether the message reached the gateway or the simulator. That is what made
  slices 2–4 buildable, testable and demoable before the API key existed.
- **`core/messages.js` holds every word we send to a phone.** The copy is part
  of the product, not a detail of the SMS adapter — the same sentence has to
  work read off a cracked screen and quoted back in a complaint to IPOA.

### Web *and* 2G, not web as a fallback

The ref code is the bridge. A woman at Kayole station dials in from a KaiOS
phone; her brother in Nakuru types `HK-4821` on the site and sees the same
countdown ticking. One case, two channels, one clock — and nobody needed to own
a smartphone for the case to exist.

| Action | USSD | SMS | Voice | Web |
|---|---|---|---|---|
| Start 24h clock | ✅ primary | — | — | planned |
| Check case by ref | ✅ | ✅ `STATUS` | — | live |
| Anonymous report | ✅ primary | ✅ `RIPOTI` | — | planned |
| Reach a paralegal | ✅ callback | ✅ `PIGA` | ✅ primary | planned |
| Sign petition | ✅ | ✅ `SAINI` | — | planned |
| Manage a case | — | ✅ `ACCEPT` | — | planned |
| Alert IPOA | — | ✅ reply `1` | — | — |
| Justice Wall | — | — | — | ✅ only |

The web column is the honest one: the wall is public and live, and the write
actions are reachable from any phone today but not yet from the browser. They
call the same `services/cases.js` functions when they land, so there is no
second implementation to keep in step.

## Roadmap

| Slice | Scope |
|---|---|
| 1 ✅ | Justice Wall against mock data |
| 2 ✅ | USSD intake — start a clock, real deadline, ref code |
| 3 ✅ | SMS escalation ladder **and the "nobody accepted" path** |
| 4 ✅ | Voice reverse-dial helpline |
| 5 ✅ | Anonymous reports with hash-chained SMS receipts |
| 6 | Petitions with Insights-verified signatures |
| 7 | Airtime rewards for community paralegals |

Slice 3's failure path was built before the happy path was polished, on
purpose. A tool that promises a lawyer in a detention emergency and quietly
fails to produce one is worse than no tool. So when the ladder reaches tier 3
with nobody having accepted, the reporter gets told exactly that, with the
NLAS/LSK and IPOA numbers — and there is a test asserting it fires, because it
is the branch nobody would notice was broken.

Petition signatures are currently counted as verified when the confirmation SMS
is accepted by the gateway. That is a weaker claim than Insights verification,
and the wall does not describe it as more than it is until slice 6 lands.

## Privacy

- Anonymous reports store **no MSISDN** — only an HMAC. The reporter follows up
  by ref code; we cannot identify them.
- Report hashes are chained, so a receipt proves a report existed at a point in
  time and that nothing before it was edited after the fact.
- On the public wall, detainee names are reduced to initials. Full names live in
  the paralegal console behind auth.
- No reverse lookup exists in the admin surface. If we claim anonymity, it has
  to be real before we say it out loud.
- Phone numbers, OB numbers and paralegal accept codes are held server-side and
  never appear on the wall. `wallSnapshot()` projects each case through an
  **allow-list**, not a delete-list, so a field added to intake later cannot
  reach the public feed just because nobody remembered to strip it.

These are the kind of promise that is easy to keep the day it is written and
easy to break six commits later, so
[`server/test/privacy.test.js`](server/test/privacy.test.js) asserts each of
them — including that adding a `detaineeFullName` to a case does not leak it.

## Open legal question

Limb (ii) of Article 49(1)(f) is genuinely ambiguous where the 24 hours expires
on a court day but **before** the court opens. Read literally it pushes to the
next court day; read purposively the next sitting is later that same morning.

We take the purposive reading — the one that favours the detainee — and flag it
in [`core/clock.js`](server/src/core/clock.js) rather than burying the
assumption. **This needs an advocate's confirmation before these deadlines are
treated as authoritative.**

Deadlines for other proceedings (appeal windows, notice periods, small-claims
filing) are deliberately **not** implemented, and the "know your rights" menu
covers only arrest, bail, search, children and treatment in custody for the
same reason. They shouldn't be added without the same verification.

## Tests

```bash
npm test
```

37 tests, no test framework and no ports — `node --test` against the pure
handlers, which is also how the gateway drives them. They cover the Article 49
rules (including the Friday-evening and before-court-opens cases), every USSD
screen's byte length, the escalation ladder's paging and give-up paths, SMS
opt-out, Voice XML escaping, and the privacy promises above.

---

Demo data throughout. No real detainee information is shown.
