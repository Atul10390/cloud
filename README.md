# Commonboard — Serverless Real-Time Collaborative Whiteboard

A cloud-native, serverless collaborative whiteboard application built with React 19, Vite 7, Vercel Serverless Functions, Neon Serverless PostgreSQL, and Google Gemini AI.

Commonboard is deployable as a **single project on Vercel's Free Hobby Tier** with zero external compute servers, zero credit card requirements, and zero vendor lock-in.

---

## 1. System Architecture

```mermaid
flowchart TD
    subgraph Vercel["Single Vercel Project (Hobby Tier)"]
        subgraph Frontend["Frontend (Global Edge CDN)"]
            ClientA["Client A (Browser)"]
            ClientB["Client B (Browser)"]
        end

        subgraph Serverless["Vercel Serverless Functions (/api)"]
            APIHealth["/api/health\n(Health & Diagnostics)"]
            APIBoard["/api/board\n(Fast Revision Check & Sync)"]
            APIMutate["/api/mutate\n(Atomic Mutation with Row Locks)"]
            APISummarize["/api/summarize\n(Gemini AI Whiteboard Summary)"]
        end
    end

    subgraph Database["Database (Neon Serverless PostgreSQL)"]
        PG[("Neon PostgreSQL\n(boards table with JSONB)")]
    end

    subgraph AI["AI Services"]
        Gemini["Google Gemini API\n(gemini-flash-lite-latest)"]
    end

    ClientA -->|Optimistic 0ms local drawing| ClientA
    ClientA -->|POST /api/mutate| APIMutate
    ClientB -->|Adaptive Revision Poll /api/board| APIBoard

    APIMutate -->|ACID Transaction: SELECT ... FOR UPDATE| PG
    APIBoard -->|Fast revision check & full sync| PG

    ClientA -->|POST /api/summarize| APISummarize
    APISummarize -->|In-memory pure-JS PNG + text notes| Gemini
    APISummarize -->|Store summary & revision| PG
```

---

## 2. Key Features

- **Single-Project Vercel Deployment:** Frontend static assets and backend serverless API functions live in one unified repository deployed with a single click.
- **Zero Credit Card Verification:** Runs 100% on Vercel's Free Hobby Plan and Neon's Free PostgreSQL Tier.
- **Instantaneous Local Drawing (0ms Latency):** Local strokes, notes, and erasures render optimistically on HTML5 Canvas immediately.
- **Cross-Instance Concurrency Control:** Mutations run in PostgreSQL transactions with `SELECT ... FOR UPDATE` row-level locks and Compare-And-Swap (CAS) revision counters, guaranteeing zero lost updates across any number of serverless instances.
- **Adaptive Revision Polling:** The client checks `/api/board?boardId=...&revision=...` every 1.2s during active collaboration. If the board has not changed, the server returns `{ unchanged: true }` (20 bytes), avoiding redundant data transfer and unnecessary database load.
- **Battery & Bandwidth Friendly:** Polling slows down to 4s when idle and pauses when the browser tab is hidden (`document.visibilityState === 'hidden'`).
- **Persistent Serverless Storage:** Neon PostgreSQL with JSONB schema preserves board state across browser refreshes, function cold starts, and redeployments.
- **AI Whiteboard Summarization:** In-memory canvas rasterization (`pngjs`) renders vector sketches into a PNG and submits it alongside typed notes to Google Gemini without exposing API keys.

---

## 3. Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 19, Vite 7 | High-performance single-page canvas application |
| **Styling** | Modern Responsive CSS | Clean desktop and mobile layout with pointer capture |
| **Frontend Hosting** | Vercel Edge Network | Global Anycast CDN with automatic SSL |
| **Backend API** | Vercel Serverless Functions (Node.js 20+) | Stateless REST endpoints (`/api/*`) |
| **Database** | Neon Serverless PostgreSQL | ACID storage with JSONB and TLS connection pooling |
| **AI Vision & Text** | Google Gemini (`gemini-flash-lite-latest`) | Multi-modal diagram and notes summarization |
| **Testing** | Node.js Built-in Test Runner | 30 automated unit, API, integration, and contract tests |

---

## 4. Project Directory Structure

