import { defaultStore } from "../backend/src/store.js";
import { boardId, AppError } from "../backend/src/domain.js";

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env");
  } catch {}
}

const store = defaultStore;

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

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
    return res.status(status).json({
      error: err instanceof AppError ? err.message : "Failed to load board.",
    });
  }
}
