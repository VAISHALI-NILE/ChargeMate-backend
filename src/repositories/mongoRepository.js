const mongoose = require("mongoose");
const { ChargingStation, StationSubmission } = require("../models");
const { normalizeStation } = require("../lib/normalizeStation");

/** Reads production data from MongoDB. */
function createMongoRepository() {
  return {
    mode: "live",
    async listRawStations() {
      return ChargingStation.find({}).lean();
    },
    async listStations() {
      const docs = await ChargingStation.find({}).lean();
      return docs.map((d) => normalizeStation(d));
    },
    async getStation(id) {
      if (!mongoose.isValidObjectId(id)) return null;
      const doc = await ChargingStation.findById(id).lean();
      return doc ? normalizeStation(doc) : null;
    },
    async createSubmission(value) {
      const doc = await StationSubmission.create(value);
      return { id: String(doc._id), status: doc.status, createdAt: doc.createdAt };
    },
  };
}

module.exports = { createMongoRepository };
