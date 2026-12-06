# Ambua Nest Realty — Self-hosted WhatsApp Gateway API

Your own WhatsApp API (Express + [Baileys](https://github.com/WhiskeySockets/Baileys), WhatsApp Web protocol) — **no Meta Cloud API, no per-message fees**.
It connects straight to the Ambua Nest Realty website at `https://ambua-nest-realty.onrender.com`.

| Use | Category | Examples |
|---|---|---|
| **House-hunting clients** (primary) | `house_hunting` | matched house options, viewing details, commitment fee info, availability updates |
| **Property management** | `rent_management` | tenant under-review notices, approved rent receipts, rent reminders |

> ⚠️ Baileys is unofficial. Use a dedicated agency number, keep the human-like delay on, never spam. WhatsApp can ban numbers that send bulk unsolicited messages.

---

## 1. Features

- **Session persistence** — `useMultiFileAuthState` in `SESSION_DIR` (default `./auth_session`). Scan the QR once; survives restarts.
- **Connection stability** — `markOnlineOnConnect: false`, browser `['Ambua Nest Realty','Chrome','1.0.0']`, `syncFullHistory: false`, exponential-backoff auto-reconnect on temporary drops. The session is **only** wiped on `DisconnectReason.loggedOut` (you unlinked from the phone), after which a fresh QR is generated automatically.
- **Smart queue** — every outbound message passes through a FIFO queue with a random **1.5–3.0 s** human-like gap (configurable), 3 retries per message, and waits for the socket if it is reconnecting.
- **Kenyan number normalization** — `07…`, `01…`, `7…`, `1…`, `+254…`, `254…`, `+2540…`, `00254…` → `2547XXXXXXXX@s.whatsapp.net` / `2541XXXXXXXX@s.whatsapp.net`, validated with `sock.onWhatsApp` (cached 6 h). Other international numbers (10–15 digits) are accepted as-is.
- **Per-category counters** — `houseHuntingSent`, `rentManagementSent`, plus failed / queued / received.
- **Message templates** — `{name}`, `{area}`, `{business}`, `{date}` are filled from `clientName` / `plotOrArea`.
- **Webhook forwarder** — inbound replies (`messages.upsert`) are POSTed to `WEBHOOK_URL` with header `x-gateway-secret`; the last 100 are also available at `GET /inbox`.
- **Always-JSON API** protected by `x-api-key`.

---

## 2. Endpoints

All responses are JSON. Protected routes require header `x-api-key: <API_SECRET>` (the `/qr` page also accepts `?key=<API_SECRET>` so you can open it on a phone).

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/` | – | Public health: `ok, connected, connection, qrAvailable, queueSize, sent{houseHuntingSent,rentManagementSent}` |
| GET | `/health` | – | Tiny health check for Render |
| GET | `/status` | ✅ | Full status: connection state, linked number (`me`), QR availability, queue size, stats, last disconnect, uptime |
| GET | `/qr` | ✅ | Mobile-friendly QR page, auto-refreshes until linked. `?format=json` returns the QR as a data URL |
| POST | `/send-message` | ✅ | `{ phone, message, category="house_hunting", clientName?, plotOrArea?, checkNumber=true, waitForSend=true }` |
| POST | `/send-bulk` | ✅ | `{ recipients:[…], message?, category, clientName?, plotOrArea? }` — queued, returns job ids (max 200) |
| GET | `/jobs/:id` | ✅ | Track a queued/bulk job (`queued → sending → sent / failed`) |
| POST | `/check-number` | ✅ | `{ phone }` → is it on WhatsApp? |
| GET | `/inbox?limit=50` | ✅ | Last inbound messages (if you don't use a webhook) |
| POST | `/restart` | ✅ | Reconnect using the saved session |
| POST | `/logout` | ✅ | Log out + clear session (switch to another number), fresh QR follows |

### Responses
```json
// success
{ "ok": true, "messageId": "3EB0A1B2C3D4E5F6", "jobId": "lw9k2-ab12cd", "to": "+254712345678", "jid": "254712345678@s.whatsapp.net", "category": "house_hunting", "clientName": "Jane Wanjiru", "plotOrArea": "Langas", "sentAt": "2026-12-06T09:00:00.000Z" }
// error
{ "ok": false, "error": "WhatsApp is not connected. Open /qr and scan with WhatsApp → Linked Devices." }
```
Status codes: `400` validation · `401` bad/missing key · `404` number not on WhatsApp / job not found · `503` not connected · `500` unexpected.

---

## 3. Deploy on Render (recommended, always-on)

1. Push this folder to a GitHub repo (e.g. `ambua-whatsapp-gateway`). `auth_session/` and `.env` are git-ignored.
2. Render Dashboard → **New → Blueprint** → pick the repo. `render.yaml` creates:
   - Web service `ambua-whatsapp-gateway` (Node 20, `npm start`, health check `/health`)
   - Env vars: `API_SECRET` & `WEBHOOK_SECRET` (auto-generated — copy them from the Environment tab), `SESSION_DIR=/var/data/auth_session`, `WEBHOOK_URL=https://ambua-nest-realty.onrender.com/api/whatsapp/webhook`, `ALLOWED_ORIGINS`, `BUSINESS_NAME`, delays
   - **Persistent disk** `whatsapp-session` mounted at `/var/data/auth_session` (1 GB) so the WhatsApp login survives deploys and restarts.
   > Persistent disks need a paid instance (Starter). On the Free plan the session is lost on every restart and you would have to re-scan the QR.
3. Open `https://<your-service>.onrender.com/qr?key=<API_SECRET>` on any device and scan it (step 5).
4. On the **website's** Render service add env vars:
   `WHATSAPP_GATEWAY_URL=https://<your-service>.onrender.com` and `WHATSAPP_GATEWAY_KEY=<API_SECRET>` (and `WHATSAPP_WEBHOOK_SECRET=<WEBHOOK_SECRET>`). Redeploy. The site's `/api/whatsapp` route proxies to the gateway and the webhook route turns replies into Admin notifications.

---

## 4. Host on a Windows PC (free, PM2 + Cloudflare Tunnel)

Good when the agency laptop is on most of the day.

```powershell
# 1. Install Node.js 20 LTS from https://nodejs.org, then:
git clone https://github.com/<you>/ambua-whatsapp-gateway.git
cd ambua-whatsapp-gateway
npm install
copy .env.example .env     # edit API_SECRET, WEBHOOK_URL, etc.

# 2. Run forever with PM2 (auto-start after reboot)
npm install -g pm2 pm2-windows-startup
pm2-startup install
npm run pm2:start          # pm2 start server.js --name ambua-whatsapp-gateway
pm2 save
pm2 logs ambua-whatsapp-gateway

# 3. Expose it to the internet with Cloudflare Tunnel (free, no port-forwarding)
winget install Cloudflare.cloudflared
cloudflared tunnel login
cloudflared tunnel create ambua-wa
cloudflared tunnel route dns ambua-wa wa.yourdomain.com
# C:\Users\<you>\.cloudflared\config.yml :
#   tunnel: ambua-wa
#   credentials-file: C:\Users\<you>\.cloudflared\<TUNNEL-ID>.json
#   ingress:
#     - hostname: wa.yourdomain.com
#       service: http://localhost:3001
#     - service: http_status:404
cloudflared service install        # runs as a Windows service
```
Quick test without a domain: `cloudflared tunnel --url http://localhost:3001` prints a temporary `https://….trycloudflare.com` URL.
Then set `WHATSAPP_GATEWAY_URL=https://wa.yourdomain.com` on the website.

---

## 5. Link your WhatsApp number (scan `/qr`)

1. Open `https://<gateway>/qr?key=<API_SECRET>` (phone or PC).
2. On the agency phone: **WhatsApp → ⋮ → Linked Devices → Link a Device**.
3. Scan. The page switches to **✅ Linked as +2547…** and `GET /status` shows `"connected": true`.
4. QR codes expire every ~60 s — the page refreshes automatically. To move to another number: `POST /logout`, then scan again.

---

## 6. Example requests

Set once:
```bash
GW=https://ambua-whatsapp-gateway.onrender.com
KEY=your_api_secret
```

### House-hunting client — matched house options
```bash
curl -X POST "$GW/send-message" -H "x-api-key: $KEY" -H "Content-Type: application/json" -d '{
  "phone": "0712345678",
  "category": "house_hunting",
  "clientName": "Jane Wanjiru",
  "plotOrArea": "Langas, Eldoret",
  "message": "Hello {name} 👋 — {business} here.\n\nWe found 2 houses matching your request in {area}:\n\n1️⃣ 2-bedroom, own compound, water & electricity included — KSh 12,000/mo\n2️⃣ 2-bedroom bedsitter-plus, tiled, secure gate — KSh 10,500/mo\n\n📅 Viewing: tomorrow 10:00 AM or 2:00 PM — which suits you?\n💳 Commitment fee: KSh 1,000 (refunded against your first rent if you take the house).\n\nReply 1 or 2 to book a viewing. — Beavon 0722712935"
}'
```

### House-hunting — availability update
```bash
curl -X POST "$GW/send-message" -H "x-api-key: $KEY" -H "Content-Type: application/json" -d '{
  "phone": "+254701234567",
  "category": "house_hunting",
  "clientName": "Kevin",
  "plotOrArea": "Kapsoya",
  "message": "Hi {name}, update on {area}: the 1-bedroom at KSh 8,500 is still AVAILABLE as of {date}. Viewing slots today 4 PM & tomorrow 9 AM. Shall I reserve one for you? — {business}"
}'
```

### Bulk — same template to several house-hunters (queued with human spacing)
```bash
curl -X POST "$GW/send-bulk" -H "x-api-key: $KEY" -H "Content-Type: application/json" -d '{
  "category": "house_hunting",
  "message": "Hello {name}, new houses just opened up in {area} this week 🏠 Reply YES and I will send photos, rent and viewing times. — {business}",
  "recipients": [
    { "phone": "0712345678", "clientName": "Jane", "plotOrArea": "Langas" },
    { "phone": "0723456789", "clientName": "Peter", "plotOrArea": "Kapsoya" },
    { "phone": "+254734567890", "clientName": "Amina", "plotOrArea": "Elgon View" }
  ]
}'
# → { "ok": true, "queued": 3, "skipped": [], "jobs": [{ "jobId": "…", "to": "+254712345678" }, …], "estimatedSeconds": 7 }
curl "$GW/jobs/<jobId>" -H "x-api-key: $KEY"
```

### Property management — tenant under review (two-stage approval)
```bash
curl -X POST "$GW/send-message" -H "x-api-key: $KEY" -H "Content-Type: application/json" -d '{
  "phone": "0745678901",
  "category": "rent_management",
  "clientName": "Chebet Korir",
  "plotOrArea": "Benom Kokwas",
  "message": "Hello {name}, we received your payment of KSh 25,000 for House 4, {area} (code QK9Z2S4T6U). It is UNDER REVIEW by Admin — you will receive a stamped receipt once approved. — {business}"
}'
```

### Property management — approved rent receipt
```bash
curl -X POST "$GW/send-message" -H "x-api-key: $KEY" -H "Content-Type: application/json" -d '{
  "phone": "0745678901",
  "category": "rent_management",
  "clientName": "Chebet Korir",
  "plotOrArea": "Benom Kokwas",
  "message": "✅ APPROVED — Official receipt ANR-2026-1003\nTenant: {name} • House 4 • {area}\nMonth: Dec 2026 • Paid: KSh 25,000 • Balance: KSh 0\nStamped by {business}, Eldoret. Thank you!"
}'
```

### Property management — rent reminder
```bash
curl -X POST "$GW/send-message" -H "x-api-key: $KEY" -H "Content-Type: application/json" -d '{
  "phone": "0756789012",
  "category": "rent_management",
  "clientName": "David Mwangi",
  "plotOrArea": "Benom Suffron",
  "message": "⏰ Rent reminder — {name}, House B2, {area}: KSh 31,600 due 20 Dec (rent + water + electricity). Pay via HFCB Paybill 100400, Account: Benom. Late payment attracts the agreed penalty. — {business} 0722712935"
}'
```

### Status / logout
```bash
curl "$GW/status" -H "x-api-key: $KEY"
curl -X POST "$GW/logout" -H "x-api-key: $KEY"
```

---

## 7. Call it from the website (Node / Next.js)

```ts
// server-side only — keep the key out of the browser
const res = await fetch(`${process.env.WHATSAPP_GATEWAY_URL}/send-message`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-api-key": process.env.WHATSAPP_GATEWAY_KEY! },
  body: JSON.stringify({ phone: "0712345678", category: "house_hunting", clientName: "Jane", plotOrArea: "Langas", message: "Hello {name} …" }),
});
const text = await res.text();                 // never res.json() blindly
const data = text ? JSON.parse(text) : {};
if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
```
The Ambua Nest Realty site ships this as `POST /api/whatsapp` (proxy) and `POST /api/whatsapp/webhook` (inbound replies → Admin 🔔 notifications).

### Webhook payload (inbound replies)
```json
{ "event": "message", "business": "Ambua Nest Realty", "id": "3EB0…", "from": "254712345678@s.whatsapp.net", "phone": "+254712345678", "name": "Jane", "text": "1 — tomorrow 10 AM works", "isGroup": false, "groupJid": null, "timestamp": "2026-12-06T09:05:00.000Z", "hasMedia": false }
```
Header `x-gateway-secret: <WEBHOOK_SECRET>` — verify it on your side.

---

## 8. Troubleshooting

| Symptom | Fix |
|---|---|
| `405 Connection Failure` / no QR | Server uses `fetchLatestWaWebVersion()` automatically; restart the service (`POST /restart`) |
| `428 Connection Terminated` right after handshake | Already mitigated with `syncFullHistory: false`; stay on Baileys **6.7.24** (pinned) |
| Re-scanning QR after every deploy | Attach the persistent disk (`SESSION_DIR=/var/data/auth_session`) — Starter plan on Render |
| `503 WhatsApp is not connected` | Open `/qr?key=…` and scan; check `/status.lastDisconnect` |
| `401 Unauthorized` | Send `x-api-key` header (or `?key=` for `/qr`) equal to `API_SECRET` |
| Number shows "not registered on WhatsApp" | Confirm the client uses WhatsApp on that SIM; pass `"checkNumber": false` to skip the check |
| Free-tier host sleeps | Set `SELF_PING_URL` to the public URL; the server pings itself every 10 min |

Scripts: `npm start` · `npm run dev` · `npm run pm2:start` · `npm run status` · `npm run logout`
