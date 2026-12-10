-- ChargeMate schema (PostgreSQL 13+; tested on Neon). Safe to run repeatedly.

CREATE TABLE IF NOT EXISTS stations (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text NOT NULL,
  address      text NOT NULL,
  city         text,
  latitude     double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude    double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  network      text,
  -- [{ "type": "CCS2", "powerKw": 60, "count": 2 }]; values that are not known are left out, never guessed.
  connectors   jsonb NOT NULL DEFAULT '[]'::jsonb,
  pricing      text,
  hours        text,
  amenities    text[] NOT NULL DEFAULT '{}',
  phone        text,
  email        text,
  website      text,
  image        text,
  maps_url     text,
  rating_score numeric(2,1),
  rating_count integer,
  -- Where the record came from, e.g. "host-submission" or an import source, for attribution.
  source       text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS stations_city_idx ON stations (lower(city));

-- Host submissions stay here until reviewed, so unreviewed data never appears in the public list.
CREATE TABLE IF NOT EXISTS station_submissions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  station_name  text NOT NULL,
  address       text NOT NULL,
  city          text NOT NULL,
  latitude      double precision NOT NULL,
  longitude     double precision NOT NULL,
  connectors    jsonb NOT NULL DEFAULT '[]'::jsonb,
  pricing       text,
  hours         text,
  contact_name  text NOT NULL,
  contact_email text NOT NULL,
  contact_phone text,
  notes         text,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  station_id    uuid REFERENCES stations (id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS station_submissions_status_idx ON station_submissions (status);

-- Imported data (e.g. Open Charge Map). Added after the first release; safe to re-run.
ALTER TABLE stations ALTER COLUMN address DROP NOT NULL;
ALTER TABLE stations ADD COLUMN IF NOT EXISTS source_ref text;
ALTER TABLE stations ADD COLUMN IF NOT EXISTS source_url text;
-- Who supplied the record and under which licence, shown to users as attribution.
ALTER TABLE stations ADD COLUMN IF NOT EXISTS data_provider text;
ALTER TABLE stations ADD COLUMN IF NOT EXISTS data_license text;
-- Access conditions as published by the source, e.g. "Public - Membership Required".
ALTER TABLE stations ADD COLUMN IF NOT EXISTS access text;
-- When the source says the record was last verified (not a live status).
ALTER TABLE stations ADD COLUMN IF NOT EXISTS source_verified_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS stations_source_ref_idx ON stations (source, source_ref);

CREATE TABLE IF NOT EXISTS import_runs (
  id          bigserial PRIMARY KEY,
  source      text NOT NULL,
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  ok          boolean,
  upserted    integer,
  removed     integer,
  skipped     integer,
  message     text
);
