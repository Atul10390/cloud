# Commonboard — Comprehensive Project Architecture & Viva Guide

This document explains the technical architecture, design patterns, protocols, and implementation details of **Commonboard** in clear language suitable for a college project evaluation, technical interview, or viva examination.

---

## 1. Executive Summary & Problem Statement

### What is Commonboard?
Commonboard is a cloud-native, serverless collaborative whiteboard web application. It allows multiple users to sketch, take typed notes, erase, and brainstorm on a shared digital canvas simultaneously, while an integrated AI model (Google Gemini) analyzes and summarizes the ideas on the board with a single click.

### What makes this implementation special?
The entire application runs as a **single project on Vercel** using serverless functions and **Neon Serverless PostgreSQL**. It requires **zero credit cards**, zero long-running container servers, and zero third-party subscription fees, while delivering sub-millisecond local drawing responsiveness and reliable multi-user synchronization.

---

## 2. Architecture & Design Rationale

```
+-------------------------------------------------------------+
|                     CLIENT BROWSER                          |
|  React 19 + Vite SPA (Hosted on Vercel Global Edge CDN)     |
+-------------------------------------------------------------+
         |                                           ^
         | 1. HTTP GET /                             | 2. Static HTML/JS/CSS
         v                                           |
+-------------------------------------------------------------+
|                     VERCEL EDGE NETWORK                     |
|  Global Anycast CDN (Instant caching, SSL termination)      |
+-------------------------------------------------------------+

         |                                           ^
         | 3. REST Calls (/api/board, /api/mutate)    | 4. JSON Responses
         v                                           |
+-------------------------------------------------------------+
|               VERCEL SERVERLESS FUNCTIONS (Node.js)         |
|  - /api/health    : Health check & DB diagnostics           |
|  - /api/board     : Adaptive revision checks & state sync   |
|  - /api/mutate    : Atomic mutations with row locks (CAS)   |
|  - /api/summarize : Multi-modal Gemini AI summarization     |
+-------------------------------------------------------------+
         |                                           ^
         | 5. ACID Transaction (SELECT ... FOR UPDATE)| 6. Persistent Board State
         v                                           |
+-------------------------------------------------------------+
|               NEON SERVERLESS POSTGRESQL (v16)              |
|  - Table: boards                                            |
|  - Columns: board_id (PK), elements (JSONB), revision, epoch|
+-------------------------------------------------------------+
         |
         | 7. HTTPS POST (In-memory PNG + Text notes)
         v
+-------------------------------------------------------------+
|                    GOOGLE GEMINI API                        |
|  Model: gemini-flash-lite-latest (Multi-modal vision & text)|
+-------------------------------------------------------------+
```

### Why Vercel Serverless with Adaptive Polling?

1. **The Serverless WebSocket Problem:**
   - On serverless platforms (including Vercel Functions), individual function instances are ephemeral and scale horizontally across different physical containers and regions.
   - Connections are pinned to specific instances. If User A connects to Instance 1 and User B connects to Instance 2, a WebSocket server inside Instance 1 **cannot broadcast** to User B without an external pub/sub cluster (such as Redis).
   - Furthermore, Vercel Functions on the Hobby plan enforce a strict **5-minute (300 second) maximum duration limit** on WebSocket connections, causing frequent forced disconnects.

2. **The Adaptive Polling Solution:**
   - **Optimistic Local Drawing (0ms Latency):** When an artist draws, strokes render on the local HTML5 canvas immediately with zero lag.
   - **Atomic Mutations:** Mutations are sent to `/api/mutate` where Neon PostgreSQL locks the row (`SELECT ... FOR UPDATE`), increments the revision, and commits the stroke atomically.
   - **Lightweight Revision Checks:** Collaborators poll `/api/board?boardId=...&revision=N` every 1.2s. If the revision hasn't changed, the server returns `{ unchanged: true }` (20 bytes), requiring near-zero bandwidth and minimal DB compute.
   - **Battery & Bandwidth Throttling:** When idle (>25s), polling slows to 4s; when the tab is hidden, polling pauses completely.
   - **Result:** 100% reliable synchronization across any number of instances with zero Redis cost and zero credit cards.

---

## 3. Frontend Architecture

### 1. Canvas Coordinate System & High DPI Support
The drawing canvas operates on a logical coordinate space of **1440 × 900 pixels**:
- Regardless of device resolution, coordinates are mapped from screen pixels to logical coordinates:
  $$\text{canvasX} = \frac{(\text{clientX} - \text{rect.left}) \times 1440}{\text{rect.width}}$$
  $$\text{canvasY} = \frac{(\text{clientY} - \text{rect.top}) \times 900}{\text{rect.height}}$$
- A drawing made on a phone appears at the exact same location and scale on a laptop.

### 2. Outbox Queue & Optimistic UI
In `useBoard.js`:
- Every pen stroke, text note, or clear action is immediately placed in an in-memory `outbox` map.
- The UI displays pending strokes immediately so the user never feels network lag.
- The outbox flushes operations in the background to `/api/mutate`.
- Once acknowledged by the server, items are removed from the outbox.

---

## 4. Concurrency Control & Database Design

