import pg from "pg";
import { emptyBoard, applyOperation, AppError } from "./domain.js";

const { Pool } = pg;

export function rowToBoard(row) {
  if (!row) return null;
  return {
    boardId: row.board_id,
    revision: Number(row.revision),
    epoch: row.epoch,
    elements: Array.isArray(row.elements)
      ? row.elements
      : typeof row.elements === "string"
        ? JSON.parse(row.elements)
        : [],
    lastClearId: row.last_clear_id || undefined,
    summaryAfter: row.summary_after ? Number(row.summary_after) : 0,
    summary: row.summary || undefined,
    summaryRevision: row.summary_revision ? Number(row.summary_revision) : 0,
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : String(row.updated_at),
  };
}

export function createPool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "DATABASE_URL environment variable is required in production.",
      );
    }
    return null;
  }
  const isSsl =
    connectionString.includes("neon.tech") ||
    connectionString.includes("render.com") ||
    connectionString.includes("sslmode=require") ||
    process.env.PGSSLMODE === "require" ||
    process.env.NODE_ENV === "production";

  return new Pool({
    connectionString,
    ssl: isSsl ? { rejectUnauthorized: false } : false,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
}

export function createStore(pool = createPool()) {
  // In-memory backing store only for non-production environments when pool is omitted
  const memoryBoards = new Map();

  let initPromise = null;

  async function ensureInitialized() {
    if (!pool) return;
    if (!initPromise) {
      initPromise = (async () => {
        if (typeof pool.connect === "function") {
          const client = await pool.connect();
          try {
            await client.query(`
              CREATE TABLE IF NOT EXISTS boards (
                board_id VARCHAR(64) PRIMARY KEY,
                revision INTEGER NOT NULL DEFAULT 0,
                epoch VARCHAR(64) NOT NULL,
                elements JSONB NOT NULL DEFAULT '[]'::jsonb,
                last_clear_id VARCHAR(64),
                summary_after BIGINT DEFAULT 0,
                summary TEXT,
                summary_revision INTEGER DEFAULT 0,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
              );
              CREATE INDEX IF NOT EXISTS idx_boards_updated_at ON boards (updated_at);
            `);
          } catch (err) {
            initPromise = null;
            throw err;
          } finally {
            if (client && typeof client.release === "function") {
              client.release();
            }
          }
        } else if (typeof pool.query === "function") {
          try {
            await pool.query(`
              CREATE TABLE IF NOT EXISTS boards (
                board_id VARCHAR(64) PRIMARY KEY,
                revision INTEGER NOT NULL DEFAULT 0,
                epoch VARCHAR(64) NOT NULL,
                elements JSONB NOT NULL DEFAULT '[]'::jsonb,
                last_clear_id VARCHAR(64),
                summary_after BIGINT DEFAULT 0,
                summary TEXT,
                summary_revision INTEGER DEFAULT 0,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
              );
              CREATE INDEX IF NOT EXISTS idx_boards_updated_at ON boards (updated_at);
            `);
          } catch (err) {
            initPromise = null;
            throw err;
          }
        }
      })();
    }
    return initPromise;
  }

  async function initDb() {
    return ensureInitialized();
  }

  async function getBoard(id, create = false) {
    if (!pool) {
      if (memoryBoards.has(id)) return memoryBoards.get(id);
      if (!create) {
        throw new AppError(
          "Board not found. Open it in the whiteboard first.",
          404,
        );
      }
      const item = emptyBoard(id);
      memoryBoards.set(id, item);
      return item;
    }

    await ensureInitialized();

    const res = await pool.query(
      `SELECT board_id, revision, epoch, elements, last_clear_id, summary_after, summary, summary_revision, updated_at
       FROM boards WHERE board_id = $1`,
      [id],
    );

    if (res.rows.length > 0) {
      return rowToBoard(res.rows[0]);
    }

    if (!create) {
      throw new AppError(
        "Board not found. Open it in the whiteboard first.",
        404,
      );
    }

    const item = emptyBoard(id);
    const insertRes = await pool.query(
      `INSERT INTO boards (board_id, revision, epoch, elements, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (board_id) DO NOTHING
       RETURNING board_id, revision, epoch, elements, last_clear_id, summary_after, summary, summary_revision, updated_at`,
      [
        item.boardId,
        item.revision,
        item.epoch,
        JSON.stringify(item.elements),
        item.updatedAt,
      ],
    );

    if (insertRes.rows.length > 0) {
      return rowToBoard(insertRes.rows[0]);
    }

    // Another client inserted it simultaneously
    return getBoard(id, false);
  }

  async function mutate(id, message) {
    if (!pool) {
      const before = await getBoard(id, true);
      const after = applyOperation(before, message);
      memoryBoards.set(id, after);
      return after;
    }

    await ensureInitialized();

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query(
        `SELECT board_id, revision, epoch, elements, last_clear_id, summary_after, summary, summary_revision, updated_at
         FROM boards WHERE board_id = $1 FOR UPDATE`,
        [id],
      );

      let before;
      if (res.rows.length === 0) {
        const item = emptyBoard(id);
        await client.query(
          `INSERT INTO boards (board_id, revision, epoch, elements, updated_at)
           VALUES ($1, $2, $3, $4::jsonb, $5)
           ON CONFLICT (board_id) DO NOTHING`,
          [
            item.boardId,
            item.revision,
            item.epoch,
            JSON.stringify(item.elements),
            item.updatedAt,
          ],
        );
        const lockRes = await client.query(
          `SELECT board_id, revision, epoch, elements, last_clear_id, summary_after, summary, summary_revision, updated_at
           FROM boards WHERE board_id = $1 FOR UPDATE`,
          [id],
        );
        before = rowToBoard(lockRes.rows[0]);
      } else {
        before = rowToBoard(res.rows[0]);
      }

      const after = applyOperation(before, message);
      if (before === after) {
        await client.query("COMMIT");
        return after;
      }

      const updateRes = await client.query(
        `UPDATE boards
         SET elements = $1::jsonb,
             revision = $2,
             epoch = $3,
             last_clear_id = $4,
             updated_at = $5
         WHERE board_id = $6 AND revision = $7
         RETURNING board_id`,
        [
          JSON.stringify(after.elements),
          after.revision,
          after.epoch,
          after.lastClearId || null,
          after.updatedAt,
          id,
          before.revision,
        ]
      );

      if (updateRes.rowCount === 0) {
        await client.query("ROLLBACK");
        throw new AppError("Board is busy. Please try again.", 409);
      }

      await client.query("COMMIT");
      return after;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async function claimSummary(id) {
    const now = Date.now();
    const nextCooldown = now + 15000;

    if (!pool) {
      const board = await getBoard(id, false);
      if (board.summaryAfter && board.summaryAfter > now) {
        throw new AppError("Please wait 15 seconds between summaries.", 429);
      }
      board.summaryAfter = nextCooldown;
      board.revision += 1;
      return;
    }

    await ensureInitialized();

    const res = await pool.query(
      `UPDATE boards
       SET summary_after = $1, revision = revision + 1, updated_at = NOW()
       WHERE board_id = $2 AND (summary_after IS NULL OR summary_after <= $3)
       RETURNING revision`,
      [nextCooldown, id, now],
    );

    if (res.rowCount === 0) {
      const exists = await pool.query(
        `SELECT board_id, summary_after FROM boards WHERE board_id = $1`,
        [id],
      );
      if (exists.rows.length === 0) {
        throw new AppError(
          "Board not found. Open it in the whiteboard first.",
          404,
        );
      }
      throw new AppError("Please wait 15 seconds between summaries.", 429);
    }
  }

  async function saveSummary(id, revision, summary) {
    if (!pool) {
      if (memoryBoards.has(id)) {
        const b = memoryBoards.get(id);
        b.summary = summary;
        b.summaryRevision = revision;
      }
      return;
    }

    await ensureInitialized();

    await pool.query(
      `UPDATE boards
       SET summary = $1, summary_revision = $2, updated_at = NOW()
       WHERE board_id = $3`,
      [summary, revision, id],
    );
  }

  async function checkRevision(id) {
    if (!pool) {
      if (memoryBoards.has(id)) {
        const b = memoryBoards.get(id);
        return { revision: b.revision, epoch: b.epoch };
      }
      return null;
    }

    await ensureInitialized();

    const res = await pool.query(
      `SELECT revision, epoch FROM boards WHERE board_id = $1`,
      [id],
    );
    if (res.rows.length === 0) return null;
    return { revision: Number(res.rows[0].revision), epoch: res.rows[0].epoch };
  }

  async function close() {
    initPromise = null;
    if (pool) {
      await pool.end();
    }
  }

  return {
    initDb,
    getBoard,
    checkRevision,
    mutate,
    claimSummary,
    saveSummary,
    close,
  };
}

export const defaultStore = createStore();
