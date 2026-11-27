import test from "node:test";
import assert from "node:assert/strict";
import { createStore, rowToBoard, createPool } from "../src/store.js";
import { emptyBoard } from "../src/domain.js";

test("createPool configures SSL automatically for neon.tech connection strings", () => {
  const pool = createPool("postgresql://user:pass@ep-cool-snowflake-12345.us-east-2.aws.neon.tech/neondb?sslmode=require");
  assert.ok(pool, "Pool must be created");
  assert.deepEqual(pool.options.ssl, { rejectUnauthorized: false });
});

test("rowToBoard maps SQL columns to domain board attributes correctly", () => {
  const row = {
    board_id: "test-room",
    revision: "5",
    epoch: "epoch-123",
    elements: JSON.stringify([{ id: "stroke-1", tool: "pen", color: "#000000", width: 4, points: [[0, 0]] }]),
    last_clear_id: "clear-1",
    summary_after: "1700000000000",
    summary: "A board summary",
    summary_revision: "4",
    updated_at: new Date("2026-11-28T00:00:00Z"),
  };

  const board = rowToBoard(row);
  assert.equal(board.boardId, "test-room");
  assert.equal(board.revision, 5);
  assert.equal(board.epoch, "epoch-123");
  assert.equal(board.elements.length, 1);
  assert.equal(board.lastClearId, "clear-1");
  assert.equal(board.summary, "A board summary");
  assert.equal(board.summaryRevision, 4);
});

test("in-memory store mode works cleanly without database pool for unit testing", async () => {
  const store = createStore(null);
  const board = await store.getBoard("room-101", true);
  assert.equal(board.boardId, "room-101");
  assert.equal(board.revision, 0);
  assert.equal(board.elements.length, 0);

  const element = {
    id: "stroke-999",
    tool: "pen",
    color: "#183349",
    width: 4,
    points: [[10, 10], [20, 20]],
  };

  const mutated = await store.mutate("room-101", {
    action: "draw",
    requestId: "stroke-999",
    epoch: board.epoch,
    element,
  });

  assert.equal(mutated.revision, 1);
  assert.equal(mutated.elements.length, 1);

  // Deduplication check
  const duplicate = await store.mutate("room-101", {
    action: "draw",
    requestId: "stroke-999",
    epoch: board.epoch,
    element,
  });
  assert.equal(duplicate.revision, 1);

  // Summary cooldown claim
  await store.claimSummary("room-101");
  await assert.rejects(
    () => store.claimSummary("room-101"),
    (err) => err.status === 429,
  );

  // Save summary
  await store.saveSummary("room-101", 1, "Completed summary");
  const reloaded = await store.getBoard("room-101", false);
  assert.equal(reloaded.summary, "Completed summary");
  assert.equal(reloaded.summaryRevision, 1);
});

test("PostgreSQL pool store executes parameterized queries and transactions", async () => {
  let inTx = false;
  const queries = [];
  let boardRow = {
    board_id: "pg-room",
    revision: 0,
    epoch: "epoch-1",
    elements: [],
    last_clear_id: null,
    summary_after: 0,
    summary: null,
    summary_revision: 0,
    updated_at: new Date(),
  };

  const mockClient = {
    query: async (text, params) => {
      queries.push({ text: text.trim().slice(0, 30), params });
      if (text === "BEGIN") {
        inTx = true;
        return {};
      }
      if (text === "COMMIT") {
        inTx = false;
        return {};
      }
      if (text === "ROLLBACK") {
        inTx = false;
        return {};
      }
      if (text.includes("FOR UPDATE")) {
        return { rows: [boardRow] };
      }
      if (text.includes("UPDATE boards")) {
        boardRow = {
          ...boardRow,
          revision: params[1],
          epoch: params[2],
          elements: JSON.parse(params[0]),
        };
        return { rowCount: 1, rows: [boardRow] };
      }
      return { rows: [], rowCount: 0 };
    },
    release: () => {},
  };

  const mockPool = {
    connect: async () => mockClient,
    query: async (text, params) => {
      queries.push({ text: text.trim().slice(0, 30), params });
      if (text.includes("SELECT board_id")) {
        return { rows: [boardRow], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    end: async () => {},
  };

  const store = createStore(mockPool);
  const board = await store.getBoard("pg-room", false);
  assert.equal(board.boardId, "pg-room");
  assert.equal(board.revision, 0);

  const updated = await store.mutate("pg-room", {
    action: "draw",
    requestId: "stroke-123456",
    epoch: board.epoch,
    element: {
      id: "stroke-123456",
      tool: "pen",
      color: "#000000",
      width: 4,
      points: [[0, 0]],
    },
  });

  assert.equal(updated.revision, 1);
  assert.equal(updated.elements.length, 1);
  assert.equal(inTx, false);
  assert.ok(queries.some((q) => q.text === "BEGIN"));
  assert.ok(queries.some((q) => q.text === "COMMIT"));
});

test("database outages propagate instead of returning fabricated data", async () => {
  const failingPool = {
    query: async () => {
      throw new Error("PostgreSQL connection refused");
    },
  };
  const store = createStore(failingPool);
  await assert.rejects(
    () => store.getBoard("room-outage", false),
    /PostgreSQL connection refused/,
  );
});
