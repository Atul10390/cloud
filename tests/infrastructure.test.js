import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { parse } from "yaml";

test("Render deployment blueprint (render.yaml) is valid and well-configured", () => {
  assert.ok(existsSync("render.yaml"), "render.yaml must exist at repository root");
  const content = readFileSync("render.yaml", "utf8");
  const doc = parse(content);

  assert.ok(Array.isArray(doc.services), "render.yaml must define services");
  assert.ok(Array.isArray(doc.databases), "render.yaml must define databases");

  const webService = doc.services.find((s) => s.type === "web");
  assert.ok(webService, "Must define a web service");
  assert.equal(webService.name, "commonboard-backend");
  assert.equal(webService.runtime, "node");
  assert.equal(webService.plan, "free");
  assert.equal(webService.healthCheckPath, "/health");
  assert.match(webService.startCommand, /node backend\/src\/server\.js/);

  // Database checks
  const db = doc.databases.find((d) => d.name === "commonboard-db");
  assert.ok(db, "Must define commonboard-db PostgreSQL database");
  assert.equal(db.plan, "free");
  assert.equal(db.databaseName, "commonboard");

  // Env vars checks
  const envVars = webService.envVars;
  const dbUrl = envVars.find((e) => e.key === "DATABASE_URL");
  assert.ok(dbUrl, "Must configure DATABASE_URL fromDatabase");
  assert.equal(dbUrl.fromDatabase.name, "commonboard-db");

  const geminiKey = envVars.find((e) => e.key === "GEMINI_API_KEY");
  assert.ok(geminiKey, "Must configure GEMINI_API_KEY placeholder");
  assert.equal(geminiKey.sync, false);
});

test("Vercel deployment configuration (vercel.json) is valid", () => {
  assert.ok(existsSync("vercel.json"), "vercel.json must exist at root");
  const config = JSON.parse(readFileSync("vercel.json", "utf8"));

  assert.equal(config.framework, "vite");
  assert.equal(config.outputDirectory, "frontend/dist");
  assert.ok(Array.isArray(config.rewrites), "Must contain SPA rewrites");
  assert.equal(config.rewrites[0].destination, "/index.html");
});

test("Environment templates contain all required configuration without leaking credentials", () => {
  assert.ok(existsSync(".env.example"), "Root .env.example must exist");
  assert.ok(existsSync("frontend/.env.example"), "frontend/.env.example must exist");

  const rootEnv = readFileSync(".env.example", "utf8");
  assert.match(rootEnv, /DATABASE_URL=/);
  assert.match(rootEnv, /GEMINI_API_KEY=/);
  assert.match(rootEnv, /PORT=/);
  assert.match(rootEnv, /VITE_WEBSOCKET_URL=/);
  assert.match(rootEnv, /VITE_API_URL=/);

  const frontendEnv = readFileSync("frontend/.env.example", "utf8");
  assert.match(frontendEnv, /VITE_WEBSOCKET_URL=/);
  assert.match(frontendEnv, /VITE_API_URL=/);

  // Security check: No real API keys or AWS secrets in tracked repo files
  for (const path of [".env.example", "frontend/.env.example", "render.yaml"]) {
    const text = readFileSync(path, "utf8");
    assert.ok(!text.includes("AIzaSy"), `${path} must not contain real Google API keys`);
    assert.ok(!text.includes("AKIA"), `${path} must not contain AWS access keys`);
  }
});
