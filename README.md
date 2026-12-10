# ChargeMate — API

Express + PostgreSQL API for [ChargeMate](https://github.com/VAISHALI-NILE/ChargeMate-Frontend), an EV charging-station finder.

## Quick start

```bash
npm install
cp .env.example .env      # set DATABASE_URL
npm start                 # http://localhost:4000
```

No database? Run with the bundled **fictional** sample data:

```bash
npm run start:demo        # DATA_MODE=demo
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | — (required in live mode) | PostgreSQL connection string, e.g. from Neon. **Never commit it.** |
| `PG_POOL_MAX` | `5` | Maximum database connections |
| `OCM_API_KEY` | *(off)* | Open Charge Map API key; turns on the station import. **Never commit it.** |
| `OCM_COUNTRIES` | `IN` | Countries to import (ISO codes, comma-separated) |
| `OCM_SYNC_HOURS` | `24` | How often to refresh imported stations |
| `DATA_MODE` | `live` | `demo` serves `data/demo-stations.json` from memory (no DB) |
| `PORT` | `4000` | HTTP port |
| `CORS_ORIGIN` | *(all)* | Comma-separated allowed origins, e.g. `https://chargemate.example` |

## Database (Neon, free)

Production uses [Neon](https://neon.tech) serverless PostgreSQL on the free plan (no card required). Any PostgreSQL 13+ works.

1. Create a Neon project and copy its connection string (Dashboard → **Connect**). It ends in `?sslmode=require`.
2. Set it as `DATABASE_URL` on the host (Render → Environment). Never commit it.
3. Deploy. Tables are created on start; `npm run db:setup` does the same by hand.

On the free plan an idle database sleeps; the first request after a pause takes a second or two longer.

## Stations from Open Charge Map

[Open Charge Map](https://openchargemap.org) is a free, open registry of charging stations. With `OCM_API_KEY` set (free key from [openchargemap.org/site/develop/api](https://openchargemap.org/site/develop/api)), the server imports stations for `OCM_COUNTRIES` when it starts, if the last import is older than `OCM_SYNC_HOURS`, and checks again every hour.

- Only values Open Charge Map has are stored; anything missing stays empty.
- Stations reported as not working, temporarily unavailable, planned or removed, and private sites, are left out. Open Charge Map statuses are reported by people and operators, not live feeds, so they are **never** shown as availability.
- Each station keeps its data provider, licence and a link back. Most records are **CC BY 4.0**, which requires visible credit; the frontend shows it.
- Each sync adds new stations, updates changed ones and removes ones no longer listed. Stations from other sources (approved host submissions) are never touched. A sync that may be incomplete is refused rather than deleting stations.
- Runs are recorded in the `import_runs` table.

Run it by hand: `npm run import:ocm` (or `npm run import:ocm -- IN NP`).

## Host submissions

Stations can also be added by approving host submissions:

```bash
npm run submissions                  # list pending
npm run submissions -- show <id>     # full details
npm run submissions -- approve <id>  # publish as a station (only what the host submitted)
npm run submissions -- reject <id>
```

## Endpoints

| Method & path | Description |
| --- | --- |
| `GET /api/health` | `{ status, mode, database }` |
| `GET /api/stations` | Normalised stations. Optional query: `q`, `connector` (comma list), `speed` (`standard`/`fast`/`ultra`), `network`. Response `{ data, meta: { total, mode } }` |
| `GET /api/stations/:id` | One station, or 404 |
| `GET /api/connector-types` | Accepted connector types |
| `POST /api/station-submissions` | Host submission. Validated; stored with `status: "pending"` in a separate table. 201 on success, 422 with `fields` on validation errors |
| `GET /Backend/test/stations` | Legacy route (stored station records), kept for older frontends |

`meta.mode` is `"demo"` whenever sample data is served — clients must label it as not real.

While the database is unreachable the server still starts, data routes return **503** instead of hanging, and it retries every 15 seconds.

### Station shape

```json
{
  "id": "…", "name": "…", "address": "…", "city": "…",
  "latitude": 19.87, "longitude": 75.34,
  "network": "…", "connectors": [{ "type": "CCS2", "powerKw": 60, "count": 2 }],
  "pricing": "₹18/kWh", "hours": "Open 24 hours", "amenities": [],
  "phone": "…", "email": null, "website": null, "image": null, "mapsUrl": null,
  "rating": null, "access": "Public - Membership Required",
  "source": { "provider": "Open Charge Map Contributors", "license": "…CC BY 4.0", "url": "https://openchargemap.org/…", "verifiedAt": "…" },
  "demo": false
}
```

Unknown fields are `null` (or empty arrays). `source` is `null` for ChargeMate's own records. The normaliser accepts both the original scraped records (`Place_name`, `Address1`, `Location`, `Phone`, …) and the schema shape.

## Structure

```
server.js                    entry: env, DB connection, start
db/schema.sql                tables (created automatically on start; safe to re-run)
src/app.js                   routes, validation, error handling
src/db.js                    connection pool and schema setup
src/repositories/            postgresRepository (live) and memoryRepository (demo/tests)
scripts/                     db-setup, Open Charge Map import, submission review
src/lib/                     normalisation, filtering, submission validation
data/demo-stations.json      FICTIONAL sample data
test/                        node:test + supertest
```

## Tests

```bash
npm test
npm run lint   # syntax check
```

The PostgreSQL tests run only when `TEST_DATABASE_URL` points at a **throwaway** database (they drop and recreate its tables):

```bash
TEST_DATABASE_URL=postgresql://postgres@localhost:5432/chargemate_test npm test
```

## Security notes

- An earlier version committed a MongoDB connection string with a password; it remains in git history. That database no longer exists, but the password should not be reused anywhere.
- The old `GET /Backend/test/users` route exposed every user's details, including passwords, and has been removed.
- There are no user accounts. If a login feature is added later, hash passwords (bcrypt/argon2).
