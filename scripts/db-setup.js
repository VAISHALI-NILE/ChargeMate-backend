#!/usr/bin/env node
// Creates the tables in DATABASE_URL. The server also does this on start; this is for setting up ahead of time.
require("dotenv").config();
const { createPool, applySchema } = require("../src/db");

(async () => {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set.");
  const pool = createPool(process.env.DATABASE_URL);
  try {
    await applySchema(pool);
    console.log("Schema is up to date.");
  } finally {
    await pool.end();
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
