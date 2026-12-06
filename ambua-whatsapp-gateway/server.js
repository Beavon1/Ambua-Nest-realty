/**
 * Ambua Nest Realty — Self-hosted WhatsApp Gateway API
 * ----------------------------------------------------
 * Express + @whiskeysockets/baileys (WhatsApp Web protocol). No Meta Cloud API.
 *
 * Primary use : house-hunting clients (matched house options, viewing details,
 *               commitment fee info, availability updates)
 * Secondary   : property management (under-review notices, approved receipts, rent reminders)
 *
 * Env:
 *   PORT              default 3001
 *   API_SECRET        required — sent by clients as header `x-api-key` (or ?key= for the /qr page)
 *   SESSION_DIR       default ./auth_session  (Render: /var/data/auth_session on a persistent disk)
 *   WEBHOOK_URL       optional — incoming replies are POSTed here as JSON
 *   WEBHOOK_SECRET    optional — sent as header `x-gateway-secret` (defaults to API_SECRET)
 *   ALLOWED_ORIGINS   optional — comma-separated CORS origins (default: the Ambua Nest Realty site)
 *   BUSINESS_NAME     optional — default "Ambua Nest Realty"
 *   MIN_DELAY_MS / MAX_DELAY_MS   human-like spacing between sends (default 1500–3000)
 *   SELF_PING_URL     optional — public URL of this service; pinged every 10 min to stay awake
 */

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const pino = require("pino");
const QRCode = require("qrcode");
const { Boom } = require("@hapi/boom");
const baileys = require("@whiskeysockets/baileys");

const makeWASocket = baileys.default || baileys.makeWASocket;
const { useMultiFileAuthState, DisconnectReason, makeCacheableSignalKeyStore } = baileys;
// fetchLatestWaWebVersion reads web.whatsapp.com directly and avoids 405 "outdated version" pairing failures.
const fetchWaVersion = baileys.fetchLatestWaWebVersion || baileys.fetchLatestBaileysVersion;

/* ------------------------------------------------------------------ config */
const PORT = Number(process.env.PORT) || 3001;
const API_SECRET = (process.env.API_SECRET || "").trim();
const SESSION_DIR = path.resolve(process.env.SESSION_DIR || "./auth_session");
const WEBHOOK_URL = (process.env.WEBHOOK_URL || "").trim();
const WEBHOOK_SECRET = (process.env.WEBHOOK_SECRET || API_SECRET).trim();
const BUSINESS_NAME = process.env.BUSINESS_NAME || "Ambua Nest Realty";
const MIN_DELAY_MS = Math.max(500, Number(process.env.MIN_DELAY_MS) || 1500);
const MAX_DELAY_MS = Math.max(MIN_DELAY_MS, Number(process.env.MAX_DELAY_MS) || 3000);
const SELF_PING_URL = (process.env.SELF_PING_URL || "").trim();
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "https://ambua-nest-realty.onrender.com")
  .split(",").map(s => s.trim()).filter(Boolean);

const CATEGORIES = ["house_hunting", "rent_management"];
const logger = pino({ level: process.env.LOG_LEVEL || "silent" });

/* ------------------------------------------------------------------ state */
const state = {
  sock: null,
  connection: "close",          // "close" | "connecting" | "open"
  qr: null,                     // raw QR string
  qrDataUrl: null,              // data:image/png;base64,...
  qrGeneratedAt: null,
  me: null,                     // { id, name }
  startedAt: new Date().toISOString(),
  connectedAt: null,
  lastDisconnect: null,         // { code, reason, at }
  reconnectAttempts: 0,
  reconnectTimer: null,
  starting: false,
  stats: {
    houseHuntingSent: 0,
    rentManagementSent: 0,
    failed: 0,
    queuedTotal: 0,
    received: 0,
    webhookDelivered: 0,
    webhookFailed: 0,
  },
};

const queue = [];                 // outbound jobs
const jobs = new Map();           // jobId -> job (last 500)
const inbox = [];                 // last 100 inbound messages
const waCheckCache = new Map();   // jid -> { exists, jid, at }
let processing = false;

/* ------------------------------------------------------------------ helpers */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const randomDelay = () => MIN_DELAY_MS + Math.floor(Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS + 1));
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const nowIso = () => new Date().toISOString();

