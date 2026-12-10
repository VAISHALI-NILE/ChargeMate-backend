#!/usr/bin/env node
/**
 * Imports charging stations from Open Charge Map into DATABASE_URL.
 *
 *   npm run import:ocm               countries from OCM_COUNTRIES (default IN)
 *   npm run import:ocm -- IN NP      specific country codes
 *
 * Needs OCM_API_KEY (free: https://openchargemap.org/site/develop/api).
 */
require("dotenv").config();
const { createPool, applySchema } = require("../src/db");
const { importOpenChargeMap } = require("../src/openChargeMapImport");
const { parseCountries } = require("../src/config");

(async () => {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set.");
  const args = process.argv.slice(2);
  const countries = args.length ? parseCountries(args.join(",")) : parseCountries(process.env.OCM_COUNTRIES);
  const pool = createPool(process.env.DATABASE_URL);
  try {
    await applySchema(pool);
    await importOpenChargeMap({ pool, apiKey: process.env.OCM_API_KEY, countries });
  } finally {
    await pool.end();
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
