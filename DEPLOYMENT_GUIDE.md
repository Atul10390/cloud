# Commonboard — Complete Step-by-Step Cloud Deployment Guide

This guide provides **foolproof, click-by-click instructions** to deploy Commonboard to **Render** (Backend & Database) and **Vercel** (Frontend) completely on their free tiers.

---

## 📋 Table of Contents
1. [Required Free Accounts](#1-required-free-accounts)
2. [Step 1: Push Code to Your GitHub Fork](#step-1-push-code-to-your-github-fork)
3. [Step 2: Deploy PostgreSQL Database on Render](#step-2-deploy-postgresql-database-on-render)
4. [Step 3: Deploy Node.js & WebSocket Backend on Render](#step-3-deploy-nodejs--websocket-backend-on-render)
5. [Step 4: Deploy React Frontend on Vercel](#step-4-deploy-react-frontend-on-vercel)
6. [Step 5: End-to-End Live Verification](#step-5-end-to-end-live-verification)
7. [Troubleshooting & Common Pitfalls](#troubleshooting--common-pitfalls)

---

## 1. Required Free Accounts

Ensure you have free accounts on the following platforms:
- **GitHub**: [https://github.com](https://github.com)
- **Render**: [https://render.com](https://render.com) *(Click "Sign in with GitHub")*
- **Vercel**: [https://vercel.com](https://vercel.com) *(Click "Sign in with GitHub")*
- **Google AI Studio**: [https://aistudio.google.com](https://aistudio.google.com) *(For Gemini AI Key)*

> [!NOTE]
> All chosen tiers are **100% Free** ($0 / month). No credit card is required on Render or Vercel for these services.

---

## Step 1: Push Code to Your GitHub Fork

Your local repository has two branches:
- `main`: Holds the original untouched AWS implementation.
- `migration/render-vercel`: Holds the verified, tested Render & Vercel implementation.

### Option A: Push the migration branch directly (Recommended)
Open PowerShell or your terminal in `C:\Users\abhin\Downloads\cloud_project-main`:
```bash
git push -u origin migration/render-vercel
```

### Option B: Merge into main first, then push
```bash
git checkout main
git merge migration/render-vercel
git push -u origin main
```

*(If you haven't linked your GitHub repository yet, run `git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO_NAME>.git` first).*

---

## Step 2: Deploy PostgreSQL Database on Render

1. Open your **Render Dashboard**: [https://dashboard.render.com](https://dashboard.render.com).
2. Click the blue **+ New** button in the top right, then select **PostgreSQL**.
3. Fill in the database settings:

| Field | Enter this exact value |
| :--- | :--- |
| **Name** | `commonboard-db` |
| **Database** | `commonboard` |
| **User** | `commonboard_user` |
| **Region** | `Oregon (US West)` *(or Frankfurt / Singapore if closer to you)* |
| **PostgreSQL Version** | `16` *(Default)* |
| **Instance Type** | **Free** ($0/month) |

4. Click the blue **Create Database** button at the bottom.
5. Wait ~60 seconds until the status shows a green badge: **Available**.
6. Scroll down to the **Connections** section:
   - Find the field labeled **Internal Database URL**.
   - It will look like: `postgres://commonboard_user:password@dpg-xxxx-a:5432/commonboard`
   - Click the **Copy** button next to it. Save this string for Step 3.

---

## Step 3: Deploy Node.js & WebSocket Backend on Render

1. On the Render Dashboard, click the blue **+ New** button in the top right, then select **Web Service**.
2. Select **Build and deploy from a Git repository**, then click **Next**.
3. Find your `commonboard` repository in the list and click **Connect**.
4. Configure the Web Service:

| Setting | Enter this exact value |
| :--- | :--- |
| **Name** | `commonboard-backend` |
| **Region** | Select the **same region** as your database (e.g. `Oregon`) |
| **Branch** | `migration/render-vercel` *(or `main` if merged)* |
| **Root Directory** | Leave blank *(root of repo)* |
| **Runtime** | `Node` |
| **Build Command** | `npm install && npm run build -w frontend` |
| **Start Command** | `node backend/src/server.js` |
| **Instance Type** | **Free** ($0/month) |

5. Scroll down and expand **Advanced**:
   - In **Health Check Path**, enter: `/health`

6. Under the **Environment Variables** section, click **Add Environment Variable** for each of the following:

| Key | Value | Notes |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | Enables production optimizations |
| `PORT` | `10000` | Render default port |
| `DATABASE_URL` | *Paste your Internal Database URL from Step 2* | Connects backend to PostgreSQL |
| `GEMINI_API_KEY` | `<your_gemini_api_key_here>` | Your active Google Gemini API key from AI Studio |
| `GEMINI_MODEL` | `gemini-flash-lite-latest` | Stable multi-modal Gemini model |

7. Click the blue **Deploy Web Service** button.
8. Render will now clone the repo, install dependencies, initialize the database tables, and start the WebSocket server.
9. When the logs display:
   ```text
   Commonboard server listening on http://0.0.0.0:10000
   ```
   and the status badge turns green (**Live**), copy your public Web Service URL at the top of the page.
   - Example URL: `https://commonboard-backend-xxxx.onrender.com`

---

## Step 4: Deploy React Frontend on Vercel

1. Open your **Vercel Dashboard**: [https://vercel.com/dashboard](https://vercel.com/dashboard).
2. Click **Add New...** in the top right, then select **Project**.
3. Under **Import Git Repository**, find your `commonboard` repository and click **Import**.
4. Configure the project:
   - **Project Name:** `commonboard`
   - **Framework Preset:** `Vite` *(Vercel detects this automatically)*
   - **Root Directory:** Leave as `./` *(Vercel reads `vercel.json` at root)*
   - **Build and Output Settings:** Leave default *(Vercel will use `npm run build -w frontend` and output `frontend/dist`)*
5. Expand the **Environment Variables** section and add the following two variables:

| Name | Value | Format Example |
| :--- | :--- | :--- |
| `VITE_WEBSOCKET_URL` | `wss://<YOUR-RENDER-BACKEND-URL>` | `wss://commonboard-backend-xxxx.onrender.com` *(MUST start with `wss://`)* |
| `VITE_API_URL` | `https://<YOUR-RENDER-BACKEND-URL>` | `https://commonboard-backend-xxxx.onrender.com` *(MUST start with `https://`)* |

> [!IMPORTANT]
> Make sure `VITE_WEBSOCKET_URL` starts with `wss://` (secure WebSocket), NOT `https://`. Do NOT include a trailing slash `/` at the end of either URL.

6. Click the blue **Deploy** button.
7. Vercel will build the frontend and deploy it to its global Edge CDN in ~30–45 seconds.
8. Click **Continue to Dashboard** or click your production URL (e.g. `https://commonboard-xxxx.vercel.app`).

---

## Step 5: End-to-End Live Verification

Once deployed, perform this 2-minute validation:

1. **Verify Connection:**
   - Open your Vercel URL.
   - Look at the status indicator in the top right header: it should transition to a pulsating green dot: **connected**.
2. **Verify Single-User Drawing & Persistence:**
   - Select **✎ Pen**, pick a color, and draw a shape.
   - Select **T Text**, type `"Commonboard Live"`, and click the canvas.
   - Notice the footer displays: `Saved · revision 1`.
   - Refresh the page (`F5`): your drawing and text note are completely restored from PostgreSQL!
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

### 3. AI Summarization returns "Gemini could not process the board"
- **Cause:** `GEMINI_MODEL` is set to an unsupported legacy model.
- **Fix:** Ensure `GEMINI_MODEL` in Render Environment Variables is set to `gemini-flash-lite-latest`.

### 4. Database connection error on Render
- **Cause:** Using External Database URL instead of Internal Database URL.
- **Fix:** In Render Dashboard → Web Service → Environment Variables, verify `DATABASE_URL` is using the **Internal Database URL** from `commonboard-db` (both services should be in the same region, e.g. Oregon).
