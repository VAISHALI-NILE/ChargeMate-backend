const { toNumber } = require("./normalizeStation");

const CONNECTOR_TYPES = ["CCS2", "CHAdeMO", "Type 2", "Bharat AC-001", "Bharat DC-001", "GB/T"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+\d][\d\s-]{6,18}$/;

const str = (v, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * Validates a station-host submission.
 * Returns { value, errors } — errors is an object keyed by field name.
 */
function validateSubmission(body = {}) {
  const errors = {};
  const value = {
    stationName: str(body.stationName, 120),
    address: str(body.address, 300),
    city: str(body.city, 80),
    latitude: toNumber(body.latitude),
    longitude: toNumber(body.longitude),
    connectors: [],
    pricing: str(body.pricing, 120) || null,
    hours: str(body.hours, 120) || null,
    contactName: str(body.contactName, 120),
    contactEmail: str(body.contactEmail, 160).toLowerCase(),
    contactPhone: str(body.contactPhone, 25) || null,
    notes: str(body.notes, 1000) || null,
  };

  if (value.stationName.length < 3) errors.stationName = "Enter the station name (at least 3 characters).";
  if (value.address.length < 5) errors.address = "Enter the street address.";
  if (value.city.length < 2) errors.city = "Enter the city.";
  if (value.latitude === null || value.latitude < -90 || value.latitude > 90)
    errors.latitude = "Latitude must be a number between -90 and 90.";
  if (value.longitude === null || value.longitude < -180 || value.longitude > 180)
    errors.longitude = "Longitude must be a number between -180 and 180.";

  const rawConnectors = Array.isArray(body.connectors) ? body.connectors.slice(0, 10) : [];
  rawConnectors.forEach((c) => {
    const type = str(c && c.type, 40);
    const powerKw = toNumber(c && c.powerKw);
    const count = toNumber(c && c.count) ?? 1;
    if (CONNECTOR_TYPES.includes(type) && powerKw !== null && powerKw > 0 && powerKw <= 400 && count >= 1 && count <= 50) {
      value.connectors.push({ type, powerKw, count: Math.round(count) });
    }
  });
  if (!value.connectors.length || value.connectors.length !== rawConnectors.length)
    errors.connectors = `Add at least one connector with a type (${CONNECTOR_TYPES.join(", ")}), power between 1–400 kW and a count of 1–50.`;

  if (value.contactName.length < 2) errors.contactName = "Enter a contact name.";
  if (!EMAIL_RE.test(value.contactEmail)) errors.contactEmail = "Enter a valid email address.";
  if (value.contactPhone && !PHONE_RE.test(value.contactPhone)) errors.contactPhone = "Enter a valid phone number.";

  return { value, errors };
}

module.exports = { validateSubmission, CONNECTOR_TYPES };
