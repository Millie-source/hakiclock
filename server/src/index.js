require("dotenv").config();

const http = require("http");
const express = require("express");
const cors = require("cors");

const { router: wallRoutes } = require("./routes/wall");
const { router: ussdRoutes } = require("./routes/ussd");
const { router: smsRoutes } = require("./routes/sms");
const { router: voiceRoutes } = require("./routes/voice");
const store = require("./store/memory");
const paralegals = require("./store/paralegals");
const at = require("./at/client");
const service = require("./core/service");
const ws = require("./realtime/ws");
const mockEngine = require("./mock/engine");

const app = express();
app.use(cors());
app.use(express.json());
// Africa's Talking posts every callback as form-encoded, not JSON.
app.use(express.urlencoded({ extended: false }));

app.get("/health", (_req, res) => res.json({ ok: true, service: "hakiclock", ...channelStatus() }));
app.use("/api", wallRoutes);
app.use("/api", ussdRoutes);
app.use("/api", smsRoutes);
app.use("/api", voiceRoutes);

const server = http.createServer(app);
ws.attach(server);

store.seed();

/**
 * What is actually wired up. Exposed on /health and printed at boot because
 * "the demo worked but no SMS arrived" is a configuration question, and the
 * answer should be one curl away rather than a debugging session.
 */
function channelStatus() {
  const base = process.env.PUBLIC_BASE_URL || "";
  return {
    africastalking: {
      live: at.isLive(),
      username: at.credentials().username,
      shortcode: at.credentials().from || null,
      voiceNumber: at.credentials().voiceFrom || null,
      ussdCode: service.ussdCode(),
      // Reported per channel because they can be on different accounts. During
      // testing SMS sits on sandbox while USSD and Voice stay live, and the
      // only honest answer to "is this thing on?" is one per channel.
      channels: {
        sms: {
          live: at.isLive("sms"),
          account: at.credentials("sms").username,
          senderId: at.credentials("sms").from || null,
        },
        voice: {
          live: at.isLive("voice"),
          account: at.credentials("voice").username,
          from: at.credentials("voice").voiceFrom || null,
        },
      },
    },
    roster: { demo: paralegals.isDemoRoster(), size: paralegals.roster().length },
    callbacks: {
      ussd: `${base}/api/ussd`,
      smsIncoming: `${base}/api/sms/incoming`,
      smsDelivery: `${base}/api/sms/delivery`,
      voice: `${base}/api/voice`,
      voiceEvent: `${base}/api/voice/event`,
    },
  };
}

// The mock feed exists to make the wall look alive before real traffic
// arrives. Once a real API key is present it defaults off, so a live case and
// an invented one can never appear on the same wall without someone having
// explicitly asked for that.
const MOCK = process.env.MOCK_LIVE ? process.env.MOCK_LIVE !== "false" : !at.isLive();
if (MOCK) mockEngine.start();

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  const status = channelStatus();
  console.log(`HakiClock server listening on ${PORT}${MOCK ? " (mock live feed on)" : ""}`);
  console.log(
    at.isLive()
      ? `  Africa's Talking: LIVE as "${status.africastalking.username}"`
      : "  Africa's Talking: SIMULATED — set AT_API_KEY in server/.env to go live"
  );
  console.log(`  USSD code: ${status.africastalking.ussdCode}`);
  const ch = status.africastalking.channels;
  const describe = (c) => (c.live ? `LIVE on "${c.account}"` : `SIMULATED (account "${c.account}")`);
  console.log(`  SMS:   ${describe(ch.sms)}${ch.sms.senderId ? ` as ${ch.sms.senderId}` : ""}`);
  console.log(`  Voice: ${describe(ch.voice)} from ${ch.voice.from || "(set AT_VOICE_NUMBER)"}`);
  if (ch.sms.account !== ch.voice.account) {
    console.log("  NOTE: SMS and Voice are on different accounts — check this is deliberate");
  }
  if (!process.env.PUBLIC_BASE_URL) {
    // AT dials out to us; a relative path is not something it can reach.
    console.log("  PUBLIC_BASE_URL unset — set it to your tunnel URL before mapping callbacks");
  }
  for (const [name, url] of Object.entries(status.callbacks)) {
    console.log(`    ${name.padEnd(12)} ${url || "(set PUBLIC_BASE_URL)"}`);
  }
  if (status.roster.demo) {
    console.log("  Paralegal rota: DEMO numbers — set PARALEGALS before paging anyone real");
  }
});
