require("dotenv").config();
const mongoose = require("mongoose");
const { createApp } = require("./src/app");
const { createMongoRepository } = require("./src/repositories/mongoRepository");
const { createMemoryRepository } = require("./src/repositories/memoryRepository");

const port = process.env.PORT || 4000;
const mode = (process.env.DATA_MODE || "live").toLowerCase();
const corsOrigin = process.env.CORS_ORIGIN;

if (mode === "demo") {
  const app = createApp({ repository: createMemoryRepository(), corsOrigin });
  app.listen(port, () => console.log(`ChargeMate API (DEMO data) listening on port ${port}`));
} else {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI is not set. Set it (see .env.example) or run with DATA_MODE=demo.");
    process.exit(1);
  }
  const app = createApp({
    repository: createMongoRepository(),
    corsOrigin,
    isDbReady: () => mongoose.connection.readyState === 1,
  });
  // Start listening immediately so health checks and clear 503s work even while the DB is down.
  app.listen(port, () => console.log(`ChargeMate API listening on port ${port}`));
  mongoose
    .connect(uri, { serverSelectionTimeoutMS: 10000 })
    .then(() => console.log("Connected to MongoDB"))
    .catch((error) => console.error("Error connecting to MongoDB:", error.message));
  mongoose.connection.on("error", (error) => console.error("MongoDB error:", error.message));
}
