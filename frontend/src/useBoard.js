import { useEffect, useRef, useState, useCallback } from "react";

const apiBase = import.meta.env.VITE_API_URL ? import.meta.env.VITE_API_URL.replace(/\/$/, "") : "";
const BOARD_ENDPOINT = `${apiBase}/api/board`;
const MUTATE_ENDPOINT = `${apiBase}/api/mutate`;

export function useBoard(boardId) {
  const [board, setBoard] = useState(null);
  const [status, setStatus] = useState("connecting");
  const [error, setError] = useState("");
  const [pending, setPending] = useState([]);

  const current = useRef(null);
  const outbox = useRef(new Map());
  const isFlushing = useRef(false);
  const isSyncing = useRef(false);
  const syncAbortCtrl = useRef(null);
  const lastActiveTime = useRef(Date.now());
  const backoffDelay = useRef(1200);
  const lastLoggedError = useRef(null);

  // Mark user as active (draw, note, focus) to speed up polling
  const markActive = useCallback(() => {
    lastActiveTime.current = Date.now();
    backoffDelay.current = 1200;
  }, []);

  // Flush outbox queue sequentially to serverless mutation endpoint
  const flushOutbox = useCallback(async () => {
    if (isFlushing.current || outbox.current.size === 0 || !current.current) return;
    isFlushing.current = true;

    try {
      while (outbox.current.size > 0) {
        const nextOp = outbox.current.values().next().value;
        if (!nextOp) break;

        const res = await fetch(MUTATE_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            boardId,
            action: nextOp.action,
            requestId: nextOp.requestId,
            epoch: current.current.epoch,
            element: nextOp.element,
          }),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          if (res.status === 409) {
            // Epoch mismatch (board was cleared by collaborator)
            outbox.current.clear();
            setPending([]);
            setError(data.error || "The board was cleared by another user.");
            // Trigger immediate sync
            await syncBoard(false);
            break;
          }
          throw new Error(data.error || `Server returned ${res.status}`);
        }

        // Successfully acknowledged and persisted in Neon PostgreSQL
        outbox.current.delete(nextOp.requestId);
        setPending([...outbox.current.values()].map((x) => x.element).filter(Boolean));

        if (data.board && data.board.revision > (current.current?.revision || 0)) {
          current.current = data.board;
          setBoard(data.board);
        }

        setStatus("connected");
        setError("");
        backoffDelay.current = 1200;
        lastLoggedError.current = null;
      }
    } catch (err) {
      if (err.name !== "AbortError") {
        if (lastLoggedError.current !== err.message) {
          console.warn("outbox_flush_failed", err.message);
          lastLoggedError.current = err.message;
        }
        setStatus("reconnecting");
      }
    } finally {
      isFlushing.current = false;
    }
  }, [boardId]);

  // Sync latest board state from Vercel Serverless Function / Neon PostgreSQL
  const syncBoard = useCallback(async (checkOnly = false) => {
    if (isSyncing.current) return;
    isSyncing.current = true;

    // Abort prior in-flight fetch if still pending
    if (syncAbortCtrl.current) {
      syncAbortCtrl.current.abort();
    }
    const controller = new AbortController();
    syncAbortCtrl.current = controller;

    try {
      const curRev = current.current ? current.current.revision : null;
      let url = `${BOARD_ENDPOINT}?boardId=${encodeURIComponent(boardId)}`;
      if (checkOnly && curRev !== null) {
        url += `&revision=${curRev}`;
      }

      const res = await fetch(url, {
        headers: { "Cache-Control": "no-cache" },
        signal: controller.signal,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }

      const data = await res.json();

      // Zero-overhead return if board revision has not changed
      if (data.unchanged) {
        setStatus("connected");
        backoffDelay.current = Math.min(backoffDelay.current, 1500);
        lastLoggedError.current = null;
        return;
      }

      const next = data.board;
      if (!next || next.boardId !== boardId) return;

      if (!current.current || next.revision >= current.current.revision) {
        current.current = next;
        setBoard(next);
        setStatus("connected");
        setError("");
        backoffDelay.current = 1200;
        lastLoggedError.current = null;

        // Reconcile pending outbox against acknowledged elements
        const persistedIds = new Set(next.elements.map((x) => x.id));
        for (const [id, op] of outbox.current) {
          if (op.epoch !== next.epoch || persistedIds.has(id)) {
            outbox.current.delete(id);
          }
        }
        setPending([...outbox.current.values()].map((x) => x.element).filter(Boolean));
      }
    } catch (err) {
      if (err.name === "AbortError") return;

      if (lastLoggedError.current !== err.message) {
        console.warn("sync_failed", err.message);
        lastLoggedError.current = err.message;
      }

      setStatus("reconnecting");
      backoffDelay.current = Math.min(10000, Math.round(backoffDelay.current * 1.8));

      if (!current.current) {
        setError("Connecting to whiteboard database... Retrying automatically.");
      }
    } finally {
      isSyncing.current = false;
    }
  }, [boardId]);

  // Polling loop with adaptive throttling and visibility control
  useEffect(() => {
    let stopped = false;
    let timer = null;

    current.current = null;
    setBoard(null);
    outbox.current.clear();
    setPending([]);
    setError("");
    setStatus("connecting");
    backoffDelay.current = 1200;
    lastLoggedError.current = null;

    // Initial load
    syncBoard(false);

    async function poll() {
      if (stopped) return;

      // Pause or slow polling if browser tab is hidden
      if (document.visibilityState === "hidden") {
        timer = setTimeout(poll, 25000);
        return;
      }

      // Adaptive interval: 1.2s when actively drawing/viewing, 4s when idle > 25s
      const isIdle = Date.now() - lastActiveTime.current > 25000;
      const interval = isIdle ? 4000 : backoffDelay.current;

      await syncBoard(true);
      await flushOutbox();

      if (!stopped) {
        timer = setTimeout(poll, interval);
      }
    }

    timer = setTimeout(poll, 1200);

    // Fast wake-up when tab becomes visible or receives focus
    function onVisibilityChange() {
      if (document.visibilityState === "visible") {
        markActive();
        syncBoard(true);
      }
    }

    window.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", markActive);

    return () => {
      stopped = true;
      clearTimeout(timer);
      if (syncAbortCtrl.current) {
        syncAbortCtrl.current.abort();
      }
      window.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", markActive);
    };
  }, [boardId, syncBoard, flushOutbox, markActive]);

  // Send mutation from user action (pen stroke, note, clear)
  const send = useCallback(
    (operation) => {
      if (!current.current) return false;
      markActive();

      if (outbox.current.size >= 40) {
        setError("Waiting for server to save your changes. Please pause drawing.");
        return false;
      }

      const requestId = operation.element?.id || crypto.randomUUID();
      const message = {
        ...operation,
        requestId,
        epoch: current.current.epoch,
      };

      outbox.current.set(requestId, message);

      // Optimistic local UI update: draw immediately with zero latency
      if (operation.action === "draw" && operation.element) {
        setPending([...outbox.current.values()].map((x) => x.element).filter(Boolean));
      } else if (operation.action === "clear") {
        // Clear optimistically for instant response
        setPending([]);
      }

      // Trigger immediate background flush to Vercel Serverless Function
      flushOutbox();
      return true;
    },
    [markActive, flushOutbox],
  );

  return { board, status, error, setError, pending, send };
}