### 1. PostgreSQL Schema with JSONB
```sql
CREATE TABLE IF NOT EXISTS boards (
  board_id VARCHAR(64) PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 0,
  epoch VARCHAR(64) NOT NULL,
  elements JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_clear_id VARCHAR(64),
  summary_after BIGINT DEFAULT 0,
  summary TEXT,
  summary_revision INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 2. Row-Level Locking (`SELECT ... FOR UPDATE`)
To prevent two simultaneous drawings from overwriting each other:
```javascript
await client.query("BEGIN");
const res = await client.query(
  "SELECT * FROM boards WHERE board_id = $1 FOR UPDATE",
  [id]
);
const before = rowToBoard(res.rows[0]);
const after = applyOperation(before, message);
await client.query(
  "UPDATE boards SET elements = $1, revision = $2 WHERE board_id = $3 AND revision = $4",
  [JSON.stringify(after.elements), after.revision, id, before.revision]
);
await client.query("COMMIT");
```
- PostgreSQL serializes concurrent updates on the board.
- The revision check (`WHERE revision = before.revision`) enforces Compare-And-Swap (CAS) consistency.

### 3. Clear/Reset Epoch Protection
- Every board has a UUID `epoch`.
- When a user clears the board, the server generates a new `epoch`.
- In-flight strokes from other users carrying the old epoch are rejected with HTTP 409, preventing deleted drawings from "resurrecting" on a blank canvas.

---

## 5. Google Gemini AI Multi-Modal Integration

- **Pure-JS Rasterization (`raster.js`):** The backend renders vector stroke coordinates into a 720 × 450 PNG image in memory using `pngjs` (no native C++ dependencies).
- **Multi-Modal Request:** Both the PNG image and typed text notes with coordinates are sent to `gemini-flash-lite-latest`.
- **Server-Side Security:** `GEMINI_API_KEY` is kept exclusively on Vercel's serverless functions; it is never exposed in browser network traffic.
- **Cooldown Lock:** An atomic 15-second cooldown timestamp (`summary_after`) in PostgreSQL prevents accidental spam or API quota exhaustion.

---

## 6. Viva Q&A Cheat Sheet (Top 10 Questions)

#### Q1: Why did you migrate from Render to Vercel Serverless?
> **Answer:** Render now requires credit card verification to provision databases and maintain web services. By migrating to Vercel Serverless Functions with Neon PostgreSQL, the entire project runs 100% free with zero credit card requirements and automatic global scaling.

#### Q2: Why not use WebSockets in Vercel Serverless Functions?
> **Answer:** In serverless architecture, each client connection can be assigned to a different function instance. Without a separate pub/sub message broker like Redis, Instance A cannot broadcast to Instance B. Furthermore, Vercel Hobby plan has a 5-minute timeout on connections. Adaptive revision polling backed by Neon PostgreSQL solves this cleanly with zero external infrastructure.

#### Q3: Does polling make drawing feel slow?
> **Answer:** No! Drawing feels instantaneous (0ms latency) because the frontend uses an optimistic UI with an outbox queue. Local strokes render on the canvas immediately while saving in the background. Remote collaborators receive updates within ~1 second.

#### Q4: How do you prevent excessive database queries during polling?
> **Answer:** We implemented conditional revision checks: `/api/board?boardId=...&revision=N`. If the database revision matches the client's revision, the server returns `{ unchanged: true }` without fetching the full elements array. Furthermore, polling pauses when the tab is hidden and slows down to 4s when idle.

#### Q5: How do you prevent two users from overwriting each other's drawings?
> **Answer:** Database writes use PostgreSQL transactions with `SELECT ... FOR UPDATE` row-level locking and Compare-And-Swap (CAS) revision counters. When two strokes arrive simultaneously, PostgreSQL serializes them, merging both strokes safely.

#### Q6: What is the purpose of the board `epoch`?
> **Answer:** The `epoch` is a unique UUID that resets whenever a board is cleared. It prevents a race condition where a delayed stroke sent right before a board clear resurrects old drawings onto a blank canvas.

#### Q7: Why did you choose Neon PostgreSQL?
> **Answer:** Neon is a serverless PostgreSQL database that offers a generous free tier with zero credit card verification. It provides standard PostgreSQL features (ACID transactions, JSONB, row-level locking) and connection pooling with SSL.

#### Q8: How does the AI summarize hand drawings?
> **Answer:** The backend uses `raster.js` to paint vector stroke coordinates into an in-memory PNG using `pngjs`. This PNG image, along with typed text notes and coordinates, is sent to Google's multi-modal `gemini-flash-lite-latest` model.

#### Q9: How is the API key protected from being stolen?
> **Answer:** The Gemini API key is stored strictly as a server-side environment variable on Vercel. The browser only calls our `/api/summarize` endpoint with a `boardId`; it never has access to the Gemini key.

#### Q10: How did you test the application?
> **Answer:** We wrote a 30-test automated suite using Node.js's built-in test runner. It tests domain validation, stroke limits, snapshot chunking, serverless API endpoints (`/api/board`, `/api/mutate`, `/api/health`), concurrent multi-instance updates, and Vercel routing configuration.
