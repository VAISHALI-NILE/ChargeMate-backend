const crypto = require("crypto");
const { normalizeStation } = require("../lib/normalizeStation");

/**
 * In-memory repository backed by the fictional sample dataset in data/demo-stations.json.
 * Used for DATA_MODE=demo and tests. Every station it returns is flagged demo: true.
 */
function createMemoryRepository(rawStations = require("../../data/demo-stations.json").stations) {
  const stations = rawStations.map((s) => normalizeStation(s, { demo: true }));
  const submissions = [];
  return {
    mode: "demo",
    submissions,
    async listRawStations() {
      return rawStations;
    },
    async listStations() {
      return stations;
    },
    async getStation(id) {
      return stations.find((s) => s.id === id) || null;
    },
    async createSubmission(value) {
      const record = { ...value, id: crypto.randomUUID(), status: "pending", createdAt: new Date().toISOString() };
      submissions.push(record);
      return { id: record.id, status: record.status, createdAt: record.createdAt };
    },
  };
}

module.exports = { createMemoryRepository };
