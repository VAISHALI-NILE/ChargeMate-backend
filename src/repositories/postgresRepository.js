const { normalizeStation } = require("../lib/normalizeStation");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATION_COLUMNS = `id, name, address, city, latitude, longitude, network, connectors, pricing, hours,
  amenities, phone, email, website, image, maps_url, rating_score, rating_count, access,
  source_url, data_provider, data_license, source_verified_at`;

/** Maps a `stations` row to the field names normalizeStation understands. */
function rowToRecord(row) {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    city: row.city,
    latitude: row.latitude,
    longitude: row.longitude,
    network: row.network,
    connectors: row.connectors,
    pricing: row.pricing,
    hours: row.hours,
    amenities: row.amenities,
    phone: row.phone,
    email: row.email,
    website: row.website,
    image: row.image,
    mapsUrl: row.maps_url,
    totalScore: row.rating_score === null ? null : Number(row.rating_score),
    reviewsCount: row.rating_count,
    access: row.access,
    sourceUrl: row.source_url,
    dataProvider: row.data_provider,
    dataLicense: row.data_license,
    sourceVerifiedAt: row.source_verified_at,
  };
}

/** Reads production data from PostgreSQL (Neon in production). */
function createPostgresRepository(pool) {
  return {
    mode: "live",
    async listRawStations() {
      const { rows } = await pool.query(`SELECT ${STATION_COLUMNS} FROM stations ORDER BY name`);
      return rows.map(rowToRecord);
    },
    async listStations() {
      const { rows } = await pool.query(`SELECT ${STATION_COLUMNS} FROM stations ORDER BY name`);
      return rows.map((r) => normalizeStation(rowToRecord(r)));
    },
    async getStation(id) {
      if (!UUID_RE.test(id)) return null;
      const { rows } = await pool.query(`SELECT ${STATION_COLUMNS} FROM stations WHERE id = $1`, [id]);
      return rows[0] ? normalizeStation(rowToRecord(rows[0])) : null;
    },
    async createSubmission(v) {
      const { rows } = await pool.query(
        `INSERT INTO station_submissions
           (station_name, address, city, latitude, longitude, connectors, pricing, hours,
            contact_name, contact_email, contact_phone, notes)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12)
         RETURNING id, status, created_at`,
        [
          v.stationName,
          v.address,
          v.city,
          v.latitude,
          v.longitude,
          JSON.stringify(v.connectors || []),
          v.pricing ?? null,
          v.hours ?? null,
          v.contactName,
          v.contactEmail,
          v.contactPhone ?? null,
          v.notes ?? null,
        ],
      );
      const r = rows[0];
      return { id: r.id, status: r.status, createdAt: r.created_at.toISOString() };
    },
  };
}

module.exports = { createPostgresRepository, rowToRecord };
