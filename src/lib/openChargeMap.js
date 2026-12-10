/**
 * Maps Open Charge Map (https://openchargemap.org) records to ChargeMate station rows.
 *
 * Only values Open Charge Map actually has are used; anything missing stays null.
 * Open Charge Map statuses are reported by people and operators, not live feeds, so
 * they are used only to leave out stations listed as not working, planned or removed,
 * and are never shown as availability.
 */

const SOURCE = "open-charge-map";

// Connection types that match ChargeMate's own names; others keep Open Charge Map's title.
const CONNECTION_TYPE_NAMES = {
  33: "CCS2", // CCS (Type 2)
  25: "Type 2", // Type 2 (Socket Only)
  1036: "Type 2", // Type 2 (Tethered Connector)
  2: "CHAdeMO",
  1040: "GB/T", // GB-T DC - GB/T 20234.3
};

// Station statuses that count as working. 30 (Temporarily Unavailable) is left out on purpose.
const WORKING_STATUS = new Set([10, 20, 50, 75]);
// Connection statuses that mean the connector is gone or not in service.
const DEAD_CONNECTION_STATUS = new Set([100, 150, 200, 210]);
// Private sites are not useful to the public.
const PRIVATE_USAGE = new Set([2, 3, 6]);

const clean = (v, max = 300) => {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};
const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

function indexReferenceData(ref) {
  const byId = (list) => new Map((list || []).map((x) => [x.ID, x]));
  return {
    connectionTypes: byId(ref.ConnectionTypes),
    operators: byId(ref.Operators),
    usageTypes: byId(ref.UsageTypes),
    dataProviders: byId(ref.DataProviders),
  };
}

function buildAddress(a) {
  const parts = [a.AddressLine1, a.AddressLine2, a.Town, a.StateOrProvince, a.Postcode].map((p) => clean(p)).filter(Boolean);
  const unique = parts.filter((p, i) => parts.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i);
  return unique.length ? unique.join(", ") : null;
}

function mapConnectors(connections, lookups) {
  const groups = new Map();
  for (const c of connections || []) {
    if (DEAD_CONNECTION_STATUS.has(c.StatusTypeID)) continue;
    const type = CONNECTION_TYPE_NAMES[c.ConnectionTypeID] || clean(lookups.connectionTypes.get(c.ConnectionTypeID)?.Title, 60);
    if (!type || c.ConnectionTypeID === 0) continue; // "Unknown" type tells the driver nothing
    const powerKw = num(c.PowerKW) && num(c.PowerKW) > 0 ? num(c.PowerKW) : null;
    const key = `${type}|${powerKw}`;
    const quantity = num(c.Quantity) && num(c.Quantity) > 0 ? num(c.Quantity) : null;
    const g = groups.get(key);
    if (!g) groups.set(key, { type, powerKw, count: quantity });
    else g.count = g.count !== null && quantity !== null ? g.count + quantity : null;
  }
  return [...groups.values()];
}

/** Returns { row } for a station to import, or { skip: reason }. */
function mapPoi(poi, lookups) {
  const a = poi.AddressInfo || {};
  const latitude = num(a.Latitude);
  const longitude = num(a.Longitude);
  if (latitude === null || longitude === null || Math.abs(latitude) > 90 || Math.abs(longitude) > 180)
    return { skip: "no location" };
  if (!WORKING_STATUS.has(poi.StatusTypeID)) return { skip: "not reported as working" };
  if (PRIVATE_USAGE.has(poi.UsageTypeID)) return { skip: "private" };

  // Placeholder operators such as "(Unknown Operator)" are not a network name.
  const op = lookups.operators.get(poi.OperatorID);
  const operator = op && !/^\(/.test(op.Title || "") ? op : null;
  const usage = poi.UsageTypeID ? lookups.usageTypes.get(poi.UsageTypeID) : null;
  const provider = lookups.dataProviders.get(poi.DataProviderID);
  const verified = poi.DateLastVerified || poi.DateLastStatusUpdate || null;

  return {
    row: {
      source: SOURCE,
      source_ref: String(poi.ID),
      source_url: `https://openchargemap.org/site/poi/details/${poi.ID}`,
      data_provider: clean(provider?.Title, 120) || "Open Charge Map",
      data_license: clean(provider?.License, 200),
      name: clean(a.Title, 200) || "Unnamed station",
      address: buildAddress(a),
      city: clean(a.Town, 100),
      latitude,
      longitude,
      network: clean(operator?.Title, 120),
      connectors: mapConnectors(poi.Connections, lookups),
      pricing: clean(poi.UsageCost, 200),
      access: clean(usage?.Title, 100),
      phone: clean(a.ContactTelephone1, 40),
      email: clean(a.ContactEmail, 200),
      website: /^https?:\/\//i.test(a.RelatedURL || "") ? clean(a.RelatedURL, 500) : null,
      source_verified_at: verified && !Number.isNaN(Date.parse(verified)) ? new Date(verified).toISOString() : null,
    },
  };
}

module.exports = { SOURCE, mapPoi, mapConnectors, indexReferenceData, buildAddress };
