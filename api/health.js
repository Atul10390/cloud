import { defaultStore } from "../backend/src/store.js";

// Load local .env if available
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

  let dbStatus = "unconfigured";
  try {
    if (process.env.DATABASE_URL) {
      await store.initDb();
      dbStatus = "connected";
    } else {
      dbStatus = "memory_mode";
    }
  } catch (err) {
    dbStatus = `error: ${err.message}`;
  }

  return res.status(200).json({
    status: "ok",
    service: "commonboard-vercel-serverless",
    database: dbStatus,
    timestamp: new Date().toISOString(),
  });
}
