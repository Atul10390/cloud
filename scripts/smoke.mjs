import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { snapshotAssembler } from "../frontend/src/protocol.js";

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env");
  } catch {}
}

const endpoint = process.env.WEBSOCKET_URL || "ws://127.0.0.1:3000";
if (!endpoint.startsWith("ws://") && !endpoint.startsWith("wss://")) {
  throw new Error("Set WEBSOCKET_URL to the ws:// or wss:// server URL.");
}

const boardId = `smoke-${randomUUID().slice(0, 8)}`;
const clients = [];

async function connect() {
  const url = new URL(endpoint);
  url.searchParams.set("boardId", boardId);
  const socket = new WebSocket(url.toString());
  const assemble = snapshotAssembler();
  const client = {
    socket,
    board: null,
    errors: [],
    send: (message) => socket.send(JSON.stringify(message)),
  };
  clients.push(client);

  socket.addEventListener("message", (event) => {
    const m = JSON.parse(event.data);
    if (m.type === "error") client.errors.push(m.message);
    const board = assemble(m);
    if (board && (!client.board || board.revision >= client.board.revision)) {
      client.board = board;
    }
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Connect timeout")), 10000);
    socket.addEventListener(
      "open",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
    socket.addEventListener(
      "error",
      (err) => {
        clearTimeout(timer);
        reject(new Error("WebSocket connection failed: " + (err.message || "")));
      },
      { once: true },
    );
  });

  client.send({ action: "sync" });
  await until(() => client.board, "initial snapshot");
  return client;
}

async function until(predicate, label) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(
    `Timed out: ${label}. Server errors: ${clients.flatMap((c) => c.errors).join("; ")}`,
  );
}

try {
  console.log(`Connecting smoke test clients to ${endpoint} with room ${boardId}...`);
  const a = await connect();
  const b = await connect();

  const id = `text-${randomUUID().slice(0, 8)}`;
  a.send({
    action: "draw",
    requestId: id,
    epoch: a.board.epoch,
    element: {
      id,
      tool: "text",
      color: "#183349",
      width: 24,
      x: 120,
      y: 140,
      text: "Milestone: Commonboard migration to Render & Vercel.",
    },
  });

  await until(
    () => b.board && b.board.elements.some((e) => e.id === id),
    "two-user broadcast",
  );

  const strokeId = `stroke-${randomUUID().slice(0, 8)}`;
  b.send({
    action: "draw",
    requestId: strokeId,
    epoch: b.board.epoch,
    element: {
      id: strokeId,
      tool: "pen",
      color: "#0d9488",
      width: 4,
      points: [
        [100, 180],
        [400, 180],
      ],
    },
  });

  await until(
    () =>
      a.board &&
      b.board &&
      a.board.elements.length === 2 &&
      b.board.elements.length === 2,
    "bidirectional drawing",
  );

  if (process.env.RUN_SUMMARY === "1" && process.env.GEMINI_API_KEY) {
    const restUrl = process.env.REST_API_URL || "http://127.0.0.1:3000";
    const response = await fetch(`${restUrl.replace(/\/$/, "")}/summarize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ boardId }),
      signal: AbortSignal.timeout(30000),
    });
    assert.equal(response.status, 200, await response.clone().text());
    const data = await response.json();
    assert.ok(data.summary);
    console.log("PASS: live Gemini summary:", data.summary.slice(0, 80) + "...");
  }

  a.socket.close();
  const rejoined = await connect();
  assert.equal(rejoined.board.elements.length, 2);

  b.send({ action: "clear", requestId: `clear-${randomUUID().slice(0, 8)}`, epoch: b.board.epoch });
  await until(
    () =>
      b.board &&
      rejoined.board &&
      b.board.elements.length === 0 &&
      rejoined.board.elements.length === 0,
    "clear broadcast",
  );

  console.log(
    `PASS: live two-client broadcast, persistence, reconnect and clear. Room: ${boardId}`,
  );
} finally {
  for (const c of clients) {
    try {
      c.socket.close();
    } catch {}
  }
}