/**
 * Normalize Kenyan numbers to WhatsApp JIDs.
 *  07XXXXXXXX / 01XXXXXXXX / 7XXXXXXXX / 1XXXXXXXX / +2547... / 2547... / +2540712... → 2547XXXXXXXX@s.whatsapp.net
 * Other international numbers (10–15 digits, no leading 0) are accepted as-is.
 */
function normalizePhone(input) {
  if (input === undefined || input === null) return null;
  let digits = String(input).replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) digits = digits.slice(2);                 // 00254...
  if (digits.startsWith("2540") && digits.length === 13) digits = "254" + digits.slice(4); // +2540712...
  if (digits.startsWith("0") && digits.length === 10) digits = "254" + digits.slice(1);    // 07.. / 01..
  if ((digits.startsWith("7") || digits.startsWith("1")) && digits.length === 9) digits = "254" + digits; // 7.. / 1..
  if (digits.startsWith("254")) {
    if (!/^254[17]\d{8}$/.test(digits)) return null;                      // Kenyan mobile must be 2547.. or 2541..
  } else if (!/^\d{10,15}$/.test(digits)) {
    return null;
  }
  return { digits, e164: `+${digits}`, jid: `${digits}@s.whatsapp.net` };
}

function renderTemplate(text, vars) {
  return String(text || "").replace(/\{(\w+)\}/g, (m, k) => {
    const map = {
      name: vars.clientName, clientName: vars.clientName,
      area: vars.plotOrArea, plotOrArea: vars.plotOrArea, plot: vars.plotOrArea,
      business: BUSINESS_NAME, date: new Date().toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" }),
    };
    return map[k] !== undefined && map[k] !== null && map[k] !== "" ? String(map[k]) : m;
  });
}

function connected() {
  return state.connection === "open" && !!state.sock;
}

/** Check that a JID is registered on WhatsApp (cached 6h). */
async function isOnWhatsApp(jid) {
  const cached = waCheckCache.get(jid);
  if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) return cached;
  if (!connected()) return { exists: null, jid, at: Date.now() }; // unknown
  try {
    const res = await state.sock.onWhatsApp(jid);
    const hit = Array.isArray(res) ? res[0] : res;
    const out = { exists: !!(hit && hit.exists), jid: (hit && hit.jid) || jid, at: Date.now() };
    waCheckCache.set(jid, out);
    return out;
  } catch (err) {
    logger.warn({ err }, "onWhatsApp check failed");
    return { exists: null, jid, at: Date.now() };
  }
}

/* ------------------------------------------------------------------ queue */
function enqueue({ jid, e164, message, category, clientName, plotOrArea, meta }) {
  const job = {
    id: newId(), jid, to: e164, message, category, clientName: clientName || "", plotOrArea: plotOrArea || "",
    meta: meta || null, status: "queued", attempts: 0, createdAt: nowIso(), sentAt: null, messageId: null, error: null,
    _resolve: null, _reject: null,
  };
  job.promise = new Promise((resolve, reject) => { job._resolve = resolve; job._reject = reject; });
  queue.push(job);
  jobs.set(job.id, job);
  if (jobs.size > 500) jobs.delete(jobs.keys().next().value);
  state.stats.queuedTotal++;
  processQueue();
  return job;
}

async function processQueue() {
  if (processing) return;
  processing = true;
  try {
    while (queue.length) {
      if (!connected()) { await sleep(2000); continue; }      // wait for the socket; jobs stay queued
      const job = queue[0];
      job.status = "sending";
      job.attempts++;
      try {
        const sent = await state.sock.sendMessage(job.jid, { text: job.message });
        job.status = "sent";
        job.sentAt = nowIso();
        job.messageId = (sent && sent.key && sent.key.id) || null;
        if (job.category === "rent_management") state.stats.rentManagementSent++;
        else state.stats.houseHuntingSent++;
        queue.shift();
        job._resolve(job);
      } catch (err) {
        job.error = err && err.message ? err.message : String(err);
        if (job.attempts >= 3) {
          job.status = "failed";
          state.stats.failed++;
          queue.shift();
          job._reject(new Error(job.error));
        } else {
          job.status = "retrying";
          await sleep(3000);
          continue; // retry same job without the human delay
        }
      }
      await sleep(randomDelay()); // human-like spacing (1.5–3.0 s by default)
    }
  } finally {
    processing = false;
  }
}

