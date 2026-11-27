# Commonboard — Real-Time Collaborative Whiteboard

A modern, cloud-native collaborative whiteboard application built with React, Vite, Node.js, native WebSockets, PostgreSQL, and Google Gemini AI.

Commonboard enables multi-user visual collaboration with sub-50ms synchronization, persistent cloud storage, isolated room management, and AI-powered whiteboard summarization.

---

## 1. System Architecture

```mermaid
flowchart TD
    subgraph Client["Frontend (Vercel Edge CDN)"]
        BrowserA["Client A (Browser)"]
        BrowserB["Client B (Browser)"]
    end

    subgraph Backend["Backend (Render Web Service)"]
        Server["Node.js + Express Server"]
        WSS["Native WebSocket Engine (ws)"]
        RoomMgr["In-Memory Room Manager"]
        PNG["Pure-JS Rasterizer (pngjs)"]
    end

    subgraph Storage["Database (Neon Serverless PostgreSQL)"]
        PG[("Neon PostgreSQL Database\n(boards table with JSONB)")]
    end

    subgraph AI["AI Services"]
        Gemini["Google Gemini API\n(gemini-flash-lite-latest)"]
    end

    BrowserA <-->|WSS: real-time strokes & snapshots| WSS
    BrowserB <-->|WSS: real-time strokes & snapshots| WSS
    WSS <--> RoomMgr
    WSS <-->|ACID Transactions & CAS| PG

    BrowserA -->|POST /summarize| Server
    Server -->|Read board state| PG
    Server --> PNG
    Server -->|Secure server-side API call| Gemini
```

---

## 2. Key Features

- **Interactive Whiteboard:** Freehand pen drawing, multi-width eraser, custom ink swatches, and interactive text notes on a 1440 × 900 logical canvas.
- **Sub-50ms Real-Time Collaboration:** Native WebSockets provide instantaneous bi-directional updates between simultaneous users without polling.
- **Isolated Board Rooms:** URL-based room routing (`?board=<id>`) enables unlimited independent workspaces.
- **Conflict-Free State Synchronization:** Revisions, vector stroke IDs, and epoch tracking prevent lost updates, duplicate strokes, or race conditions during clears.
- **Persistent Storage:** Neon PostgreSQL with JSONB schema preserves board state across browser refreshes, server restarts, and redeployments without requiring a credit card.
- **State Recovery & Reconnect:** Automatic exponential backoff reconnection with heartbeat watchdog and pending operation queues.
- **AI Whiteboard Summarization:** Server-side Google Gemini integration converts sketches and notes into structured summaries without exposing API keys.
- **Zero AWS Lock-In:** 100% free of AWS dependencies (EC2, Lambda, S3, DynamoDB, SAM, Secrets Manager). Deploys seamlessly on Vercel and Render free tiers.

---

## 3. Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 19, Vite 7 | Fast, lightweight single-page application |
| **Styling** | Modern CSS | Clean, responsive desktop and mobile design |
| **Frontend Hosting** | Vercel Edge Network | Global CDN hosting with HTTPS and automatic deployments |
| **Backend** | Node.js (ESM), Express 4 | REST endpoints (`/health`, `/summarize`) and middleware |
| **Realtime Engine** | `ws` (Native WebSockets) | Low-latency bi-directional room communication |
| **Database** | Neon PostgreSQL Free | Serverless ACID storage with JSONB & SSL connection pooling |
| **AI Vision & Text** | Google Gemini (Flash Lite) | Multi-modal diagram and notes summarization |
| **Testing** | Node.js Built-in Test Runner | 25 automated unit, integration, and infrastructure tests |

---

## 4. Project Directory Structure