```text
├── api/
│   ├── board.js              # /api/board: Fast revision checks and full state sync
│   ├── health.js             # /api/health: Health check and database diagnostics
│   ├── mutate.js             # /api/mutate: Atomic drawing and clear mutations
│   └── summarize.js          # /api/summarize: Google Gemini AI summarization
├── backend/
│   ├── package.json          # Backend dependencies
│   ├── src/
│   │   ├── domain.js         # Validation, stroke boundaries, CAS logic
│   │   ├── raster.js         # In-memory pure-JS PNG rasterizer
│   │   ├── server.js         # Local standalone development server
│   │   ├── store.js          # PostgreSQL database store (Neon SSL & pooling)
│   │   └── summary.js        # Gemini multi-modal API integration
│   └── test/
│       ├── domain.test.js    # Domain logic tests
│       ├── socket.test.js    # Local server tests
│       ├── store.test.js     # PostgreSQL transaction and SSL tests
│       └── summary.test.js   # Gemini AI and rasterization tests
├── frontend/
│   ├── .env.example          # Frontend local development template
│   ├── index.html            # Application entry HTML
│   ├── package.json          # React 19 & Vite dependencies
│   ├── vercel.json           # Frontend Vercel configuration
│   └── src/
│       ├── App.jsx           # Main whiteboard interface and toolbar
│       ├── canvas.js         # 2D canvas drawing routines
│       ├── main.jsx          # React DOM entry point
│       ├── protocol.js       # Snapshot chunking protocol
│       ├── styles.css        # Responsive stylesheet
│       └── useBoard.js       # Adaptive polling and optimistic outbox hook
├── scripts/
│   ├── init-db.sql           # Database table DDL and index script
│   └── smoke.mjs             # End-to-end integration test
├── tests/
│   ├── api.test.js           # Serverless API endpoints and multi-instance tests
│   └── infrastructure.test.js # Vercel deployment configuration contract tests
├── .env.example              # Server environment template
├── .gitignore                # Git exclusions (secrets, build output)
├── DEPLOYMENT_GUIDE.md       # Click-by-click beginner deployment guide
├── PROJECT_EXPLANATION.md    # Viva presentation and architecture guide
├── README.md                 # Complete project documentation
├── package.json              # Workspace root configuration
└── vercel.json               # Root Vercel single-project configuration
```

---

## 5. Local Development Setup

### Prerequisites
- **Node.js**: Version 20 or newer (`node -v`)
- **npm**: Version 10 or newer (`npm -v`)

### Steps

1. **Clone the repository:**
   ```bash
   git clone <your-repository-url>
   cd cloud_project-main
   ```

2. **Install all dependencies:**
   ```bash
   npm install
   ```

3. **Configure local environment variables:**
   ```bash
   cp .env.example .env
   ```
   *(Optionally paste your Neon `DATABASE_URL` and `GEMINI_API_KEY` into `.env` for live database and AI testing).*

4. **Start the local development server:**
   ```bash
   # Terminal 1: Backend API server
   npm run dev:backend

   # Terminal 2: Vite frontend
   npm run dev
   ```
   Open `http://localhost:5173` in your browser.

---

## 6. Environment Variable Reference

Configured in your **Vercel Project Settings → Environment Variables**:

| Variable | Required | Description | Example |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | **Yes** | Neon PostgreSQL connection string with SSL | `postgresql://user:pass@ep-xyz.region.aws.neon.tech/neondb?sslmode=require` |
| `GEMINI_API_KEY` | Optional | Google Gemini API key from AI Studio | `AIzaSy...` |
| `GEMINI_MODEL` | No | Model ID (default: `gemini-flash-lite-latest`) | `gemini-flash-lite-latest` |

> [!NOTE]
> No frontend environment variables (`VITE_*`) are required in production because the frontend and serverless API functions are served from the same domain.

---

## 7. Cloud Deployment (100% Free, No Credit Card)

For click-by-click instructions, refer to [**DEPLOYMENT_GUIDE.md**](file:///c:/Users/abhin/Downloads/cloud_project-main/DEPLOYMENT_GUIDE.md).

1. **Create Database:** Sign up for free on [Neon](https://neon.tech) using GitHub and copy your connection string.
2. **Deploy on Vercel:**
   - Import your GitHub repository in [Vercel](https://vercel.com).
   - Add `DATABASE_URL` and `GEMINI_API_KEY` in Environment Variables.
   - Click **Deploy**.
3. **Done:** Vercel automatically deploys both the frontend SPA and all `/api/*` serverless functions.

---

## 8. Automated Testing

Run the full automated test suite:
```bash
npm test
```

Run tests and compile production frontend build:
```bash
npm run check
```

Total Automated Tests: **30 Passed, 0 Failed**.
