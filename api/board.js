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
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("x-request-id", requestId);

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed. Use GET." });
  }

  try {
    const rawId = req.query.boardId;
    const id = boardId(rawId);
    const clientRevision = req.query.revision !== undefined ? Number(req.query.revision) : null;

    // Fast check: if client already has the latest revision, return unchanged with zero payload overhead
    if (clientRevision !== null && Number.isInteger(clientRevision)) {
      const summary = await store.checkRevision(id);
      if (summary && summary.revision === clientRevision) {
        return res.status(200).json({
          unchanged: true,
          boardId: id,
          revision: summary.revision,
          epoch: summary.epoch,
        });
      }
    }

    const board = await store.getBoard(id, true);
    return res.status(200).json({
      unchanged: false,
      board,
    });
  } catch (err) {
    const status = err instanceof AppError ? err.status : 500;
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        requestId,
        route: "/api/board",
        method: req.method,
        boardId: req.query?.boardId || "unknown",
        error: err.message,
        code: err.code || null,
        status,
        durationMs: Date.now() - startTime,
      }),
    );
    return res.status(status).json({
      error: err instanceof AppError ? err.message : "Failed to load board.",
      requestId,
    });
  }
}
