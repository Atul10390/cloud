import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

test("Vercel single-project deployment configuration (vercel.json) is valid", () => {
  assert.ok(existsSync("vercel.json"), "vercel.json must exist at repository root");
  const config = JSON.parse(readFileSync("vercel.json", "utf8"));

  assert.equal(config.framework, "vite");
  assert.equal(config.outputDirectory, "frontend/dist");
  assert.ok(Array.isArray(config.rewrites), "Must contain routing rewrites");

  const apiRewrite = config.rewrites.find((r) => r.source === "/api/(.*)");
  assert.ok(apiRewrite, "Must route /api/(.*) to serverless function");
  assert.equal(apiRewrite.destination, "/api/$1");

  const spaRewrite = config.rewrites.find((r) => r.source === "/(.*)");
  assert.ok(spaRewrite, "Must route all other paths to /index.html");
  assert.equal(spaRewrite.destination, "/index.html");
});

test("Vercel serverless API function entry points exist and export handlers", async () => {
  const endpoints = [
    "api/health.js",
    "api/board.js",
    "api/mutate.js",
    "api/summarize.js",
  ];

  for (const ep of endpoints) {
    assert.ok(existsSync(ep), `Serverless function ${ep} must exist`);
    const mod = await import(`../${ep}`);
    assert.equal(typeof mod.default, "function", `${ep} must export a default handler function`);
  }
});

test("Environment templates contain all required configuration without leaking credentials", () => {
  assert.ok(existsSync(".env.example"), "Root .env.example must exist");
  assert.ok(existsSync("frontend/.env.example"), "frontend/.env.example must exist");

  const rootEnv = readFileSync(".env.example", "utf8");
  assert.match(rootEnv, /DATABASE_URL=/);
  assert.match(rootEnv, /GEMINI_API_KEY=/);
  assert.match(rootEnv, /GEMINI_MODEL=/);

  const frontendEnv = readFileSync("frontend/.env.example", "utf8");
  assert.match(frontendEnv, /VITE_API_URL=/);

  // Security check: No real API keys, tokens, or AWS credentials in tracked files
  for (const path of [".env.example", "frontend/.env.example", "vercel.json"]) {
    const text = readFileSync(path, "utf8");
    assert.ok(!text.includes("AIzaSy"), `${path} must not contain real Google API keys`);
    assert.ok(!text.includes("AKIA"), `${path} must not contain AWS access keys`);
    assert.ok(!text.includes("AQ.Ab"), `${path} must not contain real Gemini tokens`);
  }
});
