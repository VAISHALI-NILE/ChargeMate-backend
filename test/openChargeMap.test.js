const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mapPoi, indexReferenceData } = require("../src/lib/openChargeMap");
const { normalizeStation } = require("../src/lib/normalizeStation");

const ref = {
  ConnectionTypes: [
    { ID: 33, Title: "CCS (Type 2)" },
    { ID: 16, Title: "CEE 3 Pin" },
    { ID: 0, Title: "Unknown" },
  ],
  Operators: [
    { ID: 1, Title: "(Unknown Operator)" },
    { ID: 3372, Title: "Tata Power" },
  ],
  UsageTypes: [
    { ID: 1, Title: "Public" },
    { ID: 6, Title: "Private - For Staff, Visitors or Customers" },
  ],
  DataProviders: [{ ID: 1, Title: "Open Charge Map Contributors", License: "Licensed under CC BY 4.0" }],
};
const lookups = indexReferenceData(ref);

const poi = (over = {}) => ({
  ID: 42,
  DataProviderID: 1,
  OperatorID: 3372,
  UsageTypeID: 1,
  StatusTypeID: 50,
  DateLastVerified: "2026-01-02T03:04:00Z",
  AddressInfo: { Title: " Mall  Charger ", AddressLine1: "MG Road", Town: "Pune", StateOrProvince: "Maharashtra", Latitude: 18.5, Longitude: 73.8 },
  Connections: [
    { ConnectionTypeID: 33, PowerKW: 60, Quantity: 1, StatusTypeID: 50 },
    { ConnectionTypeID: 33, PowerKW: 60, Quantity: 1, StatusTypeID: 50 },
    { ConnectionTypeID: 16, PowerKW: 3.3, StatusTypeID: 50 },
    { ConnectionTypeID: 33, PowerKW: 120, Quantity: 1, StatusTypeID: 100 },
    { ConnectionTypeID: 0, StatusTypeID: 50 },
  ],
  ...over,
});

test("maps an Open Charge Map station using only values it has", () => {
  const { row } = mapPoi(poi(), lookups);
  assert.equal(row.name, "Mall Charger");
  assert.equal(row.address, "MG Road, Pune, Maharashtra");
  assert.equal(row.city, "Pune");
  assert.equal(row.network, "Tata Power");
  assert.equal(row.access, "Public");
  assert.equal(row.source_ref, "42");
  assert.equal(row.source_url, "https://openchargemap.org/site/poi/details/42");
  assert.equal(row.data_license, "Licensed under CC BY 4.0");
  // Same type and power are combined; a connector listed as not working and an unknown type are left out;
  // a missing quantity stays unknown.
  assert.deepEqual(row.connectors, [
    { type: "CCS2", powerKw: 60, count: 2 },
    { type: "CEE 3 Pin", powerKw: 3.3, count: null },
  ]);
  for (const f of ["pricing", "phone", "email", "website"]) assert.equal(row[f], null, f);
});

test("leaves out stations not reported as working, private sites and ones without a location", () => {
  assert.equal(mapPoi(poi({ StatusTypeID: 100 }), lookups).skip, "not reported as working");
  assert.equal(mapPoi(poi({ StatusTypeID: 30 }), lookups).skip, "not reported as working");
  assert.equal(mapPoi(poi({ StatusTypeID: 0 }), lookups).skip, "not reported as working");
  assert.equal(mapPoi(poi({ UsageTypeID: 6 }), lookups).skip, "private");
  assert.equal(mapPoi(poi({ AddressInfo: { Title: "x" } }), lookups).skip, "no location");
});

test("placeholder operators are not shown as a network", () => {
  assert.equal(mapPoi(poi({ OperatorID: 1 }), lookups).row.network, null);
});

test("ignores non-http website values", () => {
  const p = poi();
  p.AddressInfo.RelatedURL = "javascript:alert(1)";
  assert.equal(mapPoi(p, lookups).row.website, null);
});

test("normalized stations carry attribution only when there is a source", () => {
  const s = normalizeStation({ name: "A", dataProvider: "Open Charge Map Contributors", dataLicense: "CC BY 4.0", sourceUrl: "https://x" });
  assert.equal(s.source.provider, "Open Charge Map Contributors");
  assert.equal(normalizeStation({ name: "B" }).source, null);
});
