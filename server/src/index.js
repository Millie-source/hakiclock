require("dotenv").config();

const http = require("http");
const express = require("express");
const cors = require("cors");

const wallRoutes = require("./routes/wall");
const store = require("./store/memory");
const ws = require("./realtime/ws");
const mockEngine = require("./mock/engine");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.get("/health", (_req, res) => res.json({ ok: true, service: "hakiclock" }));
app.use("/api", wallRoutes);

const server = http.createServer(app);
ws.attach(server);

store.seed();

// Slice 1 is the Justice Wall against mock data; the engine only runs when the
// wall has no real USSD traffic behind it yet.
const MOCK = process.env.MOCK_LIVE !== "false";
if (MOCK) mockEngine.start();

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`HakiClock server listening on ${PORT}${MOCK ? " (mock live feed on)" : ""}`);
});
