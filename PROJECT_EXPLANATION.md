# Commonboard — Comprehensive Project Architecture & Viva Guide

This document explains the technical architecture, design patterns, protocols, and implementation details of **Commonboard** in clear language suitable for a college project evaluation, technical interview, or viva examination.

---

## 1. Executive Summary & Problem Statement

### What is Commonboard?
Commonboard is a cloud-based real-time collaborative whiteboard web application. It allows multiple users across different physical locations to draw, write text notes, erase, and brainstorm on a shared digital canvas simultaneously, while an integrated AI model (Google Gemini) analyzes and summarizes the ideas on the board with a single click.

### What problem does it solve?
Most online collaboration tools either require expensive paid licenses, enforce complex user registration walls, or depend heavily on proprietary cloud infrastructure (like AWS DynamoDB, API Gateway, and Lambda). Commonboard provides a lightweight, frictionless, URL-shareable collaborative space that operates on standard open web protocols (Native WebSockets, Express, React, and PostgreSQL) with zero vendor lock-in.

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
         | 3. WSS Connection (wss://.../?boardId=xyz) | 4. Real-time Snapshots & ACKs
         v                                           |
+-------------------------------------------------------------+
|                  RENDER WEB SERVICE (Node.js)               |
|  - Express HTTP Server (/health, /summarize)                |
|  - Native WebSocket Engine ('ws' library)                   |
|  - In-Memory Room Manager (Map<boardId, Set<WebSocket>>)    |
|  - Pure JavaScript PNG Rasterizer ('pngjs')                 |
+-------------------------------------------------------------+
         |                                           ^
         | 5. ACID Transaction (SELECT ... FOR UPDATE)| 6. Persistent Board State
         v                                           |
+-------------------------------------------------------------+
|             NEON SERVERLESS POSTGRESQL (v16)                |
|  - Table: boards                                            |
|  - Columns: board_id (PK), elements (JSONB), revision, epoch|
+-------------------------------------------------------------+
         |
         | 7. HTTPS POST (Text notes + In-memory PNG)
         v
+-------------------------------------------------------------+
|                    GOOGLE GEMINI API                        |
|  Model: gemini-flash-lite-latest (Multi-modal content)      |
+-------------------------------------------------------------+
```

### Why Vercel for Frontend and Render for Backend? (Option B vs Option A)

During the architectural evaluation, two options were considered:

1. **Option A — Pure Vercel Serverless:**
   - *Why it was rejected:* Vercel Serverless Functions are ephemeral, short-lived HTTP worker processes (10 to 60-second execution caps). They cannot maintain persistent, bi-directional WebSocket connections. Attempting real-time collaboration on serverless would force the use of third-party pub/sub aggregators (like Pusher or Ably) or frequent client polling, which introduces latency, third-party vendor lock-in, and restrictive free-tier connection limits.

2. **Option B — Decoupled Vercel + Render (Selected Architecture):**
   - **Frontend on Vercel:** Static single-page application built with React and Vite. Deployed globally on Vercel's Edge CDN, ensuring instant page load times and zero server compute cost for frontend assets.
   - **Backend on Render:** A continuous, long-running Node.js process with a native WebSocket server (`ws`). It maintains persistent TCP socket connections, manages in-memory rooms with sub-millisecond dispatching, and interacts directly with PostgreSQL.
   - **Database on Neon:** Free serverless PostgreSQL with ACID transactions, JSONB document storage, SSL connection pooling, and row-level locking (requires zero credit card verification).

---

## 3. Frontend Architecture

### 1. Canvas Coordinate System & High DPI Support
The drawing canvas operates on a logical coordinate space of **1440 × 900 pixels**:
- Regardless of whether a user is on a 4K desktop monitor or a 390px mobile smartphone screen, coordinates are mathematically scaled using:
  $$\text{canvasX} = \frac{(\text{clientX} - \text{rect.left}) \times 1440}{\text{rect.width}}$$
  $$\text{canvasY} = \frac{(\text{clientY} - \text{rect.top}) \times 900}{\text{rect.height}}$$
- This guarantees that a stroke drawn on an iPhone appears in the exact same proportion and position on a collaborator's laptop.

### 2. High-Frequency Vector Streaming (Chunking)
- To achieve a responsive feel without flooding the network, strokes are batched during pointer movement:
  - When the user draws with the pen or eraser, points are accumulated in a local stroke buffer.
  - As soon as the stroke reaches **60 points** or **180 milliseconds** have elapsed, the segment is flushed over the WebSocket.
  - This delivers a seamless real-time "live drawing" sensation to collaborators while keeping network packets lightweight.

### 3. Outbox Queue & Optimistic UI
In `useBoard.js`:
- When a user draws or writes, the element is rendered optimistically on the canvas immediately.
- The mutation is added to an `outbox` map keyed by `requestId`.
- If a temporary network disconnect occurs, the outbox retains the unsaved strokes and automatically replays them when the connection is restored.
- Once the server persists the element in PostgreSQL and sends back an `ack` frame, the element is cleared from the outbox.

---

## 4. Real-Time WebSocket Communication & Concurrency

### 1. Native WebSocket Engine (`ws`)
Instead of heavy abstractions like Socket.io (which add polling fallbacks and large client libraries), Commonboard uses standard, native browser WebSockets and Node.js `ws`:
- Zero client-side library dependencies (`new WebSocket(...)`).
- Raw binary/text framing with minimal protocol overhead.

### 2. Room Management
The backend maintains an in-memory `Map`:
```javascript
const rooms = new Map(); // boardId -> Set<WebSocket>
```
- When a client connects with `?boardId=room-123`, their socket is added to the room set.
- When an update occurs, the server iterates through only the sockets in that specific room set and broadcasts the snapshot.
- Sockets in `room-abc` receive zero data from `room-xyz`, guaranteeing 100% room isolation.

### 3. Snapshot Framing (Chunking)
To prevent network buffering and frame size overflow:
- The backend serializes the board into JSON and splits it into chunks of **4,000 characters** via `snapshotFrames()`.
- The frontend `snapshotAssembler()` collects the chunked frames, reassembles them, and parses the complete board.

### 4. Clear/Reset Epoch Protection
A common race condition in collaborative tools occurs when User A clears the board while User B is in the middle of sending a stroke. Without protection, User B's pending stroke would "resurrect" on the cleared board.
- **Solution:** Every board has a unique `epoch` (UUID).
- When a board is cleared, the backend assigns a **new epoch**.
- Any incoming stroke carrying the old epoch is rejected with HTTP 409:
  ```javascript
  if (message.epoch !== board.epoch) {
    throw new AppError("The board was cleared. Reloaded the latest board; please try again.", 409);
  }
  ```

---

## 5. Database Architecture & Concurrency Control

### 1. PostgreSQL Schema Design
The `boards` table uses JSONB to store drawing elements:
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

### 2. Concurrency Control: Row-Level Locking (`SELECT ... FOR UPDATE`)
When two users draw at the exact same instant, naive database updates can cause lost updates (race conditions).
Commonboard solves this using PostgreSQL ACID transactions with row-level locks:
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
- `FOR UPDATE` serializes concurrent mutations on the same board row.
- `revision = before.revision` ensures Compare-And-Swap (CAS) consistency.
- No lost strokes; every stroke is sequenced deterministically.

---

## 6. Google Gemini AI Multi-Modal Integration

### 1. Why Multi-Modal?
Whiteboards contain two distinct forms of data:
1. **Visual drawings and diagrams** (lines, flowcharts, doodles, arrows).
2. **Semantic typed text notes** with spatial coordinates.

Passing only text would ignore diagrams; passing only an image might blur small text. Commonboard combines both:
- **Pure-JS Rasterization (`raster.js`):** The backend renders the vector points into a clean 720 × 450 PNG image in memory using `pngjs` (no heavy dependencies like Cairo or native C++ libraries).
- **Structured Text Coordinates:** Text notes are extracted as structured JSON `[{ text, x, y }]`.
- Both the PNG and JSON are sent in a single multi-modal request to `gemini-1.5-flash`.

### 2. Security & Rate Limiting
- The `GEMINI_API_KEY` is kept exclusively on the Render server. It is never transmitted to the client or embedded in client code.
- **Cooldown Lock:** To prevent API quota exhaustion and accidental double-clicks, the database enforces an atomic 15-second cooldown per board (`summary_after` timestamp).

---

## 7. Viva Q&A Cheat Sheet (Top 10 Questions)

#### Q1: Why did you not use Firebase or Supabase Realtime?
> **Answer:** While Firebase and Supabase offer managed real-time subscriptions, they introduce vendor lock-in, client-side SDK overhead, and proprietary protocols. Commonboard uses standard native WebSockets (`ws`) and PostgreSQL. This demonstrates mastery of raw network protocols, concurrency control, and portable web architecture.

#### Q2: What happens if a user's internet disconnects while drawing?
> **Answer:** The frontend `useBoard` hook detects socket termination via `ws.onclose`. It switches status to `reconnecting` and queues any pending strokes in an in-memory `outbox`. When connectivity returns, exponential backoff reconnects the client, sends a `sync` action to fetch any changes made by collaborators, and flushes the outbox.

#### Q3: How do you prevent two users from overwriting each other's drawings?
> **Answer:** We employ two layers of protection:
> 1. Each drawing element has a unique client-generated UUID. If an element with that ID is already present, it is deduplicated.
> 2. Database writes use PostgreSQL transactions with `SELECT ... FOR UPDATE` row locks and a revision counter (Compare-And-Swap). If two updates arrive simultaneously, PostgreSQL serializes them, guaranteeing that both strokes are merged into the elements array without data loss.

#### Q4: Why is there an `epoch` attribute on the board?
> **Answer:** The `epoch` is a UUID generated when a board is created or cleared. It protects against "zombie stroke" race conditions: if User A clears the board while User B is transmitting an in-flight stroke, User B's stroke carries the old epoch and is immediately rejected by the server instead of resurrecting old drawings on a blank canvas.

#### Q5: How is the canvas responsive across desktop and mobile devices?
> **Answer:** The canvas uses a fixed logical coordinate resolution of 1440 × 900. Mouse and touch event coordinates are mapped from CSS pixel space to logical canvas space using bounding rect scaling. CSS media queries adapt the toolbar and sidebar layout for mobile viewports without distorting drawing coordinates.

#### Q6: Why did you choose PostgreSQL over MongoDB or DynamoDB?
> **Answer:** PostgreSQL provides the best of both worlds: strict ACID transactions with row-level locking for concurrency control, combined with native JSONB support for flexible, document-style element storage. It is also available as a fully managed free-tier resource on Render.

#### Q7: How does the AI summarize hand drawings?
> **Answer:** The backend has a custom rasterizer (`raster.js`) written in pure JavaScript using `pngjs`. It iterates through vector stroke coordinates and paints them into an in-memory PNG image. This PNG, along with typed notes, is sent to Google's multi-modal `gemini-1.5-flash` model via REST API.

#### Q8: How is the API key protected from being stolen in the browser?
> **Answer:** The Gemini API key is stored as a secure environment variable (`GEMINI_API_KEY`) on the Render backend service. The frontend only communicates with our own backend endpoint (`POST /summarize`), passing the `boardId`. The backend authenticates with Gemini server-to-server.

#### Q9: What happens if the Render free-tier instance goes to sleep?
> **Answer:** Render free-tier instances enter sleep mode after 15 minutes of inactivity. When a user opens the app, the frontend indicates "connecting" while Render spins up the container (takes approximately 30–45 seconds). Once awake, the WebSocket connection automatically establishes, and all board data is loaded from the persistent PostgreSQL database.

#### Q10: How did you test the application?
> **Answer:** We built a 25-test automated suite using Node.js's built-in test runner. It tests domain validation, stroke limits, snapshot chunking, WebSocket room isolation, PostgreSQL query transactions, AI error handling, and deployment configuration contracts. Additionally, `scripts/smoke.mjs` executes an end-to-end integration test simulating two concurrent WebSocket clients drawing and syncing in real time.
