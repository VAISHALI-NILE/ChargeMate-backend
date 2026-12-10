const express = require("express");
const cors = require("cors");
const compression = require("compression");
const { filterStations } = require("./lib/filterStations");
const { validateSubmission, CONNECTOR_TYPES } = require("./lib/validateSubmission");

/**
 * Builds the Express app around a repository (PostgreSQL in production, in-memory in demo/test).
 * @param {{ repository: object, corsOrigin?: string, isDbReady?: () => boolean }} options
 */
function createApp({ repository, corsOrigin, isDbReady = () => true }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(compression());
  app.use(cors(corsOrigin ? { origin: corsOrigin.split(",").map((o) => o.trim()) } : undefined));
  app.use(express.json({ limit: "20kb" }));

  const ensureDb = (req, res, next) => {
    if (!isDbReady()) return res.status(503).json({ error: "The station database is temporarily unavailable." });
    next();
  };

  app.get("/api/health", (req, res) => {
    const database = repository.mode === "demo" ? "not used (demo data)" : isDbReady() ? "connected" : "unavailable";
    res.json({ status: "ok", mode: repository.mode, database });
  });

  app.get("/api/stations", ensureDb, async (req, res, next) => {
    try {
      const all = await repository.listStations();
      const data = filterStations(all, req.query);
      res.json({ data, meta: { total: data.length, mode: repository.mode } });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/stations/:id", ensureDb, async (req, res, next) => {
    try {
      const station = await repository.getStation(req.params.id);
      if (!station) return res.status(404).json({ error: "Station not found." });
      res.json({ data: station, meta: { mode: repository.mode } });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/connector-types", (req, res) => res.json({ data: CONNECTOR_TYPES }));

  app.post("/api/station-submissions", ensureDb, async (req, res, next) => {
    try {
      const { value, errors } = validateSubmission(req.body);
      if (Object.keys(errors).length)
        return res.status(422).json({ error: "Please fix the highlighted fields.", fields: errors });
      const created = await repository.createSubmission(value);
      res.status(201).json({ data: created, meta: { mode: repository.mode } });
    } catch (err) {
      next(err);
    }
  });

  // Legacy route kept for backwards compatibility with the deployed frontend.
  app.get("/Backend/test/stations", ensureDb, async (req, res, next) => {
    try {
      res.json(await repository.listRawStations());
    } catch (err) {
      next(err);
    }
  });

  app.use("/api", (req, res) => res.status(404).json({ error: "Not found." }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Request body must be valid JSON." });
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Request body is too large." });
    console.error(err);
    res.status(500).json({ error: "Something went wrong on our side." });
  });

  return app;
}

module.exports = { createApp };
