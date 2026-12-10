#!/usr/bin/env node
/**
 * Review host submissions from the command line.
 *
 *   npm run submissions                 list pending submissions
 *   npm run submissions -- show <id>    show one submission in full
 *   npm run submissions -- approve <id> publish it as a station
 *   npm run submissions -- reject <id>  mark it rejected
 *
 * Reads DATABASE_URL from the environment or .env. Only what the host submitted is
 * published; nothing is filled in.
 */
require("dotenv").config();
const { createPool, applySchema } = require("../src/db");

async function main() {
  const [command = "list", id] = process.argv.slice(2);
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set.");
  const pool = createPool(process.env.DATABASE_URL);
  try {
    await applySchema(pool);
    if (command === "list") {
      const { rows } = await pool.query(
        `SELECT id, station_name, city, created_at FROM station_submissions WHERE status = 'pending' ORDER BY created_at`,
      );
      if (!rows.length) return console.log("No pending submissions.");
      for (const r of rows) console.log(`${r.id}  ${r.created_at.toISOString().slice(0, 10)}  ${r.station_name} (${r.city})`);
      return;
    }
    if (!id) throw new Error(`Usage: npm run submissions -- ${command} <id>`);
    if (command === "show") {
      const { rows } = await pool.query(`SELECT * FROM station_submissions WHERE id = $1`, [id]);
      if (!rows[0]) throw new Error("Submission not found.");
      return console.log(JSON.stringify(rows[0], null, 2));
    }
    if (command === "reject") {
      const { rowCount } = await pool.query(
        `UPDATE station_submissions SET status = 'rejected', updated_at = now() WHERE id = $1 AND status = 'pending'`,
        [id],
      );
      if (!rowCount) throw new Error("No pending submission with that id.");
      return console.log("Rejected.");
    }
    if (command === "approve") {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const { rows } = await client.query(
          `SELECT * FROM station_submissions WHERE id = $1 AND status = 'pending' FOR UPDATE`,
          [id],
        );
        const s = rows[0];
        if (!s) throw new Error("No pending submission with that id.");
        const inserted = await client.query(
          `INSERT INTO stations (name, address, city, latitude, longitude, connectors, pricing, hours, source)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, 'host-submission') RETURNING id`,
          [s.station_name, s.address, s.city, s.latitude, s.longitude, JSON.stringify(s.connectors), s.pricing, s.hours],
        );
        await client.query(
          `UPDATE station_submissions SET status = 'approved', station_id = $2, updated_at = now() WHERE id = $1`,
          [id, inserted.rows[0].id],
        );
        await client.query("COMMIT");
        return console.log(`Approved. Station id: ${inserted.rows[0].id}`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }
    throw new Error(`Unknown command "${command}". Use list, show, approve or reject.`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
