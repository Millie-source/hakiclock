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

A detainee's cousin dials `*384*4254#` from any phone:

```
CON HakiClock — Haki kwa simu yoyote
1. Nimekamatwa / Someone was arrested   <- starts the 24h clock
2. My case & court dates
3. Report anonymously (siri kabisa)
4. Talk to a paralegal (we call you)
5. Know your rights
6. Sign a petition
```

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

**3. Petitions that can't be stuffed.** Signatures are validated through the
Insights API — one verified number, one signature. The wall shows verified
against unverified, because a petition total that can't survive scrutiny is
worth nothing to the office it's aimed at.

## Africa's Talking APIs

| API | Role | Status |
|---|---|---|
| **USSD** | Case intake, anonymous reports, petitions, rights menus | Slice 2 |
| **SMS** | Escalation ladder, deadline warnings, receipts, campaigns | Slice 3 |
| **Voice** | Reverse-dial helpline — we call the user, then bridge counsel | Slice 4 |
| **Insights** | Signature verification and anti-fraud | Slice 6 |
| **Airtime** | Paralegal incentives on case acceptance | Slice 7 |

## Current state — slice 1: the Justice Wall

The public accountability dashboard, running against a mock live feed.

- **Live countdowns** — one card per running clock, ticking in real time, banded
  by urgency (on track / under 12h / under 4h / under 1h / breached).
- **Station board** — missed 24-hour deadlines by police station.
- **Anonymous reports** — hash-chained receipts, no phone numbers stored.
- **Petitions** — verified vs unverified signature counts.
- **Live activity feed** — pushed over WebSocket.

**The clock engine is real. The traffic feeding it is mocked.**

Light and dark are both deliberately-chosen palettes rather than an inversion,
and every urgency state carries an icon and a written label, so colour never
carries meaning on its own.

![The Justice Wall in dark mode](docs/justice-wall-dark.png)

## Run it

```bash
npm run install:all
npm run dev
```

- Wall: http://localhost:5174
- API: http://localhost:4000

Ports are 5174/4000 deliberately, so this can run alongside another project on
the usual 5173/3000.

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
server/src/core/      clock.js, refcode.js   <- knows nothing about HTTP or USSD
server/src/store/     memory.js              <- swap for SQLite; routes don't change
server/src/routes/    wall.js                <- web adapter
server/src/realtime/  ws.js                  <- live push
server/src/mock/      engine.js              <- delete when real traffic lands
client/src/           the Justice Wall
```

Planned adapters — `routes/ussd.js`, `routes/sms.js`, `routes/voice.js` — call
the same `core/` functions. USSD stringifies the result into `CON`/`END`; the
web renders it as a countdown.

### Web *and* 2G, not web as a fallback

The ref code is the bridge. A woman at Kayole station dials in from a KaiOS
phone; her brother in Nakuru types `HK-4821` on the site and sees the same
countdown ticking. One case, two channels, one clock — and nobody needed to own
a smartphone for the case to exist.

| Action | USSD | SMS | Voice | Web |
|---|---|---|---|---|
| Start 24h clock | primary | yes | — | yes |
| Check case by ref | yes | yes | — | live |
| Anonymous report | primary | yes | — | yes |
| Reach a paralegal | triggers callback | — | primary | triggers callback |
| Sign petition | yes | yes | — | yes |
| Manage a case | — | accept code | — | primary |
| Justice Wall | — | — | — | only |

## Roadmap

| Slice | Scope |
|---|---|
| 1 ✅ | Justice Wall against mock data |
| 2 | USSD intake — start a clock, real deadline, ref code |
| 3 | SMS escalation ladder **and the "nobody accepted" path** |
| 4 | Voice reverse-dial helpline |
| 5 | Anonymous reports with hash-chained SMS receipts |
| 6 | Petitions with Insights-verified signatures |
| 7 | Airtime rewards for community paralegals |

Slice 3's failure path is scheduled early on purpose. A tool that promises a
lawyer in a detention emergency and quietly fails to produce one is worse than
no tool, so the "no advocate accepted — here is the NLAS/LSK number" branch gets
built before the happy path is polished.

## Privacy

- Anonymous reports store **no MSISDN** — only an HMAC. The reporter follows up
  by ref code; we cannot identify them.
- Report hashes are chained, so a receipt proves a report existed at a point in
  time and that nothing before it was edited after the fact.
- On the public wall, detainee names are reduced to initials. Full names live in
  the paralegal console behind auth.
- No reverse lookup exists in the admin surface. If we claim anonymity, it has
  to be real before we say it out loud.

## Open legal question

Limb (ii) of Article 49(1)(f) is genuinely ambiguous where the 24 hours expires
on a court day but **before** the court opens. Read literally it pushes to the
next court day; read purposively the next sitting is later that same morning.

We take the purposive reading — the one that favours the detainee — and flag it
in [`core/clock.js`](server/src/core/clock.js) rather than burying the
assumption. **This needs an advocate's confirmation before these deadlines are
treated as authoritative.**

Deadlines for other proceedings (appeal windows, notice periods, small-claims
filing) are deliberately **not** implemented. They shouldn't be added without
the same verification.

---

Demo data throughout. No real detainee information is shown.
