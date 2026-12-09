const mongoose = require("mongoose");

// Schemas below are preserved from the original server.js. New optional
// fields (connectors, network, pricing, amenities, city) are additive and need no migration.
const userSchema = new mongoose.Schema({
  name: String,
  mobile: String,
  email: String,
  password: String,
  user_id: String,
  role: String,
});

const connectorSchema = new mongoose.Schema(
  { type: { type: String, required: true }, powerKw: Number, count: Number },
  { _id: false },
);

const chargingStationSchema = new mongoose.Schema({
  name: { type: String, required: true },
  location: { type: String, required: true },
  city: String,
  hours: String,
  phone: String,
  emails: [String],
  coordinates: {
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
  },
  reviewsCount: { type: Number, default: 0 },
  totalScore: { type: Number, default: 0 },
  website: String,
  category: String,
  claimed: { type: Boolean, default: false },
  network: String,
  connectors: [connectorSchema],
  pricing: String,
  amenities: [String],
});

const bookingSchema = new mongoose.Schema({
  bk_id: String,
  user_id: String,
  st_id: String,
  completed: { type: Boolean, default: false },
  slot: String,
  tr_id: String,
});

const transactionSchema = new mongoose.Schema({
  tr_id: String,
  user_id: String,
  st_id: String,
  completed: { type: Boolean, default: false },
  amount: String,
  type: String,
  bk_id: String,
});

// Host submissions are kept in their own collection so unreviewed data never
// appears in the public station list.
const stationSubmissionSchema = new mongoose.Schema(
  {
    stationName: { type: String, required: true },
    address: { type: String, required: true },
    city: { type: String, required: true },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    connectors: [connectorSchema],
    pricing: String,
    hours: String,
    contactName: { type: String, required: true },
    contactEmail: { type: String, required: true },
    contactPhone: String,
    notes: String,
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  },
  { timestamps: true },
);

const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

module.exports = {
  ChargingStation: model("Stations", chargingStationSchema),
  User: model("User", userSchema),
  Bookings: model("Bookings", bookingSchema),
  Transactions: model("Transactions", transactionSchema),
  StationSubmission: model("StationSubmission", stationSubmissionSchema),
};
