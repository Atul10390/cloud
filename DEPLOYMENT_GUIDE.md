# Commonboard — Beginner's Cloud Deployment Guide

This guide provides **exact, click-by-click instructions** to deploy your Commonboard application to **Render** and **Vercel** completely free of charge. No prior cloud experience is required.

---

## Prerequisites (Accounts Needed)

Before beginning, ensure you have free accounts on:
1. **GitHub** — [https://github.com](https://github.com)
2. **Render** — [https://render.com](https://render.com) (Sign in using your GitHub account)
3. **Vercel** — [https://vercel.com](https://vercel.com) (Sign in using your GitHub account)
4. **Google AI Studio** — [https://aistudio.google.com](https://aistudio.google.com) (For a free Gemini API key)

---

## Phase 1: Get a Free Google Gemini API Key

1. Go to [https://aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey).
2. Click **Create API key**.
3. Select an existing Google Cloud project or click **Create API key in new project**.
4. Copy the generated key (it looks like `AIzaSy...`). Save it in a safe note. You will use this in Render.

---

## Phase 2: Push Your Project to GitHub

1. Open your terminal in the `cloud_project-main` folder.
2. Ensure you are on the migration branch or main branch:
   ```bash
   git status
   ```
3. If you have not created your GitHub repository yet:
   - Go to [https://github.com/new](https://github.com/new).
   - Enter Repository Name: `commonboard`.
   - Set it to **Public**.
   - Click **Create repository**.
4. Link and push your repository:
   ```bash
   git remote add origin https://github.com/<YOUR_GITHUB_USERNAME>/commonboard.git
   git branch -M main
   git push -u origin main
   ```

---

## Phase 3: Deploy PostgreSQL Database on Render

1. Log into your **Render Dashboard** at [https://dashboard.render.com](https://dashboard.render.com).
2. In the top right corner, click **+ New**, then select **PostgreSQL**.
3. Fill in the following details:
   - **Name:** `commonboard-db`
   - **Database:** `commonboard`
   - **User:** `commonboard_user`
   - **Region:** `Oregon (US West)` (or any region closest to you)
   - **PostgreSQL Version:** `16` (Default)
   - **Instance Type:** Select **Free** ($0 / month).
4. Click the blue **Create Database** button at the bottom.
5. Wait about 60–90 seconds while Render provisions the database.
6. Once the status shows **Available**, scroll down to the **Connections** section:
   - Find **Internal Database URL** (e.g. `postgres://commonboard_user:xxx@dpg-xxx/commonboard`).
   - Copy this URL.

---

## Phase 4: Deploy the Node.js Backend on Render

1. On the Render Dashboard, click **+ New** in the top right corner, then select **Web Service**.
2. Select **Build and deploy from a Git repository**, then click **Next**.
3. Locate your `commonboard` repository and click **Connect**.
4. Configure the Web Service settings:
   - **Name:** `commonboard-backend`
   - **Region:** Select the **same region** as your database (e.g., `Oregon (US West)`).
   - **Branch:** `main` (or `migration/render-vercel`)
   - **Root Directory:** Leave empty (default)
   - **Runtime:** `Node`
   - **Build Command:**
     ```bash
     npm install && npm run build -w frontend
     ```
   - **Start Command:**
     ```bash
     node backend/src/server.js
     ```
   - **Instance Type:** Select **Free** ($0 / month).
5. Scroll down and expand **Advanced**:
   - In **Health Check Path**, enter: `/health`
6. Click **Add Environment Variable** under the **Environment Variables** section and add the following:
   - Key: `NODE_ENV`  
     Value: `production`
   - Key: `DATABASE_URL`  
     Value: Paste the **Internal Database URL** copied from Phase 3.
   - Key: `GEMINI_API_KEY`  
     Value: Paste your **Google Gemini API Key** from Phase 1.
   - Key: `GEMINI_MODEL`  
     Value: `gemini-1.5-flash`
   - Key: `PORT`  
     Value: `10000`
7. Click the blue **Deploy Web Service** button.
8. Render will now clone your repository, install dependencies, run database initialization, and start the WebSocket and Express server.
9. When the logs display `Commonboard server listening on http://0.0.0.0:10000` and the status badge turns green (**Live**), copy your public Web Service URL from the top of the page.
   - Example: `https://commonboard-backend-xxxx.onrender.com`

---

## Phase 5: Deploy the React Frontend on Vercel

1. Log into your **Vercel Dashboard** at [https://vercel.com/dashboard](https://vercel.com/dashboard).
2. Click **Add New...** → **Project**.
3. Under **Import Git Repository**, find your `commonboard` repository and click **Import**.
4. Configure the project settings:
   - **Project Name:** `commonboard`
   - **Framework Preset:** Select **Vite** (Vercel typically detects this automatically).
   - **Root Directory:** Click Edit, type `frontend`, and click Continue (or keep root if deploying via root `vercel.json`).
   - If Root Directory is `frontend`:
     - **Build Command:** `vite build`
     - **Output Directory:** `dist`
   - If Root Directory is `.`:
     - **Build Command:** `npm run build -w frontend`
     - **Output Directory:** `frontend/dist`
5. Expand the **Environment Variables** section and add the two frontend variables:
   - **Name:** `VITE_WEBSOCKET_URL`  
     **Value:** Replace `https://` with `wss://` in your Render backend URL:  
     `wss://commonboard-backend-xxxx.onrender.com`
   - **Name:** `VITE_API_URL`  
     **Value:** Your Render backend URL with `https://`:  
     `https://commonboard-backend-xxxx.onrender.com`
6. Click the blue **Deploy** button.
7. Wait 30–60 seconds. Vercel will build the frontend assets and deploy them globally to its Edge CDN.
8. Click **Continue to Dashboard** or click your deployment preview URL (e.g., `https://commonboard-xxxx.vercel.app`).

---

## Phase 6: Verify Live Deployment

1. Open your live Vercel URL in your browser.
2. Verify the top right status indicator:
   - It should transition from **connecting** to **connected** (with a green pulsating dot).
3. **Test One User:**
   - Draw with the pen, change colors, adjust size.
   - Click the canvas to place a text note.
   - Confirm the footer displays *"Saved · revision 1"*.
   - Refresh the page: your drawings and notes remain intact!
4. **Test Real-Time Collaboration:**
   - Click **Copy invite link ↗**.
   - Open an incognito window or open the link on your mobile phone.
   - Draw in one window: watch it appear immediately in the other window in real-time!
5. **Test AI Summarization:**
   - Click **✧ Summarize board**.
   - Within 2–4 seconds, Google Gemini returns a structured summary in the right sidebar.

---

## Troubleshooting Common Issues

### 1. Connection status says "Setup required"
- **Cause:** `VITE_WEBSOCKET_URL` is missing or contains default placeholders.
- **Fix:** In your Vercel project settings → **Environment Variables**, ensure `VITE_WEBSOCKET_URL` is set to `wss://your-backend.onrender.com`. Then trigger a redeploy from **Deployments** → **Redeploy**.

### 2. Connection status says "reconnecting" on first load
- **Cause:** Render free-tier services spin down after 15 minutes of inactivity (sleep mode).
- **Fix:** Wait 30–45 seconds for Render to wake up the backend. Once active, the client automatically reconnects without needing a page refresh.

### 3. Summarization returns "Gemini API key is not configured"
- **Cause:** `GEMINI_API_KEY` was not added in Render environment variables.
- **Fix:** Open Render Dashboard → Web Service → **Environment**, add `GEMINI_API_KEY`, and click **Save Changes**. Render will automatically restart the service.
