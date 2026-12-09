# ChargeMate — API

Express + MongoDB (Mongoose) API for [ChargeMate](https://github.com/VAISHALI-NILE/ChargeMate-Frontend), an EV charging-station finder.

## Quick start

```bash
npm install
cp .env.example .env      # set MONGODB_URI
npm start                 # http://localhost:4000
```

No database? Run with the bundled **fictional** sample data:

```bash
npm run start:demo        # DATA_MODE=demo
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | — (required in live mode) | MongoDB connection string. **Never commit it.** |
| `DATA_MODE` | `live` | `demo` serves `data/demo-stations.json` from memory (no DB) |
| `PORT` | `4000` | HTTP port |
| `CORS_ORIGIN` | *(all)* | Comma-separated allowed origins, e.g. `https://chargemate.example` |

## Endpoints

| Method & path | Description |
| --- | --- |
| `GET /api/health` | `{ status, mode, database }` |
| `GET /api/stations` | Normalised stations. Optional query: `q`, `connector` (comma list), `speed` (`standard`/`fast`/`ultra`), `network`. Response `{ data, meta: { total, mode } }` |
| `GET /api/stations/:id` | One station, or 404 |
| `GET /api/connector-types` | Accepted connector types |
| `POST /api/station-submissions` | Host submission. Validated; stored with `status: "pending"` in a separate collection. 201 on success, 422 with `fields` on validation errors |
| `GET /Backend/test/stations` | Legacy route (raw documents), kept for older frontends |

`meta.mode` is `"demo"` whenever sample data is served — clients must label it as not real.

While MongoDB is unreachable the server still starts and data routes return **503**, instead of hanging.

### Station shape

```json
{
  "id": "…", "name": "…", "address": "…", "city": "…",
  "latitude": 19.87, "longitude": 75.34,
  "network": "…", "connectors": [{ "type": "CCS2", "powerKw": 60, "count": 2 }],
  "pricing": "₹18/kWh", "hours": "Open 24 hours", "amenities": [],
  "phone": "…", "email": null, "website": null, "image": null, "mapsUrl": null,
  "rating": null, "demo": false
}
```

Unknown fields are `null` (or empty arrays). The normaliser accepts both the original scraped records (`Place_name`, `Address1`, `Location`, `Phone`, …) and the schema shape. New optional schema fields (`city`, `network`, `connectors`, `pricing`, `amenities`) are additive — no migration needed.

## Structure

```
server.js                    entry: env, DB connection, start
src/app.js                   routes, validation, error handling
src/models/                  Mongoose schemas (original + StationSubmission)
src/repositories/            mongoRepository (live) and memoryRepository (demo/tests)
src/lib/                     normalisation, filtering, submission validation
data/demo-stations.json      FICTIONAL sample data
test/                        node:test + supertest
```

## Tests

```bash
npm test
npm run lint   # syntax check
```

## Security notes

- An earlier version committed a MongoDB connection string with a password. **That password must be rotated**; it remains in git history.
- The old `GET /Backend/test/users` route exposed every user's details, including passwords, and has been removed.
- The `users` collection stores plaintext passwords in its original schema. Hash passwords (bcrypt/argon2) before adding any login feature.
