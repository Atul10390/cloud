import test from "node:test";
import assert from "node:assert/strict";
import healthHandler from "../api/health.js";
import boardHandler from "../api/board.js";
import mutateHandler from "../api/mutate.js";

function mockReqRes({ method = "GET", query = {}, body = null } = {}) {
  const headers = {};
  let statusCode = 200;
  let responseBody = null;

  const req = {
    method,
    query,
    body,
    headers: {},
  };

  const res = {
    setHeader: (k, v) => {
      headers[k] = v;
    },
    status: (code) => {
      statusCode = code;
      return res;
    },
    json: (data) => {
      responseBody = data;
      return res;
    },
    end: () => res,
  };

  return { req, res, getStatus: () => statusCode, getBody: () => responseBody, getHeaders: () => headers };
}

test("api/health handler returns 200 and service metadata", async () => {
  const { req, res, getStatus, getBody } = mockReqRes({ method: "GET" });
  await healthHandler(req, res);
  assert.equal(getStatus(), 200);
  assert.equal(getBody().status, "ok");
  assert.equal(getBody().service, "commonboard-vercel-serverless");
});

test("api/board handler creates empty board and returns unchanged on matching revision", async () => {
  const boardId = `serverless-test-${Date.now()}`;

  // 1. Initial load
  const load1 = mockReqRes({ method: "GET", query: { boardId } });
  await boardHandler(load1.req, load1.res);
  assert.equal(load1.getStatus(), 200);
  assert.equal(load1.getBody().unchanged, false);
  const board = load1.getBody().board;
  assert.equal(board.boardId, boardId);
  assert.equal(board.revision, 0);

  // 2. Poll with matching revision (0) -> should return unchanged: true
  const load2 = mockReqRes({ method: "GET", query: { boardId, revision: "0" } });
  await boardHandler(load2.req, load2.res);
  assert.equal(load2.getStatus(), 200);
  assert.equal(load2.getBody().unchanged, true);
  assert.equal(load2.getBody().revision, 0);
});

test("api/mutate handler persists strokes, ACKs request, and syncs across simulated instances", async () => {
  const boardId = `sim-instance-${Date.now()}`;

  // Initial load on Client A
  const clientAInit = mockReqRes({ method: "GET", query: { boardId } });
  await boardHandler(clientAInit.req, clientAInit.res);
  const initialBoard = clientAInit.getBody().board;

  // Client A draws a stroke
  const strokeId = "stroke-client-a-123";
  const drawReq = mockReqRes({
    method: "POST",
    body: {
      boardId,
      action: "draw",
      requestId: strokeId,
      epoch: initialBoard.epoch,
      element: {
        id: strokeId,
        tool: "pen",
        color: "#2563eb",
        width: 4,
        points: [[10, 10], [50, 50]],
      },
    },
  });

  await mutateHandler(drawReq.req, drawReq.res);
  assert.equal(drawReq.getStatus(), 200);
  assert.equal(drawReq.getBody().ack, true);
  assert.equal(drawReq.getBody().revision, 1);
  assert.equal(drawReq.getBody().board.elements.length, 1);

  // Client B polls for updates (carrying old revision 0)
  const clientBPoll = mockReqRes({ method: "GET", query: { boardId, revision: "0" } });
  await boardHandler(clientBPoll.req, clientBPoll.res);
  assert.equal(clientBPoll.getStatus(), 200);
  assert.equal(clientBPoll.getBody().unchanged, false);
  assert.equal(clientBPoll.getBody().board.revision, 1);
  assert.equal(clientBPoll.getBody().board.elements[0].id, strokeId);

  // Client B also polls again with current revision (1) -> returns unchanged: true
  const clientBIdle = mockReqRes({ method: "GET", query: { boardId, revision: "1" } });
  await boardHandler(clientBIdle.req, clientBIdle.res);
  assert.equal(clientBIdle.getStatus(), 200);
  assert.equal(clientBIdle.getBody().unchanged, true);
});

test("api/mutate rejects mismatched element IDs and handles clear action safely", async () => {
  const boardId = `clear-test-${Date.now()}`;

  const init = mockReqRes({ method: "GET", query: { boardId } });
  await boardHandler(init.req, init.res);
  const initialBoard = init.getBody().board;

  // Draw a stroke
  const strokeId = "stroke-xyz-123456";
  await mutateHandler(
    mockReqRes({
      method: "POST",
      body: {
        boardId,
        action: "draw",
        requestId: strokeId,
        epoch: initialBoard.epoch,
        element: { id: strokeId, tool: "pen", color: "#000000", width: 2, points: [[0, 0]] },
      },
    }).req,
    mockReqRes().res,
  );

  // Invalid draw (mismatched requestId and element.id)
  const invalidDraw = mockReqRes({
    method: "POST",
    body: {
      boardId,
      action: "draw",
      requestId: "request-mismatch",
      epoch: initialBoard.epoch,
      element: { id: "different-id", tool: "pen", color: "#000000", width: 2, points: [[0, 0]] },
    },
  });
  await mutateHandler(invalidDraw.req, invalidDraw.res);
  assert.equal(invalidDraw.getStatus(), 400);

  // Clear board
  const clearReq = mockReqRes({
    method: "POST",
    body: {
      boardId,
      action: "clear",
      requestId: "clear-operation-99",
      epoch: initialBoard.epoch,
    },
  });
  await mutateHandler(clearReq.req, clearReq.res);
  assert.equal(clearReq.getStatus(), 200);
  assert.equal(clearReq.getBody().board.elements.length, 0);
  assert.notEqual(clearReq.getBody().board.epoch, initialBoard.epoch);
});

test("api endpoints enforce HTTP methods, error structures, and request IDs", async () => {
  // Method 405 checks
  const postBoard = mockReqRes({ method: "POST" });
  await boardHandler(postBoard.req, postBoard.res);
  assert.equal(postBoard.getStatus(), 405);

  const getMutate = mockReqRes({ method: "GET" });
  await mutateHandler(getMutate.req, getMutate.res);
  assert.equal(getMutate.getStatus(), 405);

  // Invalid boardId on GET /api/board
  const invalidId = mockReqRes({ method: "GET", query: { boardId: "short" } });
  await boardHandler(invalidId.req, invalidId.res);
  assert.equal(invalidId.getStatus(), 400);
  assert.ok(invalidId.getBody().requestId);
  assert.match(invalidId.getBody().error, /Board ID must contain/);
});
