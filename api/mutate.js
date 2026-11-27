import { defaultStore } from "../backend/src/store.js";
import { boardId, AppError } from "../backend/src/domain.js";

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env");
  } catch {}
}

const store = defaultStore;

export default async function handler(req, res) {
  const startTime = Date.now();
  const requestId =
    req.headers["x-request-id"] ||
    req.headers["x-vercel-id"] ||
    crypto.randomUUID();

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("x-request-id", requestId);

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const id = boardId(body.boardId);

    if (!["draw", "clear", "sync"].includes(body.action)) {
      throw new AppError("Invalid action. Use draw, clear, or sync.", 400);
    }

    if (body.action === "sync") {
      const board = await store.getBoard(id, true);
      return res.status(200).json({ ok: true, board });
    }

    if (typeof body.requestId !== "string" || !/^[a-zA-Z0-9_-]{10,64}$/.test(body.requestId)) {
      throw new AppError("Invalid request ID.", 400);
    }

    if (body.action === "draw" && body.requestId !== body.element?.id) {
      throw new AppError("Request ID and element ID must match.", 400);
    }

    // Persist mutation with row-locking and CAS in Neon PostgreSQL
    const updatedBoard = await store.mutate(id, body);

    return res.status(200).json({
      ok: true,
      ack: true,
      requestId: body.requestId,
      revision: updatedBoard.revision,
      epoch: updatedBoard.epoch,
      board: updatedBoard,
    });
  } catch (err) {
    const status = err instanceof AppError ? err.status : 500;
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        requestId,
        route: "/api/mutate",
        method: req.method,
        action: req.body?.action,
        boardId: req.body?.boardId || "unknown",
        error: err.message,
        code: err.code || null,
        status,
        durationMs: Date.now() - startTime,
      }),
    );
    return res.status(status).json({
      error: err instanceof AppError ? err.message : "Failed to apply board mutation.",
      requestId: req.body?.requestId || requestId,
    });
  }
}
