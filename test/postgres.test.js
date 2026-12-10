// Runs against a real PostgreSQL database when TEST_DATABASE_URL is set; skipped otherwise.
// The tables in that database are dropped and recreated, so never point it at production.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const request = require("supertest");
const { createApp } = require("../src/app");
const { createPool, applySchema } = require("../src/db");
const { createPostgresRepository } = require("../src/repositories/postgresRepository");

const url = process.env.TEST_DATABASE_URL;
const opts = { skip: url ? false : "TEST_DATABASE_URL not set" };

let pool;
let app;

before(async () => {
  if (!url) return;
  pool = createPool(url);
  await pool.query("DROP TABLE IF EXISTS station_submissions, stations");
  await applySchema(pool);
  await applySchema(pool); // idempotent
  app = createApp({ repository: createPostgresRepository(pool) });
});

after(async () => {
  if (pool) await pool.end();
});

const submission = {
  stationName: "Test Plaza Charger",
  address: "12 MG Road",
  city: "Pune",
  latitude: "18.52",
  longitude: "73.85",
  connectors: [{ type: "CCS2", powerKw: "60", count: "2" }],
  contactName: "Asha",
  contactEmail: "asha@example.com",
};

test("starts empty and reports live mode", opts, async () => {
  const res = await request(app).get("/api/stations");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data, []);
  assert.equal(res.body.meta.mode, "live");
});

test("stores submissions without publishing them", opts, async () => {
  const res = await request(app).post("/api/station-submissions").send(submission);
  assert.equal(res.status, 201);
  assert.equal(res.body.data.status, "pending");
  const { rows } = await pool.query("SELECT * FROM station_submissions WHERE id = $1", [res.body.data.id]);
  assert.equal(rows[0].station_name, "Test Plaza Charger");
  assert.deepEqual(rows[0].connectors, [{ type: "CCS2", powerKw: 60, count: 2 }]);
  const list = await request(app).get("/api/stations");
  assert.equal(list.body.data.length, 0);
});

test("approving a submission publishes exactly what was submitted", opts, async () => {
  const { rows } = await pool.query("SELECT id FROM station_submissions WHERE status = 'pending' LIMIT 1");
  const out = execFileSync("node", [path.join(__dirname, "..", "scripts", "submissions.js"), "approve", rows[0].id], {
    env: { ...process.env, DATABASE_URL: url },
    encoding: "utf8",
  });
  const stationId = out.match(/Station id: (\S+)/)[1];

  const list = await request(app).get("/api/stations?q=pune");
  assert.equal(list.body.data.length, 1);
  const station = list.body.data[0];
  assert.equal(station.id, stationId);
  assert.equal(station.name, "Test Plaza Charger");
  assert.equal(station.latitude, 18.52);
  assert.deepEqual(station.connectors, [{ type: "CCS2", powerKw: 60, count: 2 }]);
  assert.equal(station.demo, false);
  // Not submitted, so not invented.
  assert.equal(station.phone, null);
  assert.equal(station.rating, null);
  assert.equal(station.hours, null);

  const one = await request(app).get(`/api/stations/${stationId}`);
  assert.equal(one.status, 200);
  assert.equal(one.body.data.address, "12 MG Road");
});

test("unknown or malformed ids return 404, not 500", opts, async () => {
  assert.equal((await request(app).get("/api/stations/not-a-uuid")).status, 404);
  assert.equal((await request(app).get("/api/stations/00000000-0000-4000-8000-000000000000")).status, 404);
});

test("legacy route returns stored stations", opts, async () => {
  const res = await request(app).get("/Backend/test/stations");
  assert.equal(res.status, 200);
  assert.equal(res.body.length, 1);
});