/* ------------------------------------------------------------------ webhook */
async function forwardToWebhook(payload) {
  if (!WEBHOOK_URL) return;
  try {
    const res = await fetch(WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-gateway-secret": WEBHOOK_SECRET, "x-api-key": WEBHOOK_SECRET },
      body: JSON.stringify(payload),
    });
    if (res.ok) state.stats.webhookDelivered++; else state.stats.webhookFailed++;
  } catch (err) {
    state.stats.webhookFailed++;
    logger.warn({ err }, "webhook delivery failed");
  }
}

function extractText(msg) {
  const m = msg.message || {};
  return (
    m.conversation ||
    (m.extendedTextMessage && m.extendedTextMessage.text) ||
    (m.imageMessage && m.imageMessage.caption) ||
    (m.videoMessage && m.videoMessage.caption) ||
    (m.documentMessage && m.documentMessage.caption) ||
    (m.buttonsResponseMessage && m.buttonsResponseMessage.selectedDisplayText) ||
    (m.listResponseMessage && m.listResponseMessage.title) ||
    (m.templateButtonReplyMessage && m.templateButtonReplyMessage.selectedDisplayText) ||
    ""
  );
}

/* ------------------------------------------------------------------ WhatsApp socket */
function clearSession() {
  try { fs.rmSync(SESSION_DIR, { recursive: true, force: true }); } catch (e) { logger.warn({ e }, "clearSession failed"); }
  state.me = null; state.qr = null; state.qrDataUrl = null; state.qrGeneratedAt = null;
  waCheckCache.clear();
}

function scheduleReconnect(reasonLabel) {
  if (state.reconnectTimer) return;
  state.reconnectAttempts++;
  const delay = Math.min(30000, 1000 * Math.pow(2, Math.min(state.reconnectAttempts, 5))); // 2s..30s backoff
  console.log(`[wa] reconnecting in ${Math.round(delay / 1000)}s (attempt ${state.reconnectAttempts}) — ${reasonLabel}`);
  state.reconnectTimer = setTimeout(() => { state.reconnectTimer = null; startSocket().catch(err => console.error("[wa] restart failed:", err.message)); }, delay);
}

