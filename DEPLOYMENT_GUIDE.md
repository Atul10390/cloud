# Commonboard — Complete Step-by-Step Cloud Deployment Guide

This guide provides **foolproof, click-by-click instructions** to deploy Commonboard to **Render** (Backend), **Vercel** (Frontend), and **Neon** (PostgreSQL Database) **100% free of charge with ZERO credit card verification required**.

---

## 📋 Table of Contents
1. [Required Free Accounts](#1-required-free-accounts)
2. [Step 1: Push Code to Your GitHub Repository](#step-1-push-code-to-your-github-repository)
3. [Step 2: Create Free PostgreSQL Database on Neon (No Credit Card)](#step-2-create-free-postgresql-database-on-neon-no-credit-card)
4. [Step 3: Deploy Node.js & WebSocket Backend on Render](#step-3-deploy-nodejs--websocket-backend-on-render)
5. [Step 4: Deploy React Frontend on Vercel](#step-4-deploy-react-frontend-on-vercel)
6. [Step 5: End-to-End Live Verification](#step-5-end-to-end-live-verification)
7. [Troubleshooting & Common Pitfalls](#troubleshooting--common-pitfalls)

---

## 1. Required Free Accounts

Ensure you have free accounts on the following platforms (all can be signed into with your single GitHub account):
- **GitHub**: [https://github.com](https://github.com)
- **Neon**: [https://neon.tech](https://neon.tech) *(Sign up with GitHub — **No credit card requested**)*
- **Render**: [https://render.com](https://render.com) *(Sign in with GitHub — Free Web Service requires **No credit card**)*
- **Vercel**: [https://vercel.com](https://vercel.com) *(Sign in with GitHub — **No credit card requested**)*
- **Google AI Studio**: [https://aistudio.google.com](https://aistudio.google.com) *(For Gemini AI Key)*

> [!NOTE]
> All services run on **100% Free Tiers** ($0 / month). By using Neon for PostgreSQL instead of Render-managed PostgreSQL, you completely bypass Render's credit card verification prompt.

---

## Step 1: Push Code to Your GitHub Repository

Ensure your local repository is synced with your GitHub repository:
```bash
git push -u origin main
```

---

## Step 2: Create Free PostgreSQL Database on Neon (No Credit Card)

1. Open **Neon**: [https://neon.tech](https://neon.tech).
2. Click **Sign up** and choose **Continue with GitHub**. (Instant access, no billing verification).
3. In the project creation modal:
   - **Project Name:** `commonboard`
   - **Database Name:** `neondb` (Default)
   - **Region:** `US East (Ohio)` *(or any region close to your Render service)*
   - Click **Create project**.
4. In your project dashboard under **Connection Details**:
   - Ensure the dropdown shows **Postgres** connection string.
   - Click the **Copy** button to copy your connection string.
   - It will look like:
     ```text
     postgresql://neondb_owner:npg_xxxx@ep-cool-snowflake-xxxx.us-east-2.aws.neon.tech/neondb?sslmode=require
     ```
   - Save this URL string. You will paste it into Render in Step 3.

> [!TIP]
> The Commonboard backend automatically executes table creation (`CREATE TABLE IF NOT EXISTS boards...`) and indexing upon server startup. You do not need to run manual SQL migrations on Neon.

---

## Step 3: Deploy Node.js & WebSocket Backend on Render

1. Open your **Render Dashboard**: [https://dashboard.render.com](https://dashboard.render.com).
2. Click the blue **+ New** button in the top right, then select **Web Service**.
3. Select **Build and deploy from a Git repository**, then click **Next**.
4. Find your `cloud` repository and click **Connect**.
5. Configure the Web Service:

| Setting | Enter this exact value |
| :--- | :--- |
| **Name** | `commonboard-backend` |
| **Region** | Select `Oregon (US West)` or `Ohio (US East)` |
| **Branch** | `main` |
| **Root Directory** | Leave blank *(root of repo)* |
| **Runtime** | `Node` |
| **Build Command** | `npm install && npm run build -w frontend` |
| **Start Command** | `node backend/src/server.js` |
| **Instance Type** | **Free** ($0/month) |

6. Scroll down and expand **Advanced**:
   - In **Health Check Path**, enter: `/health`

7. Under the **Environment Variables** section, click **Add Environment Variable** for each of the following:

| Key | Value | Notes |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | Enables production optimizations |
| `PORT` | `10000` | Render default web service port |
| `DATABASE_URL` | *Paste your Neon Connection String from Step 2* | Connects backend to Neon PostgreSQL with SSL |
| `GEMINI_API_KEY` | *Paste your fresh key from Google AI Studio* | Your Gemini API key |
| `GEMINI_MODEL` | `gemini-flash-lite-latest` | Stable multi-modal Gemini model |

8. Click the blue **Deploy Web Service** button.
9. Render will deploy the container, connect to Neon PostgreSQL, initialize the `boards` table, and start the WebSocket server.
10. When the logs display:
   ```text
   Commonboard server listening on http://0.0.0.0:10000
   ```
   and the status turns green (**Live**), copy your public Web Service URL:
   - Example: `https://commonboard-backend-xxxx.onrender.com`

---

## Step 4: Deploy React Frontend on Vercel

1. Open your **Vercel Dashboard**: [https://vercel.com/dashboard](https://vercel.com/dashboard).
2. Click **Add New...** in the top right, then select **Project**.
3. Under **Import Git Repository**, find your `cloud` repository and click **Import**.
4. Configure the project:
   - **Project Name:** `commonboard`
   - **Framework Preset:** `Vite` *(detected automatically)*
   - **Root Directory:** Leave as `./`
5. Expand the **Environment Variables** section and add the following two variables:

| Name | Value | Format Example |
| :--- | :--- | :--- |
| `VITE_WEBSOCKET_URL` | `wss://<YOUR-RENDER-BACKEND-URL>` | `wss://commonboard-backend-xxxx.onrender.com` *(MUST start with `wss://`)* |
| `VITE_API_URL` | `https://<YOUR-RENDER-BACKEND-URL>` | `https://commonboard-backend-xxxx.onrender.com` *(MUST start with `https://`)* |

> [!IMPORTANT]
> Make sure `VITE_WEBSOCKET_URL` starts with `wss://` (secure WebSocket), NOT `https://`. Do NOT include a trailing slash `/` at the end of either URL.

6. Click the blue **Deploy** button.
7. Vercel will build the frontend and deploy it to its Edge CDN in ~30 seconds.
8. Click your production URL (e.g. `https://commonboard-xxxx.vercel.app`).

---

## Step 5: End-to-End Live Verification

Once deployed, perform this 2-minute validation:

1. **Verify Connection:**
   - Open your Vercel URL.
   - Look at the status indicator in the top right header: it transitions to a pulsating green dot: **connected**.
2. **Verify Single-User Drawing & Persistence:**
   - Select **✎ Pen**, pick a color, and draw a shape.
   - Select **T Text**, type `"Neon + Render + Vercel Live"`, and click the canvas.
   - Notice the footer displays: `Saved · revision 1`.
   - Refresh the page (`F5`): all strokes and notes are restored directly from Neon PostgreSQL!
3. **Verify Two-User Real-Time Collaboration:**
   - Click **Copy invite link ↗**.
   - Open an incognito browser window or open the link on your smartphone.
   - Draw in Window 1: it appears in Window 2 in real time with sub-50ms latency!
4. **Verify AI Whiteboard Summarization:**
   - Click the purple **✧ Summarize board** button on the right sidebar.
   - Within 2–4 seconds, Google Gemini returns a structured summary of your notes and sketches.
5. **Verify Clear Board:**
   - Click **Clear**, confirm the modal. Both windows clear simultaneously with a new epoch.

---

## 🛠️ Troubleshooting & Common Pitfalls

### 1. Connection status says "Setup required"
- **Cause:** `VITE_WEBSOCKET_URL` was not set in Vercel environment variables, or still contains default placeholders.
- **Fix:** Go to Vercel Dashboard → Project Settings → **Environment Variables**. Ensure `VITE_WEBSOCKET_URL` is set to `wss://your-backend.onrender.com`. Then go to **Deployments** → click the three dots `...` on the latest deployment → **Redeploy**.

### 2. Connection status stays on "reconnecting" on first visit
- **Cause:** Render's free tier spins down web services after 15 minutes of inactivity (sleep mode).
- **Fix:** When waking up from sleep, Render takes 30–45 seconds to spin up the container. Wait 30 seconds; the browser will automatically connect without needing a refresh.

### 3. Database connection fails with self-signed certificate error
- **Cause:** PostgreSQL client rejecting cloud SSL.
- **Fix:** Commonboard's `backend/src/store.js` already includes `ssl: { rejectUnauthorized: false }` automatically whenever connecting to `neon.tech` or `sslmode=require`. No code changes needed.

### 4. AI Summarization returns "Gemini could not process the board"
- **Cause:** `GEMINI_MODEL` is set to an unsupported legacy model.
- **Fix:** Ensure `GEMINI_MODEL` in Render Environment Variables is set to `gemini-flash-lite-latest`.
