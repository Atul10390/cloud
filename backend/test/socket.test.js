import test from "node:test";
import assert from "node:assert/strict";
import { WebSocket } from "ws";
import { createServer } from "../src/server.js";
import { createStore } from "../src/store.js";
import { snapshotAssembler } from "../../frontend/src/protocol.js";

async function withServer(fn) {
  const store = createStore(null); // Clean in-memory store for test
  const server = createServer({ store });
  const httpServer = await server.start(0, "127.0.0.1");
  const port = httpServer.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}`;

  try {
    await fn({ baseUrl, wsUrl, store, server });
  } finally {
    await server.stop();
  }
}

test("health check returns 200 and valid JSON", async () => {
  await withServer(async ({ baseUrl }) => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "ok");
    assert.equal(body.service, "commonboard-backend");
    assert.equal(typeof body.uptime, "number");
  });
});

test("WebSocket rejects missing or malformed boardId", async () => {
  await withServer(async ({ wsUrl }) => {
    const ws = new WebSocket(`${wsUrl}/?boardId=invalid!char`);
    const closed = await new Promise((resolve) => {
      ws.on("close", (code, reason) => resolve({ code, reason: reason.toString() }));
      ws.on("error", () => {});
    });
    assert.equal(closed.code, 1008);
  });
});

test("WebSocket sync loads initial board snapshot", async () => {
  await withServer(async ({ wsUrl }) => {
    const ws = new WebSocket(`${wsUrl}/?boardId=test-room-1`);
    const assemble = snapshotAssembler();

    const snapshot = await new Promise((resolve, reject) => {
      ws.on("open", () => {
        ws.send(JSON.stringify({ action: "sync" }));
      });
      ws.on("message", (data) => {
        const msg = JSON.parse(data.toString());
        const board = assemble(msg);
        if (board) resolve(board);
      });
      ws.on("error", reject);
    });

    assert.equal(snapshot.boardId, "test-room-1");
    assert.equal(snapshot.revision, 0);
    assert.equal(snapshot.elements.length, 0);
    ws.close();
  });
});

test("draw persists, broadcasts to peers in the same room, and ACKs sender", async () => {
  await withServer(async ({ wsUrl }) => {
    const ws1 = new WebSocket(`${wsUrl}/?boardId=collab-room`);
    const ws2 = new WebSocket(`${wsUrl}/?boardId=collab-room`);
    const assemble1 = snapshotAssembler();
    const assemble2 = snapshotAssembler();

    await Promise.all([
      new Promise((r) => ws1.on("open", r)),
      new Promise((r) => ws2.on("open", r)),
    ]);

    // Initial sync on ws1
    ws1.send(JSON.stringify({ action: "sync" }));
    const initialBoard = await new Promise((resolve) => {
      ws1.on("message", (d) => {
        const b = assemble1(JSON.parse(d.toString()));
        if (b) resolve(b);
      });
    });

    const strokeId = "stroke-client-1";
    let ackReceived = false;
    let peerReceived = false;

    await new Promise((resolve, reject) => {
      ws1.on("message", (d) => {
        const msg = JSON.parse(d.toString());
        if (msg.type === "ack" && msg.requestId === strokeId) {
          ackReceived = true;
          if (peerReceived) resolve();
        }
      });

      ws2.on("message", (d) => {
        const msg = JSON.parse(d.toString());
        const b = assemble2(msg);
        if (b && b.elements.some((e) => e.id === strokeId)) {
          peerReceived = true;
          if (ackReceived) resolve();
        }
      });

      ws1.send(
        JSON.stringify({
          action: "draw",
          requestId: strokeId,
          epoch: initialBoard.epoch,
          element: {
            id: strokeId,
            tool: "pen",
            color: "#2563eb",
            width: 4,
            points: [[100, 100], [200, 200]],
          },
        }),
      );
    });

    assert.equal(ackReceived, true);
    assert.equal(peerReceived, true);

    ws1.close();
    ws2.close();
  });
});

test("room isolation ensures drawing in room A does not bleed into room B", async () => {
  await withServer(async ({ wsUrl }) => {
    const wsA = new WebSocket(`${wsUrl}/?boardId=room-alpha`);
    const wsB = new WebSocket(`${wsUrl}/?boardId=room-beta`);
    const assembleA = snapshotAssembler();
    const assembleB = snapshotAssembler();

    await Promise.all([
      new Promise((r) => wsA.on("open", r)),
      new Promise((r) => wsB.on("open", r)),
    ]);

    wsA.send(JSON.stringify({ action: "sync" }));
    const boardA = await new Promise((r) => {
      wsA.on("message", (d) => {
        const b = assembleA(JSON.parse(d.toString()));
        if (b) r(b);
      });
    });

    let bReceivedMessageFromA = false;
    wsB.on("message", (d) => {
      const b = assembleB(JSON.parse(d.toString()));
      if (b && b.elements.some((e) => e.id === "stroke-room-a")) {
        bReceivedMessageFromA = true;
      }
    });

    // Draw on Room A
    wsA.send(
      JSON.stringify({
        action: "draw",
        requestId: "stroke-room-a",
        epoch: boardA.epoch,
        element: {
          id: "stroke-room-a",
          tool: "pen",
          color: "#000000",
          width: 4,
          points: [[0, 0]],
        },
      }),
    );

    // Wait 200ms
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(bReceivedMessageFromA, false);

    wsA.close();
    wsB.close();
  });
});

test("database failure never sends a success ACK", async () => {
  const store = createStore(null);
  store.mutate = async () => {
    throw new Error("Database disk failure");
  };
  const server = createServer({ store });
  const httpServer = await server.start(0, "127.0.0.1");
  const port = httpServer.address().port;
  const ws = new WebSocket(`ws://127.0.0.1:${port}/?boardId=error-room`);

  try {
    await new Promise((r) => ws.on("open", r));
    ws.send(JSON.stringify({ action: "sync" }));

    const received = [];
    ws.on("message", (d) => received.push(JSON.parse(d.toString())));

    ws.send(
      JSON.stringify({
        action: "draw",
        requestId: "stroke-fail",
        epoch: "test-epoch",
        element: {
          id: "stroke-fail",
          tool: "pen",
          color: "#000000",
          width: 2,
          points: [[0, 0]],
        },
      }),
    );

    await new Promise((r) => setTimeout(r, 200));

    assert.ok(!received.some((m) => m.type === "ack"));
    assert.ok(received.some((m) => m.type === "error"));
  } finally {
    ws.close();
    await server.stop();
  }
});
