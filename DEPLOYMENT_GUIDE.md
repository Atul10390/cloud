# Commonboard — Complete Vercel Serverless Deployment Guide

This guide provides **click-by-click instructions** to deploy Commonboard to **Vercel** with a free **Neon PostgreSQL Database**.

This setup runs **100% free of charge with ZERO credit card verification required**.

---

## 📋 Table of Contents
1. [Required Free Accounts](#1-required-free-accounts)
2. [Step 1: Create Free PostgreSQL Database on Neon](#step-1-create-free-postgresql-database-on-neon)
3. [Step 2: Push Code to Your GitHub Repository](#step-2-push-code-to-your-github-repository)
4. [Step 3: Deploy to Vercel (Single Project)](#step-3-deploy-to-vercel-single-project)
5. [Step 4: End-to-End Live Verification](#step-4-end-to-end-live-verification)
6. [Troubleshooting & Common Pitfalls](#troubleshooting--common-pitfalls)

---

## 1. Required Free Accounts

You only need accounts on these platforms (all can be accessed using your single GitHub account):
- **GitHub**: [https://github.com](https://github.com)
- **Neon**: [https://neon.tech](https://neon.tech) *(Sign up with GitHub — **No credit card requested**)*
- **Vercel**: [https://vercel.com](https://vercel.com) *(Sign in with GitHub — **No credit card requested**)*
- **Google AI Studio**: [https://aistudio.google.com](https://aistudio.google.com) *(For free Gemini AI Key)*

---

## Step 1: Create Free PostgreSQL Database on Neon

1. Open **Neon**: [https://neon.tech](https://neon.tech).
2. Click **Sign up** and choose **Continue with GitHub**. (Instant access, no billing verification).
3. In the project creation modal:
   - **Project Name:** `commonboard`
   - **Database Name:** `neondb` (Default)
   - **Region:** `US East (Ohio)` or `Asia Pacific (Singapore)`
   - Click **Create project**.
4. In your project dashboard under **Connection Details**:
   - Ensure the dropdown shows **Postgres** connection string.
   - Click the **Copy** button to copy your connection string.
   - It will look like:
     ```text
     postgresql://neondb_owner:npg_xxxx@ep-cool-snowflake-xxxx.us-east-2.aws.neon.tech/neondb?sslmode=require
     ```
   - Save this URL string. You will paste it into Vercel in Step 3.

> [!NOTE]
> Commonboard automatically initializes the database tables and indexes (`CREATE TABLE IF NOT EXISTS boards ...`) when the first API request arrives. You do not need to run manual SQL queries.

---

## Step 2: Push Code to Your GitHub Repository

Ensure your local repository is synced with your GitHub repository:
```bash
git push -u origin main
```

---

## Step 3: Deploy to Vercel (Single Project)

1. Open your **Vercel Dashboard**: [https://vercel.com/dashboard](https://vercel.com/dashboard).
2. Click the blue **Add New...** button in the top right, then select **Project**.
3. Under **Import Git Repository**, find your `cloud` repository and click **Import**.
4. Configure the project settings:
   - **Project Name:** `commonboard`
   - **Framework Preset:** `Vite` *(detected automatically)*
   - **Root Directory:** Leave as `./` *(Vercel reads `vercel.json` at root)*
   - **Build and Output Settings:** Leave default *(Vercel executes `npm run build -w frontend` and outputs `frontend/dist`)*
5. Expand the **Environment Variables** section and add the following two variables:

| Key | Value | Notes |
| :--- | :--- | :--- |
| `DATABASE_URL` | *Paste your Neon Connection String from Step 1* | Connects Vercel Functions to Neon PostgreSQL with SSL |
| `GEMINI_API_KEY` | *Paste your key from Google AI Studio* | Enables multi-modal whiteboard AI summarization |
| `GEMINI_MODEL` | `gemini-flash-lite-latest` | Stable multi-modal Gemini model (default) |

> [!TIP]
> Notice: You do **NOT** need to configure `VITE_API_URL` or `VITE_WEBSOCKET_URL`! Because both the frontend and serverless API functions (`/api/*`) are deployed within the same Vercel project, the frontend automatically uses same-origin relative paths with zero configuration.

6. Click the blue **Deploy** button.
7. Vercel will install dependencies, build the frontend SPA, compile serverless functions in `api/`, and deploy everything to its global Edge Network in ~30–45 seconds.
8. Click **Continue to Dashboard** or click your production URL (e.g. `https://commonboard-xxxx.vercel.app`).

---

## Step 4: End-to-End Live Verification

Once deployed, perform this 2-minute validation:

1. **Verify Connection:**
   - Open your Vercel URL.
   - The status indicator in the top right header shows a pulsating green dot: **connected**.
2. **Verify Single-User Drawing & Persistence:**
   - Select **✎ Pen**, pick a color, and draw a diagram.
   - Select **T Text**, type `"Vercel Serverless Live"`, and click the canvas.
   - Notice the footer displays: `Saved · revision 1`.
   - Refresh the page (`F5`): your drawings and text note are completely restored from Neon PostgreSQL!
3. **Verify Two-User Real-Time Collaboration:**
   - Click **Copy invite link ↗**.
   - Open an incognito browser window or open the link on your smartphone.
   - Draw in Window 1: it appears in Window 2 within ~1 second via adaptive revision polling!
4. **Verify AI Whiteboard Summarization:**
   - Click the purple **✧ Summarize board** button on the right sidebar.
   - Within 2–4 seconds, Google Gemini returns a structured summary of your notes and sketches.
5. **Verify Clear Board:**
   - Click **Clear**, confirm the modal. Both windows clear simultaneously with an epoch reset.

---

## 🛠️ Troubleshooting & Common Pitfalls

### 1. Board shows "Connecting..." or database error
- **Cause:** `DATABASE_URL` is missing or incorrect in Vercel.
- **Fix:** Go to Vercel Dashboard → Project Settings → **Environment Variables**, verify `DATABASE_URL` has the full `postgresql://...` connection string with `?sslmode=require`. Then go to **Deployments** → **Redeploy**.

### 2. AI Summarization returns "Gemini API key is not configured"
- **Cause:** `GEMINI_API_KEY` was not added in Vercel environment variables.
- **Fix:** In Vercel Project Settings → Environment Variables, add `GEMINI_API_KEY` with your key from Google AI Studio. Redeploy the project.

### 3. Rate limiting notice on AI Summarization
- **Explanation:** To protect against abuse and respect Google Gemini free quotas, a 15-second cooldown lock is enforced per board. Wait 15 seconds before requesting another summary.
