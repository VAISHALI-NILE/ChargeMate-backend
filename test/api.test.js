const { test } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createApp } = require("../src/app");
const { createMemoryRepository } = require("../src/repositories/memoryRepository");
const { normalizeStation } = require("../src/lib/normalizeStation");

const build = (opts = {}) => {
  const repository = createMemoryRepository();
  return { repository, app: createApp({ repository, ...opts }) };
};

const validSubmission = {
  stationName: "Test Plaza Charger",
  address: "12 MG Road",
  city: "Pune",
  latitude: "18.52",
  longitude: "73.85",
  connectors: [{ type: "CCS2", powerKw: "60", count: "2" }],
  contactName: "Asha",
  contactEmail: "asha@example.com",
};

test("health reports demo mode", async () => {
  const res = await request(build().app).get("/api/health");
  assert.equal(res.status, 200);
  assert.equal(res.body.mode, "demo");
});

test("lists normalized demo stations flagged as demo", async () => {
  const res = await request(build().app).get("/api/stations");
  assert.equal(res.status, 200);
  assert.ok(res.body.data.length >= 10);
  assert.equal(res.body.meta.mode, "demo");
  assert.ok(res.body.data.every((s) => s.demo === true));
});

test("filters by search text, connector and speed", async () => {
  const { app } = build();
  const pune = await request(app).get("/api/stations?q=pune");
  assert.ok(pune.body.data.length > 0 && pune.body.data.every((s) => s.city === "Pune"));
  const chademo = await request(app).get("/api/stations?connector=CHAdeMO");
  assert.ok(chademo.body.data.every((s) => s.connectors.some((c) => c.type === "CHAdeMO")));
  const ultra = await request(app).get("/api/stations?speed=ultra");
  assert.ok(ultra.body.data.every((s) => s.connectors.some((c) => c.powerKw >= 100)));
});

test("returns a single station and 404 for unknown ids", async () => {
  const { app } = build();
  const ok = await request(app).get("/api/stations/demo-001");
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data.id, "demo-001");
  const missing = await request(app).get("/api/stations/nope");
  assert.equal(missing.status, 404);
});

test("rejects invalid submissions with field errors", async () => {
  const res = await request(build().app).post("/api/station-submissions").send({ stationName: "x" });
  assert.equal(res.status, 422);
  for (const f of ["stationName", "address", "city", "latitude", "longitude", "connectors", "contactName", "contactEmail"]) {
    assert.ok(res.body.fields[f], `expected error for ${f}`);
  }
});

test("rejects malformed JSON", async () => {
  const res = await request(build().app).post("/api/station-submissions").set("Content-Type", "application/json").send("{bad");
  assert.equal(res.status, 400);
});

test("stores a valid submission as pending", async () => {
  const { app, repository } = build();
  const res = await request(app).post("/api/station-submissions").send(validSubmission);
  assert.equal(res.status, 201);
  assert.equal(res.body.data.status, "pending");
  assert.equal(repository.submissions.length, 1);
  assert.equal(repository.submissions[0].connectors[0].powerKw, 60);
});

test("returns 503 when the database is unavailable", async () => {
  const res = await request(build({ isDbReady: () => false }).app).get("/api/stations");
  assert.equal(res.status, 503);
});

test("legacy stations route still responds", async () => {
  const res = await request(build().app).get("/Backend/test/stations");
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body));
});

test("users endpoint that exposed passwords is gone", async () => {
  const res = await request(build().app).get("/Backend/test/users");
  assert.equal(res.status, 404);
});

test("normalizes legacy scraped records without inventing data", () => {
  const s = normalizeStation({
    _id: "abc",
    Place_name: "Old Station",
    Address1: "Somewhere",
    Location: "https://maps.google.com/?cid=1",
    Phone: "123",
    coordinates: { latitude: 19.8, longitude: 75.3 },
  });
  assert.equal(s.id, "abc");
  assert.equal(s.name, "Old Station");
  assert.equal(s.address, "Somewhere");
  assert.equal(s.mapsUrl, "https://maps.google.com/?cid=1");
  assert.deepEqual(s.connectors, []);
  assert.equal(s.pricing, null);
  assert.equal(s.hours, null);
  assert.equal(s.rating, null);
  assert.equal(s.demo, false);
});
