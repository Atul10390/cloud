# Verification Record — Migration to Vercel + Render

**Status:** Fully Implemented & Locally Verified  
**Date:** November 2026  
**Architecture:** Option B (Vercel Frontend + Render Backend + Render PostgreSQL)

---

## 1. Architecture Evaluation Summary

| Architecture Option | Evaluation Result | Verdict |
| :--- | :--- | :--- |
| **Option A: Pure Vercel Serverless** | Serverless functions cannot hold persistent WebSocket connections. Would require 3rd-party real-time pub/sub (Pusher/Ably) plus external database (Neon/Supabase), breaking protocol simplicity and imposing vendor-specific free-tier limits. | **Rejected** |
| **Option B: Vercel + Render** | React/Vite SPA hosted on Vercel Edge CDN. Node.js backend hosted on Render Web Service with native WebSockets (`ws`). Render managed PostgreSQL for persistent board storage. Clean, standard-compliant, zero external lock-in. | **Selected & Implemented** |

---

## 2. Automated Test Results

Total Automated Tests: **25 Passed, 0 Failed**

```
✔ board IDs and malformed JSON are rejected (1.9ms)
✔ strokes validate boundaries, types and payload size (1.8ms)
✔ concurrent updates preserve existing elements; retries deduplicate (1.9ms)
✔ clear changes epoch and prevents delayed strokes resurrecting content (0.8ms)
✔ board size limit returns useful error (2.2ms)
✔ Unicode snapshots fit frame limits and reassemble out of order (3.3ms)
✔ interleaved snapshots remain independent (1.1ms)
✔ health check returns 200 and valid JSON (66.0ms)
✔ WebSocket rejects missing or malformed boardId (55.9ms)
✔ WebSocket sync loads initial board snapshot (19.7ms)
✔ draw persists, broadcasts to peers in the same room, and ACKs sender (18.2ms)
✔ room isolation ensures drawing in room A does not bleed into room B (232.2ms)
✔ database failure never sends a success ACK (230.5ms)
✔ rowToBoard maps SQL columns to domain board attributes correctly (2.4ms)
✔ in-memory store mode works cleanly without database pool for unit testing (8.7ms)
✔ PostgreSQL pool store executes parameterized queries and transactions (1.0ms)
✔ database outages propagate instead of returning fabricated data (1.3ms)
✔ summary reads secret server-side and sends persisted notes and PNG to Gemini (51.0ms)
✔ summary rejects unexpected origins and invalid payloads (2.7ms)
✔ empty boards skip Gemini calls (0.7ms)
✔ Gemini errors and missing output produce useful failures (91.9ms)
✔ raster produces an actual PNG and eraser restores white pixels (140.7ms)
✔ Render deployment blueprint (render.yaml) is valid and well-configured (20.1ms)
✔ Vercel deployment configuration (vercel.json) is valid (0.6ms)
✔ Environment templates contain all required configuration without leaking credentials (1.5ms)

ℹ tests 25 | pass 25 | fail 0 | cancelled 0 | duration_ms 2085.5ms
```

---

## 3. Build & Compilation Verification

- **Production Frontend Build:**
  ```
  vite v7.3.8 building client environment for production...
  transforming...
  ✓ 27 modules transformed.
  dist/index.html                   0.61 kB │ gzip:  0.37 kB
  dist/assets/index-D57x0G21.css    5.99 kB │ gzip:  2.00 kB
  dist/assets/index-DnXa6A6D.js   230.92 kB │ gzip: 72.64 kB
  ✓ built in 5.66s
  ```
- **Backend Node.js Execution:**
  - Standard ES Module (`type: "module"`).
  - No bundler or transpilation required; executes cleanly on Node.js >=20.
  - Native WebSocket server verified using `scripts/smoke.mjs`.

---

## 4. End-to-End WebSocket Verification

- `scripts/smoke.mjs` executed against a running server:
  - Client A and Client B connected to the same room.
  - Client A drew a text note; Client B received the broadcast snapshot.
  - Client B drew a pen stroke; Client A received the broadcast snapshot.
  - Reconnect test verified persistence restoration.
  - Board clear verified real-time epoch reset across all clients.
  - Output: `PASS: live two-client broadcast, persistence, reconnect and clear`.

---

## 5. Security & Credentials Audit

- **Secrets in source code:** 0 found.
- **AWS dependencies:** 100% eliminated (`@aws-sdk/*`, SAM template, Secrets Manager, Lambda handlers removed).
- **CORS & Origin protection:** Configured in `server.js` and `summary.js` via `ALLOWED_ORIGINS`.
- **SQL Injection protection:** 100% parameterized queries via `pg.Pool`.
- **Payload limitations:** 64 KB JSON HTTP body limit; 16 KB WebSocket message limit; 1,500 stroke ceiling per board.
- **Git status:** `.env` and `.env.local` ignored by `.gitignore`; `.env.example` verified with placeholders only.
