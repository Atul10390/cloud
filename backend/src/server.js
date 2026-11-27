import http from "node:http";
import express from "express";
import cors from "cors";
import { WebSocketServer, WebSocket } from "ws";
import { createStore } from "./store.js";
import { boardId, snapshotFrames, AppError } from "./domain.js";
import { summaryHandler } from "./summary.js";

// Load local .env file if available (Node.js 20.12+)
if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env");
  } catch {}
}

export function createServer({
  store = createStore(),
  summary = summaryHandler({ store }),
} = {}) {
  const app = express();

  // CORS configuration
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes("*") || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(null, true); // Permissive fallback with Vary: Origin
        }
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: "64kb" }));

  // Health check endpoint for Render, monitoring, and verification
  app.get("/health", (req, res) => {
    res.status(200).json({
      status: "ok",
      service: "commonboard-backend",
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    });
  });

  // REST API: AI Summarization
  app.post("/summarize", (req, res) => {
    return summary(req, res);
  });

  // 404 handler for unknown HTTP routes
  app.use((req, res) => {
    res.status(404).json({ error: "Endpoint not found" });
  });

  // Error handling middleware
  app.use((err, req, res, next) => {
    console.error("http_server_error", err);
    const status = err instanceof AppError ? err.status : 500;
    res.status(status).json({
      error: err instanceof AppError ? err.message : "Internal server error",
    });
  });

  const httpServer = http.createServer(app);

  // Native WebSocket server attached to HTTP server
  const wss = new WebSocketServer({
    server: httpServer,
    maxPayload: 32768, // 32 KB frame limit
  });

  // In-memory room manager: boardId -> Set of active WebSocket instances
  const rooms = new Map();

  function broadcastToRoom(targetBoardId, frames) {
    const clients = rooms.get(targetBoardId);
    if (!clients || clients.size === 0) return;

    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) {
        for (const frame of frames) {
          client.send(JSON.stringify(frame));
        }
      }
    }
  }

  wss.on("connection", async (ws, req) => {
    let currentBoardId = null;
    ws.isAlive = true;

    ws.on("pong", () => {
      ws.isAlive = true;
    });

    try {
      const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const rawBoardId = url.searchParams.get("boardId");
      currentBoardId = boardId(rawBoardId);

      // Verify or initialize the board in the database
      await store.getBoard(currentBoardId, true);

      // Register connection in room
      if (!rooms.has(currentBoardId)) {
        rooms.set(currentBoardId, new Set());
      }
      rooms.get(currentBoardId).add(ws);
    } catch (err) {
      const message =
        err instanceof AppError
          ? err.message
          : "Invalid connection parameters.";
      ws.send(JSON.stringify({ type: "error", message }));
      ws.close(1008, message);
      return;
    }

    ws.on("message", async (data) => {
      if (Buffer.byteLength(data) > 16384) {
        ws.send(
          JSON.stringify({
            type: "error",
            message: "Message payload too large (max 16 KB).",
          }),
        );
        return;
      }

      let message;
      try {
        message = JSON.parse(data.toString());
      } catch {
        ws.send(
          JSON.stringify({
            type: "error",
            message: "Invalid JSON message format.",
          }),
        );
        return;
      }

      try {
        if (!["sync", "draw", "clear"].includes(message.action)) {
          throw new AppError("Unknown action. Use sync, draw, or clear.", 400);
        }

        if (message.action === "sync") {
          const board = await store.getBoard(currentBoardId, true);
          const frames = snapshotFrames(board);
          for (const frame of frames) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify(frame));
            }
          }
          return;
        }

        // Validate request ID
        if (
          typeof message.requestId !== "string" ||
          !/^[a-zA-Z0-9_-]{10,64}$/.test(message.requestId)
        ) {
          throw new AppError("Invalid request ID.", 400);
        }

        if (
          message.action === "draw" &&
          message.requestId !== message.element?.id
        ) {
          throw new AppError("Request ID and element ID must match.", 400);
        }

        // Persist mutation in PostgreSQL store
        const board = await store.mutate(currentBoardId, message);
        const frames = snapshotFrames(board);

        // Broadcast updated snapshot to all clients connected to this board room
        broadcastToRoom(currentBoardId, frames);

        // Send ACK back to the sender
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: "ack",
              requestId: message.requestId,
              revision: board.revision,
            }),
          );
        }
      } catch (err) {
        console.error("ws_message_error", {
          boardId: currentBoardId,
          error: err.message,
        });
        const errorMessage =
          err instanceof AppError
            ? err.message
            : "Unable to process board update. Please retry.";
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: "error",
              message: errorMessage,
              requestId: message?.requestId,
            }),
          );
        }
      }
    });

    ws.on("close", () => {
      if (currentBoardId && rooms.has(currentBoardId)) {
        const clientSet = rooms.get(currentBoardId);
        clientSet.delete(ws);
        if (clientSet.size === 0) {
          rooms.delete(currentBoardId);
        }
      }
    });

    ws.on("error", (err) => {
      console.error("ws_client_error", err.message);
    });
  });

  // Ping-pong heartbeat to clean up disconnected/dead clients
  const heartbeatInterval = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30000);

  wss.on("close", () => {
    clearInterval(heartbeatInterval);
  });

  return {
    app,
    httpServer,
    wss,
    rooms,
    start: async (port = process.env.PORT || 3000, host = "0.0.0.0") => {
      await store.initDb();
      return new Promise((resolve) => {
        httpServer.listen(port, host, () => {
          console.log(`Commonboard server listening on http://${host}:${port}`);
          resolve(httpServer);
        });
      });
    },
    stop: async () => {
      clearInterval(heartbeatInterval);
      for (const client of wss.clients) {
        client.close(1001, "Server shutting down");
      }
      await new Promise((resolve) => wss.close(resolve));
      await new Promise((resolve) => httpServer.close(resolve));
      await store.close();
    },
  };
}

// Auto-start when executed directly
if (process.argv[1] && process.argv[1].endsWith("server.js")) {
  const port = process.env.PORT || 3000;
  const server = createServer();

  server.start(port).catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });

  const shutdown = async (signal) => {
    console.log(`Received ${signal}. Shutting down gracefully...`);
    try {
      await server.stop();
      console.log("Server gracefully stopped.");
      process.exit(0);
    } catch (err) {
      console.error("Error during shutdown:", err);
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}
