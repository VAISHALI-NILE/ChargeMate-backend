const { SOURCE, mapPoi, indexReferenceData } = require("./lib/openChargeMap");

const API = "https://api.openchargemap.io/v3";
const MAX_RESULTS = 10000;
// Arbitrary constant so two server instances never import at the same time.
const LOCK_ID = 727101;

async function getJson(fetchImpl, url, apiKey) {
  const res = await fetchImpl(url, {
    headers: { "X-API-Key": apiKey, "User-Agent": "ChargeMate-API/1.0", Accept: "application/json" },
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) throw new Error(`Open Charge Map returned HTTP ${res.status} for ${new URL(url).pathname}`);
  return res.json();
}

// Column → PostgreSQL type, for jsonb_to_recordset.
const COLUMNS = {
  source: "text",
  source_ref: "text",
  source_url: "text",
  data_provider: "text",
  data_license: "text",
  name: "text",
  address: "text",
  city: "text",
  latitude: "double precision",
  longitude: "double precision",
  network: "text",
  connectors: "jsonb",
  pricing: "text",
  access: "text",
  phone: "text",
  email: "text",
  website: "text",
  source_verified_at: "timestamptz",
};
const UPSERT_COLUMNS = Object.keys(COLUMNS);
const RECORD_TYPES = UPSERT_COLUMNS.map((c) => `${c} ${COLUMNS[c]}`).join(", ");
const BATCH = 500;

/**
 * Downloads stations for the given countries from Open Charge Map and syncs them into
 * the stations table: new ones are added, changed ones updated, and ones that are no
 * longer listed (or no longer reported as working) are removed. Stations from other
 * sources, such as approved host submissions, are never touched.
 */
async function importOpenChargeMap({ pool, apiKey, countries = ["IN"], fetchImpl = fetch, log = console.log }) {
  if (!apiKey) throw new Error("OCM_API_KEY is not set.");
  const lock = await pool.connect();
  let runId;
  try {
    const { rows: got } = await lock.query("SELECT pg_try_advisory_lock($1) AS ok", [LOCK_ID]);
    if (!got[0].ok) {
      log("Open Charge Map import already running elsewhere; skipping.");
      return { skipped: true };
    }
    ({
      rows: [{ id: runId }],
    } = await pool.query("INSERT INTO import_runs (source) VALUES ($1) RETURNING id", [SOURCE]));

    const ref = await getJson(fetchImpl, `${API}/referencedata/`, apiKey);
    const lookups = indexReferenceData(ref);

    const rows = [];
    const skipped = {};
    for (const country of countries) {
      const url = `${API}/poi/?output=json&compact=true&verbose=false&countrycode=${encodeURIComponent(country)}&maxresults=${MAX_RESULTS}`;
      const pois = await getJson(fetchImpl, url, apiKey);
      if (!Array.isArray(pois)) throw new Error("Unexpected response from Open Charge Map.");
      // A full page may mean results were cut off; removing "missing" stations would then be wrong.
      if (pois.length >= MAX_RESULTS) throw new Error(`Open Charge Map returned the maximum of ${MAX_RESULTS} for ${country}; refusing a partial sync.`);
      for (const poi of pois) {
        const { row, skip } = mapPoi(poi, lookups);
        if (row) rows.push(row);
        else skipped[skip] = (skipped[skip] || 0) + 1;
      }
    }

    const client = await pool.connect();
    let removed = 0;
    try {
      await client.query("BEGIN");
      for (let i = 0; i < rows.length; i += BATCH) {
        await client.query(
          `INSERT INTO stations (${UPSERT_COLUMNS.join(", ")})
           SELECT ${UPSERT_COLUMNS.join(", ")} FROM jsonb_to_recordset($1::jsonb) AS x(${RECORD_TYPES})
           ON CONFLICT (source, source_ref) DO UPDATE SET
             ${UPSERT_COLUMNS.filter((c) => c !== "source" && c !== "source_ref").map((c) => `${c} = EXCLUDED.${c}`).join(", ")},
             updated_at = now()`,
          [JSON.stringify(rows.slice(i, i + BATCH))],
        );
      }
      const keep = rows.map((r) => r.source_ref);
      const del = await client.query("DELETE FROM stations WHERE source = $1 AND NOT (source_ref = ANY($2::text[]))", [SOURCE, keep]);
      removed = del.rowCount;
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    const skippedTotal = Object.values(skipped).reduce((a, b) => a + b, 0);
    const message = Object.entries(skipped).map(([k, v]) => `${v} ${k}`).join(", ") || null;
    await pool.query(
      "UPDATE import_runs SET finished_at = now(), ok = true, upserted = $2, removed = $3, skipped = $4, message = $5 WHERE id = $1",
      [runId, rows.length, removed, skippedTotal, message],
    );
    log(`Open Charge Map import: ${rows.length} stations saved, ${removed} removed, ${skippedTotal} skipped${message ? ` (${message})` : ""}.`);
    return { upserted: rows.length, removed, skipped };
  } catch (error) {
    if (runId)
      await pool
        .query("UPDATE import_runs SET finished_at = now(), ok = false, message = $2 WHERE id = $1", [runId, error.message])
        .catch(() => {});
    throw error;
  } finally {
    await lock.query("SELECT pg_advisory_unlock($1)", [LOCK_ID]).catch(() => {});
    lock.release();
  }
}

/** Hours since the last successful import, or Infinity if there has been none. */
async function hoursSinceLastImport(pool) {
  const { rows } = await pool.query(
    "SELECT EXTRACT(EPOCH FROM (now() - max(finished_at))) / 3600 AS hours FROM import_runs WHERE source = $1 AND ok",
    [SOURCE],
  );
  return rows[0].hours === null ? Infinity : Number(rows[0].hours);
}

module.exports = { importOpenChargeMap, hoursSinceLastImport };
