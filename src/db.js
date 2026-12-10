const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");

const SCHEMA_SQL = fs.readFileSync(path.join(__dirname, "..", "db", "schema.sql"), "utf8");

/**
 * Creates a connection pool. Neon (and most hosted Postgres) needs TLS; the connection
 * string's `sslmode=require` turns it on. Local URLs without sslmode connect without TLS.
 */
function createPool(connectionString) {
  return new Pool({
    connectionString,
    max: Number(process.env.PG_POOL_MAX) || 5,
    // Neon's free plan suspends idle databases; the first connection can take a few seconds.
    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: 30000,
  });
}

/** Creates tables and indexes if they do not exist yet. */
async function applySchema(pool) {
  await pool.query(SCHEMA_SQL);
}

module.exports = { createPool, applySchema, SCHEMA_SQL };