```text
├── .env.example              # Root environment template (backend & frontend)
├── .gitignore                # Git exclusions (build artifacts, secrets)
├── DEPLOYMENT_GUIDE.md       # Step-by-step beginner deployment manual
├── PROJECT_EXPLANATION.md    # College project viva and architecture explanation
├── README.md                 # Complete project documentation
├── package.json              # Workspace root configuration
├── package-lock.json         # Exact dependency lockfile
├── render.yaml               # Render Blueprint (Web service + PostgreSQL)
├── vercel.json               # Vercel deployment configuration
├── backend/
│   ├── package.json          # Express, ws, pg, pngjs dependencies
│   ├── src/
│   │   ├── domain.js         # Core validation, board operations, CAS logic
│   │   ├── raster.js         # Pure-JS canvas rasterizer for Gemini PNGs
│   │   ├── server.js         # Express app + Native WebSocket server
│   │   ├── socket.js         # Server export alias
│   │   ├── store.js          # PostgreSQL database store with row-locking
│   │   └── summary.js        # Gemini AI summarization handler
│   └── test/
│       ├── domain.test.js    # Domain logic & snapshot assembly tests
│       ├── socket.test.js    # WebSocket rooms, broadcast, & isolation tests
│       ├── store.test.js     # Database CAS & transaction tests
│       └── summary.test.js   # Gemini AI & rasterization tests
├── frontend/
│   ├── .env.example          # Frontend environment variables template
│   ├── index.html            # HTML entry point
│   ├── package.json          # React 19 & Vite dependencies
│   ├── vercel.json           # Frontend-specific Vercel config
│   └── src/
│       ├── App.jsx           # Whiteboard interface, toolbar, and layout
│       ├── canvas.js         # Canvas rendering utilities
│       ├── main.jsx          # React DOM entry point
│       ├── protocol.js       # Snapshot chunking and reassembly protocol
│       ├── styles.css        # Responsive styling
│       └── useBoard.js       # WebSocket hook, heartbeat, and outbox queue
├── scripts/
│   ├── init-db.sql           # PostgreSQL table creation & index script
│   └── smoke.mjs             # End-to-end WebSocket integration smoke test
├── tests/
│   └── infrastructure.test.js # Render & Vercel configuration contract tests
└── docs/
    ├── TESTING.md            # Manual validation & demo instructions
    └── VERIFICATION.md       # Migration verification record
```

---

## 5. Local Development Setup

### Prerequisites
- **Node.js**: Version 20 or newer (`node -v`)
- **npm**: Version 10 or newer (`npm -v`)
- *(Optional)* PostgreSQL installed locally, or use the automatic in-memory mode for rapid local development.

### Installation

1. **Clone the repository:**
   ```bash
   git clone <your-repository-url>
   cd cloud_project-main
   ```

2. **Install all workspace dependencies:**
   ```bash
   npm install
   ```

3. **Configure local environment variables:**
   ```bash
   # Copy root template for backend
   cp .env.example .env

   # Copy frontend template
   cp frontend/.env.example frontend/.env.local
   ```

4. **Start the backend server:**
   ```bash
   npm run dev:backend
   ```
   *The server starts on `http://localhost:3000` (auto-initializes in-memory mode if `DATABASE_URL` is omitted).*

5. **Start the Vite frontend in a separate terminal:**
   ```bash
   npm run dev
   ```
   *Open `http://localhost:5173` in your browser.*

---

## 6. Environment Variable Reference

### Backend (`.env` or Render Dashboard)

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | No | `3000` | Port for the HTTP and WebSocket server |
| `DATABASE_URL` | **Yes (in prod)** | — | PostgreSQL connection string (`postgres://...`) |
| `GEMINI_API_KEY` | Optional | — | Google Gemini API key from Google AI Studio |
| `GEMINI_MODEL` | No | `gemini-1.5-flash` | Gemini model ID supporting multi-modal input |
| `ALLOWED_ORIGINS` | No | `*` | Comma-separated list of allowed frontend origins |
| `NODE_ENV` | No | `development` | Set to `production` in deployed environments |

### Frontend (`frontend/.env.local` or Vercel Dashboard)

