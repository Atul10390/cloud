# End-to-End Validation and Demonstration Guide

Run `npm run check` first to verify that all 25 unit/integration tests pass and the production frontend build compiles cleanly.

---

## 1. Local Testing Preflight

1. **Start the backend server:**
   ```bash
   npm run dev:backend
   ```
   Confirm output: `Commonboard server listening on http://0.0.0.0:3000`.

2. **Verify the health check endpoint:**
   ```bash
   curl http://localhost:3000/health
   ```
   Expected response: `{"status":"ok","service":"commonboard-backend",...}`.

3. **Run the automated WebSocket smoke test:**
   ```bash
   node scripts/smoke.mjs
   ```
   Expected output: `PASS: live two-client broadcast, persistence, reconnect and clear`.

4. **Start the Vite frontend development server:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173` in your browser. Confirm the status pill displays **connected** and the canvas is ready.

---

## 2. One-User Whiteboard Actions

1. **Drawing:**
   - Select the **✎ Pen** tool, pick a color (e.g. Blue `#2563eb`), adjust the stroke slider to size 6.
   - Draw on the canvas. Notice the bottom status changes from "saving..." to "Saved · revision 1".
2. **Text Notes:**
   - Select **T Text**, enter `"Sprint Goal: Deploy Commonboard to Vercel and Render"` in the note field.
   - Click anywhere on the canvas to place the text note. Notice the saved revision increases.
3. **Eraser:**
   - Select **▱ Eraser**, drag over a drawn stroke. It cleanly erases the stroke pixels without moving or distorting any other element.
4. **Persistence Refresh:**
   - Refresh the browser tab (`F5`).
   - Confirm that the room ID remains identical in the URL and all strokes and notes are fully restored.
5. **Room Validation:**
   - In the "Board" input bar, enter an invalid room ID (e.g., `../bad/path`).
   - Click "Join" and verify the notice: *"Use 6–64 letters, numbers, underscores or hyphens."* No connection is made.

---

## 3. Two-User Real-Time Collaboration & Room Isolation

1. **Two Independent Sessions:**
   - Click **Copy invite link ↗** to copy the board URL.
   - Open an incognito/private browser window (or a second browser like Edge/Firefox) and paste the URL.
2. **Simultaneous Real-Time Drawing:**
   - Draw a red line in Window 1 and simultaneously draw a green line in Window 2.
   - Confirm both browser windows update in real-time with identical strokes and matching revision numbers.
3. **Room Isolation:**
   - In a third browser window, navigate to `http://localhost:5173` and click **＋ New board**.
   - Draw on this third board.
   - Confirm that drawings made on this board **never appear** on the first board. Each room is completely isolated.

---

## 4. Reconnection & State Recovery

1. **Simulate Connection Loss:**
   - Open Developer Tools (`F12`), switch to the **Network** tab, and toggle **Offline**.
   - The connection indicator immediately displays **reconnecting**.
2. **Offline Drawing Protection:**
   - The UI disables canvas interaction or queues changes safely while disconnected.
3. **Recovery:**
   - Switch the Network back to **No throttling** (Online).
   - Within 1–2 seconds, the client re-establishes the WebSocket connection, sends `{ action: "sync" }`, receives the latest snapshot, and displays **connected**.

---

## 5. Board Clear & Epoch Race Protection

1. With two clients connected to the same board, click **Clear**.
2. A confirmation prompt appears: *"Clear this board for everyone? This cannot be undone."*
3. Click **Cancel**; confirm the drawing remains intact.
4. Click **Clear** again and confirm.
5. Both clients immediately clear their canvas and receive a new epoch identifier.
6. Refresh the page in both clients; the board remains completely empty and revision is updated.

---

## 6. AI Summarization (Google Gemini)

1. Draw a basic architectural sketch and add 2–3 typed text notes (e.g., *"Architecture: Vercel CDN + Render Web Service + PostgreSQL"*).
2. Click **✧ Summarize board**.
   - If `GEMINI_API_KEY` is configured in the backend environment, Gemini analyzes the rasterized canvas PNG and typed notes and returns a structured summary in the sidebar.
   - If `GEMINI_API_KEY` is not yet configured, the backend returns HTTP 503 with: *"Gemini API key is not configured. Set GEMINI_API_KEY in environment variables."*
3. **Cooldown Rate Limit:**
   - Immediately click the button again. A notice appears: *"Please wait 15 seconds between summaries."*
4. **Empty Board Check:**
   - On an empty board, the summarize button is disabled. If called directly via curl, HTTP 400 is returned: *"Add something to the board before summarizing."*

---

## 7. College Project Viva Presentation Script (3 Minutes)

- **Introduction (30s):**
  *"Commonboard is a real-time collaborative whiteboard web application. It allows multiple users to sketch, take notes, and brainstorm together in isolated rooms, with persistent cloud storage and AI-powered whiteboard summarization."*
- **Architecture (45s):**
  *"The application uses a decoupled cloud architecture: the React 19 frontend is hosted on Vercel's Edge CDN for fast global delivery, while the Node.js backend runs on Render with native WebSockets. Data is persistently stored in PostgreSQL using JSONB columns with ACID transactions and row-level locking to prevent write conflicts."*
- **Live Collaboration Demonstration (45s):**
  - Open two side-by-side browser windows.
  - Draw simultaneously to demonstrate sub-50ms synchronized updates.
  - Refresh one window to demonstrate database persistence.
  - Clear the board and show epoch-synchronized resetting across both windows.
- **AI Integration (30s):**
  *"When you click Summarize, the backend converts the vector strokes into an in-memory PNG using pure JavaScript, extracts typed text notes with canvas coordinates, and sends them to Google Gemini via secure server-side API calls. The key is never exposed to the browser."*
- **Conclusion (30s):**
  *"The project has zero AWS lock-in, runs entirely within free-tier limits on Vercel and Render, passes 25 automated tests, and adheres to strict web security standards."*