async function startSocket() {
  if (state.starting) return;
  state.starting = true;
  try {
    fs.mkdirSync(SESSION_DIR, { recursive: true });
    const { state: authState, saveCreds } = await useMultiFileAuthState(SESSION_DIR);

    let version;
    try { ({ version } = await fetchWaVersion()); } catch { version = undefined; }

    // Tear down any previous socket quietly
    if (state.sock) { try { state.sock.ev.removeAllListeners(); state.sock.end(undefined); } catch {} }

    state.connection = "connecting";
    const sock = makeWASocket({
      version,
      logger,
      printQRInTerminal: false,
      auth: { creds: authState.creds, keys: makeCacheableSignalKeyStore(authState.keys, logger) },
      browser: ["Ambua Nest Realty", "Chrome", "1.0.0"],
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
      connectTimeoutMs: 60000,
      defaultQueryTimeoutMs: 60000,
      keepAliveIntervalMs: 20000,
      retryRequestDelayMs: 500,
      emitOwnEvents: false,
      getMessage: async () => undefined,
    });
    state.sock = sock;

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        state.qr = qr;
        state.qrGeneratedAt = nowIso();
        try { state.qrDataUrl = await QRCode.toDataURL(qr, { margin: 1, width: 360 }); } catch { state.qrDataUrl = null; }
        console.log("[wa] QR ready — open /qr?key=YOUR_API_SECRET and scan with WhatsApp → Linked Devices");
      }

      if (connection === "connecting") state.connection = "connecting";

      if (connection === "open") {
        state.connection = "open";
        state.connectedAt = nowIso();
        state.reconnectAttempts = 0;
        state.qr = null; state.qrDataUrl = null; state.qrGeneratedAt = null;
        const user = sock.user || {};
        state.me = { id: user.id || null, name: user.name || user.verifiedName || null, phone: user.id ? "+" + String(user.id).split(":")[0].split("@")[0] : null };
        console.log(`[wa] ✅ connected as ${state.me.phone || state.me.id}`);
        processQueue();
      }

      if (connection === "close") {
        state.connection = "close";
        const boom = new Boom(lastDisconnect && lastDisconnect.error);
        const code = boom && boom.output ? boom.output.statusCode : undefined;
        const reasonName = Object.keys(DisconnectReason).find(k => DisconnectReason[k] === code) || "unknown";
        state.lastDisconnect = { code, reason: reasonName, at: nowIso() };

        if (code === DisconnectReason.loggedOut) {
          console.log("[wa] logged out from phone — clearing session, a fresh QR will be generated");
          clearSession();
          setTimeout(() => startSocket().catch(e => console.error("[wa] restart after logout failed:", e.message)), 1500);
          return;
        }
        // Temporary drops (restartRequired, connectionLost, timedOut, connectionClosed, 515, 428, etc.) → reconnect, keep session
        scheduleReconnect(`${code || "?"} ${reasonName}`);
      }
    });

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify") return;
      for (const msg of messages) {
        try {
          if (!msg.message || msg.key.fromMe) continue;
          const remoteJid = msg.key.remoteJid || "";
          if (remoteJid === "status@broadcast") continue;
          const isGroup = remoteJid.endsWith("@g.us");
          const senderJid = isGroup ? (msg.key.participant || remoteJid) : remoteJid;
          const text = extractText(msg);
          const item = {
            id: msg.key.id,
            from: senderJid,
            phone: "+" + senderJid.split("@")[0].split(":")[0],
            name: msg.pushName || "",
            text,
            isGroup,
            groupJid: isGroup ? remoteJid : null,
            timestamp: msg.messageTimestamp ? new Date(Number(msg.messageTimestamp) * 1000).toISOString() : nowIso(),
            hasMedia: !!(msg.message.imageMessage || msg.message.videoMessage || msg.message.audioMessage || msg.message.documentMessage),
          };
          state.stats.received++;
          inbox.unshift(item);
          if (inbox.length > 100) inbox.pop();
          forwardToWebhook({ event: "message", business: BUSINESS_NAME, ...item });
        } catch (err) {
          logger.warn({ err }, "inbound handling failed");
        }
      }
    });
  } finally {
    state.starting = false;
  }
}

/* ------------------------------------------------------------------ express */
const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "1mb" }));
app.use(cors({
  origin(origin, cb) { if (!origin || ALLOWED_ORIGINS.includes("*") || ALLOWED_ORIGINS.includes(origin)) return cb(null, true); return cb(null, false); },
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type", "x-api-key"],
}));

function requireKey(req, res, next) {
  if (!API_SECRET) return res.status(500).json({ ok: false, error: "API_SECRET is not set on the gateway server" });
  const key = req.get("x-api-key") || req.query.key;
  if (!key || key !== API_SECRET) return res.status(401).json({ ok: false, error: "Unauthorized: missing or invalid x-api-key" });
  next();
}

function statusPayload() {
  return {
    ok: true,
    service: "ambua-whatsapp-gateway",
    business: BUSINESS_NAME,
    connected: connected(),
    connection: state.connection,
    me: state.me,
    qrAvailable: !!state.qrDataUrl && !connected(),
    qrGeneratedAt: state.qrGeneratedAt,
    queueSize: queue.length,
    sent: { houseHuntingSent: state.stats.houseHuntingSent, rentManagementSent: state.stats.rentManagementSent, total: state.stats.houseHuntingSent + state.stats.rentManagementSent },
    stats: state.stats,
    lastDisconnect: state.lastDisconnect,
    reconnectAttempts: state.reconnectAttempts,
    webhookConfigured: !!WEBHOOK_URL,
    sessionDir: SESSION_DIR,
    delayMs: { min: MIN_DELAY_MS, max: MAX_DELAY_MS },
    startedAt: state.startedAt,
    connectedAt: state.connectedAt,
    uptimeSec: Math.round(process.uptime()),
    time: nowIso(),
  };
}

// Public lightweight health (no secrets) — used by Render health checks & keep-alive pings
app.get("/", (req, res) => {
  const s = statusPayload();
  res.json({ ok: true, service: s.service, business: s.business, connected: s.connected, connection: s.connection, qrAvailable: s.qrAvailable, queueSize: s.queueSize, sent: s.sent, uptimeSec: s.uptimeSec, time: s.time });
});
app.get("/health", (req, res) => res.json({ ok: true, connected: connected(), time: nowIso() }));