| Variable | Required | Production Example | Description |
| :--- | :--- | :--- | :--- |
| `VITE_WEBSOCKET_URL` | **Yes** | `wss://commonboard-backend.onrender.com` | WSS endpoint for real-time collaboration |
| `VITE_API_URL` | **Yes** | `https://commonboard-backend.onrender.com` | HTTPS endpoint for REST APIs (`/health`, `/summarize`) |

---

## 7. Database Setup & Schema

Commonboard uses PostgreSQL to store persistent board state with JSONB columns.

### Schema Definition (`scripts/init-db.sql`)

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

CREATE INDEX IF NOT EXISTS idx_boards_updated_at ON boards (updated_at);
```

> **Note:** The backend automatically runs `initDb()` upon startup to ensure tables and indexes exist. Manual database migration is not required.

---

## 8. Cloud Deployment Guide

For complete click-by-click instructions with screenshots and UI details, refer to [DEPLOYMENT_GUIDE.md](file:///c:/Users/abhin/Downloads/cloud_project-main/DEPLOYMENT_GUIDE.md).

### Quick Deployment Summary:

1. **Create Database on Neon (No Credit Card):**
   - Create a free project on [Neon](https://neon.tech) and copy your PostgreSQL connection string.

2. **Deploy Backend on Render:**
   - Create a free **Web Service** connected to your GitHub repository.
   - Set Build Command: `npm install && npm run build -w frontend`
   - Set Start Command: `node backend/src/server.js`
   - Set Environment Variables:
     - `DATABASE_URL`: Your Neon PostgreSQL connection string.
     - `GEMINI_API_KEY`: Your key from Google AI Studio.
     - `GEMINI_MODEL`: `gemini-flash-lite-latest`
     - `NODE_ENV`: `production`
   - Copy your deployed backend URL: `https://<your-app>.onrender.com`.

3. **Deploy Frontend on Vercel:**
   - Import your GitHub repository into [Vercel](https://vercel.com).
   - Set Framework Preset to **Vite**.
   - Configure Environment Variables:
     - `VITE_WEBSOCKET_URL`: `wss://<your-app>.onrender.com`
     - `VITE_API_URL`: `https://<your-app>.onrender.com`
   - Click **Deploy**.

---

## 9. API & WebSocket Protocol

### HTTP Endpoints

- `GET /health`: Health-check endpoint returning server uptime, status, and timestamp.
- `POST /summarize`: Generates AI summary. Request body: `{"boardId": "room-uuid"}`.

### WebSocket Protocol

Clients connect to `wss://<host>/?boardId=<id>`.

| Direction | Message / Action | Purpose |
| :--- | :--- | :--- |
| Client → Server | `{"action": "sync"}` | Request latest board snapshot |
| Client → Server | `{"action": "draw", "element": {...}, "epoch": "...", "requestId": "..."}` | Submit new stroke or text note |
| Client → Server | `{"action": "clear", "requestId": "...", "epoch": "..."}` | Clear the board for all room participants |
| Server → Client | `{"type": "snapshot", "data": "...", "index": 0, "count": 1}` | Board snapshot frame (chunked if >4KB) |
| Server → Client | `{"type": "ack", "requestId": "...", "revision": 12}` | Mutation confirmed and persisted in DB |
| Server → Client | `{"type": "error", "message": "..."}` | Structured error notification |

---

## 10. Automated Testing

Run the full automated test suite:
```bash
npm test
```

Execute tests and verify production frontend build:
```bash
npm run check
```

Run live integration smoke test with WebSockets:
```bash
node scripts/smoke.mjs
```

---

## 11. Free-Tier Limitations & Performance

- **Render Free Web Service:** Free instances spin down after 15 minutes of inactivity. The first request after sleep may experience a 30–50 second cold start.
- **Neon Free PostgreSQL:** Includes 0.5 GiB persistent storage with automated branch management and connection pooling (no credit card required, never expires on free tier).
- **Vercel Free Tier:** 100 GB bandwidth / month with instantaneous global Edge CDN caching.
- **Gemini Free Tier:** 15 requests per minute (RPM) on `gemini-flash-lite-latest`, guarded by our 15-second per-board cooldown lock.
