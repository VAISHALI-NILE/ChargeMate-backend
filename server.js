require("dotenv").config();
const { createApp } = require("./src/app");
const { createMemoryRepository } = require("./src/repositories/memoryRepository");

const port = process.env.PORT || 4000;
const mode = (process.env.DATA_MODE || "live").toLowerCase();
const corsOrigin = process.env.CORS_ORIGIN;

if (mode === "demo") {
  const app = createApp({ repository: createMemoryRepository(), corsOrigin });
  app.listen(port, () => console.log(`ChargeMate API (DEMO data) listening on port ${port}`));
} else {
  const { createPool, applySchema } = require("./src/db");
  const { createPostgresRepository } = require("./src/repositories/postgresRepository");

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL is not set. Set it (see .env.example) or run with DATA_MODE=demo.");
    process.exit(1);
  }

  const pool = createPool(connectionString);
  pool.on("error", (error) => console.error("PostgreSQL pool error:", error.message));

  let dbReady = false;
  const app = createApp({ repository: createPostgresRepository(pool), corsOrigin, isDbReady: () => dbReady });

  // Listen immediately so health checks and clear 503s work while the database is still connecting.
  app.listen(port, () => console.log(`ChargeMate API listening on port ${port}`));

  const RETRY_MS = 15000;
  const init = () =>
    applySchema(pool)
      .then(() => {
        dbReady = true;
        console.log("Connected to PostgreSQL; schema is up to date");
      })
      .catch((error) => {
        console.error(`Could not prepare the database (${error.message}); retrying in ${RETRY_MS / 1000}s`);
        setTimeout(init, RETRY_MS);
      });
  init();
}
