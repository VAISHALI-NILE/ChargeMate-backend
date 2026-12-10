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
