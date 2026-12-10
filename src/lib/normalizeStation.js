/**
 * Converts a station record into the public API shape.
 *
 * The production collection contains records in two shapes:
 *  - the original scraped shape (Place_name, Address1, Location, Phone, Featured_Image …)
 *  - the schema shape (name, address or location, coordinates or latitude/longitude, hours, phone …)
 * Missing values stay `null` so clients can show an honest "not provided" state.
 */
const pick = (...values) => {
  for (const v of values) {
    if (v !== undefined && v !== null && String(v).trim() !== "") return v;
  }
  return null;
};

const toNumber = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function normalizeConnectors(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((c) => (typeof c === "string" ? { type: c } : c))
    .filter((c) => c && c.type)
    .map((c) => ({
      type: String(c.type).trim(),
      powerKw: toNumber(c.powerKw ?? c.power),
      count: toNumber(c.count),
    }));
}

function normalizeStation(doc, { demo = false } = {}) {
  const d = doc && typeof doc.toObject === "function" ? doc.toObject() : doc || {};
  const coords = d.coordinates || {};
  const latitude = toNumber(pick(d.latitude, coords.latitude, d.Latitude, d.lat));
  const longitude = toNumber(pick(d.longitude, coords.longitude, d.Longitude, d.lng));
  const reviewsCount = toNumber(pick(d.reviewsCount, d.Reviews_count, d.Total_reviews));
  const score = toNumber(pick(d.totalScore, d.Rating, d.rating));
  const mapsUrl = pick(d.mapsUrl, typeof d.Location === "string" && /^https?:/.test(d.Location) ? d.Location : null);

  return {
    id: String(pick(d._id, d.id, "")),
    name: pick(d.name, d.Place_name, d.title) || "Unnamed station",
    address: pick(d.address, d.Address1, typeof d.location === "string" ? d.location : null, d.Fulladdress),
    city: pick(d.city, d.City),
    latitude,
    longitude,
    network: pick(d.network, d.category, d.Categories),
    connectors: normalizeConnectors(d.connectors),
    pricing: pick(d.pricing),
    hours: pick(d.hours, d.Opening_hours),
    amenities: Array.isArray(d.amenities) ? d.amenities : [],
    phone: pick(d.phone, d.Phone),
    email: Array.isArray(d.emails) && d.emails.length ? d.emails[0] : pick(d.email),
    website: pick(d.website, d.Website),
    image: pick(d.image, d.Featured_Image),
    mapsUrl,
    rating: score !== null && score > 0 ? { score, count: reviewsCount } : null,
    access: pick(d.access),
    // Where the record came from, for attribution. null for ChargeMate's own records.
    source: d.dataProvider
      ? {
          provider: d.dataProvider,
          license: pick(d.dataLicense),
          url: pick(d.sourceUrl),
          verifiedAt: d.sourceVerifiedAt ? new Date(d.sourceVerifiedAt).toISOString() : null,
        }
      : null,
    demo: Boolean(demo),
  };
}

module.exports = { normalizeStation, toNumber };
