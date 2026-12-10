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
  await pool.query("DROP TABLE IF EXISTS station_submissions, stations, import_runs");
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

test("Open Charge Map sync adds, updates and removes only its own stations", opts, async () => {
  const { importOpenChargeMap, hoursSinceLastImport } = require("../src/openChargeMapImport");
  const ref = {
    ConnectionTypes: [{ ID: 33, Title: "CCS (Type 2)" }],
    Operators: [],
    UsageTypes: [{ ID: 1, Title: "Public" }],
    DataProviders: [{ ID: 1, Title: "Open Charge Map Contributors", License: "CC BY 4.0" }],
  };
  const station = (id, title) => ({
    ID: id,
    DataProviderID: 1,
    UsageTypeID: 1,
    StatusTypeID: 50,
    AddressInfo: { Title: title, Town: "Nashik", Latitude: 20, Longitude: 73.8 },
    Connections: [{ ConnectionTypeID: 33, PowerKW: 50, Quantity: 1, StatusTypeID: 50 }],
  });
  const fakeFetch = (pois) => async (url) => ({
    ok: true,
    json: async () => (url.includes("referencedata") ? ref : pois),
  });
  const run = (pois) => importOpenChargeMap({ pool, apiKey: "test", countries: ["IN"], fetchImpl: fakeFetch(pois), log: () => {} });

  assert.equal(await hoursSinceLastImport(pool), Infinity);
  const before = (await pool.query("SELECT count(*)::int AS n FROM stations")).rows[0].n;

  await run([station(1, "One"), station(2, "Two")]);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM stations")).rows[0].n, before + 2);
  assert.ok((await hoursSinceLastImport(pool)) < 1);

  await run([station(1, "One renamed"), { ...station(3, "Three"), StatusTypeID: 100 }]);
  const { rows } = await pool.query("SELECT name FROM stations WHERE source = 'open-charge-map' ORDER BY source_ref");
  assert.deepEqual(rows.map((r) => r.name), ["One renamed"]);
  // The approved host submission from the earlier test is untouched.
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM stations WHERE source = 'host-submission'")).rows[0].n, before);

  const res = await request(app).get("/api/stations?q=nashik");
  assert.equal(res.body.data[0].source.provider, "Open Charge Map Contributors");
  assert.equal(res.body.data[0].hours, null);

  await assert.rejects(run(new Array(10000).fill(station(9, "x"))), /refusing a partial sync/);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM stations WHERE source = 'open-charge-map'")).rows[0].n, 1);
});