app.get("/status", requireKey, (req, res) => res.json(statusPayload()));

/* ---- QR page (mobile friendly, auto-refresh) ---- */
app.get("/qr", requireKey, (req, res) => {
  if (req.query.format === "json") {
    return res.json({ ok: true, connected: connected(), connection: state.connection, me: state.me, qrAvailable: !!state.qrDataUrl && !connected(), qrDataUrl: connected() ? null : state.qrDataUrl, qrGeneratedAt: state.qrGeneratedAt });
  }
  const key = encodeURIComponent(req.get("x-api-key") || req.query.key || "");
  res.type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${BUSINESS_NAME} — Link WhatsApp</title>
<style>
 body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#0F3D2E;color:#fff;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:16px}
 .card{background:#fff;color:#0f172a;border-radius:24px;max-width:420px;width:100%;padding:24px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.35)}
 h1{font-size:18px;margin:0 0 4px}.sub{font-size:12px;color:#64748b;margin:0 0 16px}
 img{width:100%;max-width:320px;border-radius:16px;border:6px solid #0F3D2E;background:#fff}
 .pill{display:inline-block;font-size:12px;font-weight:800;padding:6px 12px;border-radius:999px;margin:12px 0}
 .wait{background:#fef3c7;color:#92400e}.ok{background:#d1fae5;color:#065f46}.err{background:#fee2e2;color:#991b1b}
 ol{text-align:left;font-size:13px;color:#334155;padding-left:20px;line-height:1.6}
 .foot{font-size:11px;color:#94a3b8;margin-top:12px}
 button{background:#0F3D2E;color:#fff;border:0;border-radius:12px;padding:10px 16px;font-weight:800;cursor:pointer}
</style></head><body>
<div class="card">
  <h1>${BUSINESS_NAME} — WhatsApp Gateway</h1>
  <p class="sub">Link this server as a device on your WhatsApp number</p>
  <div id="qrwrap"><div id="qrbox" class="pill wait">Waiting for QR code…</div></div>
  <ol>
    <li>Open <b>WhatsApp</b> on the agency phone</li>
    <li>Tap <b>⋮ Menu → Linked Devices → Link a Device</b></li>
    <li>Scan the code above. The page refreshes automatically.</li>
  </ol>
  <div id="meta" class="foot"></div>
  <div class="foot">QR codes expire every ~60 s — a new one appears automatically.</div>
</div>
<script>
 const key=${JSON.stringify(decodeURIComponent(key))};
 let lastQr="";
 async function tick(){
   try{
     const r=await fetch('/qr?format=json&key='+encodeURIComponent(key),{cache:'no-store'});
     const j=await r.json();
     const w=document.getElementById('qrwrap'), m=document.getElementById('meta');
     if(j.connected){
       w.innerHTML='<div class="pill ok">✅ Linked as '+((j.me&&(j.me.phone||j.me.name))||'this number')+'</div><p class="sub">You can close this page. Messages will now send from this number.</p>';
       m.textContent='Connected '+new Date().toLocaleTimeString();
       return; // stop polling
     }
     if(j.qrDataUrl){
       if(j.qrDataUrl!==lastQr){ lastQr=j.qrDataUrl; w.innerHTML='<img alt="WhatsApp QR" src="'+j.qrDataUrl+'"/>'; }
       m.textContent='QR generated '+(j.qrGeneratedAt?new Date(j.qrGeneratedAt).toLocaleTimeString():'');
     } else {
       w.innerHTML='<div class="pill wait">'+(j.connection==='connecting'?'Connecting to WhatsApp…':'Waiting for QR code…')+'</div>';
     }
   }catch(e){
     document.getElementById('qrwrap').innerHTML='<div class="pill err">Cannot reach gateway — retrying…</div>';
   }
   setTimeout(tick,2500);
 }
 tick();
</script></body></html>`);
});

/* ---- validation ---- */
function validateCategory(c) {
  const cat = String(c || "house_hunting").toLowerCase().trim();
  return CATEGORIES.includes(cat) ? cat : null;
}

/* ---- POST /send-message ---- */
app.post("/send-message", requireKey, async (req, res) => {
  try {
    const { phone, message, clientName, plotOrArea, checkNumber = true, waitForSend = true, meta } = req.body || {};
    const category = validateCategory(req.body && req.body.category);
    if (!category) return res.status(400).json({ ok: false, error: `category must be one of: ${CATEGORIES.join(", ")}` });
    if (!phone) return res.status(400).json({ ok: false, error: "phone is required" });
    if (!message || !String(message).trim()) return res.status(400).json({ ok: false, error: "message is required" });

    const norm = normalizePhone(phone);
    if (!norm) return res.status(400).json({ ok: false, error: `Invalid phone number: ${phone}. Use 07XXXXXXXX, 01XXXXXXXX, 7XXXXXXXX, +2547XXXXXXXX or 2547XXXXXXXX.` });
    if (!connected()) return res.status(503).json({ ok: false, error: "WhatsApp is not connected. Open /qr and scan with WhatsApp → Linked Devices.", connection: state.connection, qrAvailable: !!state.qrDataUrl });

    let jid = norm.jid;
    if (checkNumber) {
      const chk = await isOnWhatsApp(norm.jid);
      if (chk.exists === false) return res.status(404).json({ ok: false, error: `${norm.e164} is not registered on WhatsApp`, to: norm.e164 });
      if (chk.jid) jid = chk.jid;
    }

    const text = renderTemplate(message, { clientName, plotOrArea });
    const job = enqueue({ jid, e164: norm.e164, message: text, category, clientName, plotOrArea, meta });

    if (!waitForSend) return res.status(202).json({ ok: true, queued: true, jobId: job.id, to: norm.e164, category, queueSize: queue.length });

    const done = await Promise.race([job.promise, sleep(90000).then(() => { throw new Error("Timed out waiting for the queue — check GET /jobs/" + job.id); })]);
    return res.json({ ok: true, messageId: done.messageId, jobId: job.id, to: norm.e164, jid, category, clientName: clientName || null, plotOrArea: plotOrArea || null, sentAt: done.sentAt });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err && err.message ? err.message : "Failed to send message" });
  }
});

/* ---- POST /send-bulk ---- */
app.post("/send-bulk", requireKey, async (req, res) => {
  try {
    const { recipients, message, clientName, plotOrArea, checkNumber = true, meta } = req.body || {};
    const category = validateCategory(req.body && req.body.category);
    if (!category) return res.status(400).json({ ok: false, error: `category must be one of: ${CATEGORIES.join(", ")}` });
    if (!Array.isArray(recipients) || !recipients.length) return res.status(400).json({ ok: false, error: "recipients must be a non-empty array of phone strings or { phone, message?, clientName?, plotOrArea? } objects" });
    if (recipients.length > 200) return res.status(400).json({ ok: false, error: "Max 200 recipients per bulk request" });
    if (!connected()) return res.status(503).json({ ok: false, error: "WhatsApp is not connected. Open /qr and scan with WhatsApp → Linked Devices.", connection: state.connection });

    const queued = [];
    const skipped = [];
    const seen = new Set();
    for (const r of recipients) {
      const item = typeof r === "string" ? { phone: r } : (r || {});
      const norm = normalizePhone(item.phone);
      if (!norm) { skipped.push({ phone: item.phone, reason: "invalid phone" }); continue; }
      if (seen.has(norm.jid)) { skipped.push({ phone: item.phone, reason: "duplicate" }); continue; }
      seen.add(norm.jid);
      const body = item.message || message;
      if (!body || !String(body).trim()) { skipped.push({ phone: norm.e164, reason: "no message" }); continue; }
      let jid = norm.jid;
      if (checkNumber) {
        const chk = await isOnWhatsApp(norm.jid);
        if (chk.exists === false) { skipped.push({ phone: norm.e164, reason: "not on WhatsApp" }); continue; }
        if (chk.jid) jid = chk.jid;
      }
      const vars = { clientName: item.clientName || clientName, plotOrArea: item.plotOrArea || plotOrArea };
      const job = enqueue({ jid, e164: norm.e164, message: renderTemplate(body, vars), category, clientName: vars.clientName, plotOrArea: vars.plotOrArea, meta: item.meta || meta });
      queued.push({ jobId: job.id, to: norm.e164, clientName: vars.clientName || null });
    }
    const estSeconds = Math.round(queued.length * ((MIN_DELAY_MS + MAX_DELAY_MS) / 2) / 1000);
    return res.status(202).json({ ok: true, category, queued: queued.length, skipped, jobs: queued, queueSize: queue.length, estimatedSeconds: estSeconds, trackUrl: "/jobs/:jobId" });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err && err.message ? err.message : "Bulk send failed" });
  }
});

/* ---- GET /jobs/:id ---- */
app.get("/jobs/:id", requireKey, (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ ok: false, error: "Job not found (only the last 500 jobs are kept in memory)" });
  const { _resolve, _reject, promise, ...safe } = job;
  res.json({ ok: true, job: safe });
});

/* ---- GET /inbox — last 100 inbound messages (handy without a webhook) ---- */
app.get("/inbox", requireKey, (req, res) => {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  res.json({ ok: true, count: inbox.length, messages: inbox.slice(0, limit) });
});

/* ---- POST /check-number ---- */
app.post("/check-number", requireKey, async (req, res) => {
  const norm = normalizePhone(req.body && req.body.phone);
  if (!norm) return res.status(400).json({ ok: false, error: "Invalid phone number" });
  if (!connected()) return res.status(503).json({ ok: false, error: "WhatsApp is not connected" });
  const chk = await isOnWhatsApp(norm.jid);
  res.json({ ok: true, phone: norm.e164, jid: chk.jid || norm.jid, onWhatsApp: chk.exists });
});

/* ---- POST /logout ---- */
app.post("/logout", requireKey, async (req, res) => {
  try {
    const sock = state.sock;
    if (sock && connected()) {
      try { await sock.logout(); } catch (e) { logger.warn({ e }, "logout() failed, clearing session anyway"); }
    }
    // loggedOut handler normally restarts; make sure the session is gone and a fresh QR will come either way
    clearSession();
    state.connection = "close";
    setTimeout(() => startSocket().catch(e => console.error("[wa] restart after /logout failed:", e.message)), 1500);
    res.json({ ok: true, message: "Logged out and session cleared. Open /qr to link a new number.", qrUrl: "/qr?key=YOUR_API_SECRET" });
  } catch (err) {
    res.status(500).json({ ok: false, error: err && err.message ? err.message : "Logout failed" });
  }
});

/* ---- POST /restart — reconnect without clearing the session ---- */
app.post("/restart", requireKey, async (req, res) => {
  try { if (state.sock) { try { state.sock.end(undefined); } catch {} } } catch {}
  state.connection = "close";
  setTimeout(() => startSocket().catch(e => console.error("[wa] manual restart failed:", e.message)), 500);
  res.json({ ok: true, message: "Reconnecting with the saved session…" });
});

/* ---- 404 + error handlers (always JSON) ---- */
app.use((req, res) => res.status(404).json({ ok: false, error: `No route ${req.method} ${req.path}` }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && err.type === "entity.parse.failed") return res.status(400).json({ ok: false, error: "Request body is not valid JSON" });
  res.status(err && err.status ? err.status : 500).json({ ok: false, error: err && err.message ? err.message : "Internal error" });
});

/* ------------------------------------------------------------------ boot */
app.listen(PORT, () => {
  console.log(`\n${BUSINESS_NAME} — WhatsApp Gateway listening on :${PORT}`);
  console.log(`  session dir : ${SESSION_DIR}`);
  console.log(`  api secret  : ${API_SECRET ? "set" : "⚠️ NOT SET — set API_SECRET in .env"}`);
  console.log(`  webhook     : ${WEBHOOK_URL || "(none)"}`);
  console.log(`  QR page     : http://localhost:${PORT}/qr?key=${API_SECRET ? "<API_SECRET>" : ""}\n`);
  startSocket().catch(err => console.error("[wa] initial start failed:", err.message));
});

if (SELF_PING_URL) {
  setInterval(() => { fetch(SELF_PING_URL).catch(() => {}); }, 10 * 60 * 1000);
}

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    console.log(`\n[wa] ${sig} received — closing socket (session kept)`);
    try { if (state.sock) state.sock.end(undefined); } catch {}
    setTimeout(() => process.exit(0), 300);
  });
}
process.on("unhandledRejection", err => console.error("[unhandledRejection]", err && err.message ? err.message : err));
process.on("uncaughtException", err => console.error("[uncaughtException]", err && err.message ? err.message : err));
