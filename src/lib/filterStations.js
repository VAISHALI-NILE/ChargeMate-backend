const SPEEDS = {
  standard: (kw) => kw !== null && kw <= 22,
  fast: (kw) => kw !== null && kw > 22 && kw < 100,
  ultra: (kw) => kw !== null && kw >= 100,
};

const maxPower = (s) => s.connectors.reduce((m, c) => (c.powerKw > m ? c.powerKw : m), 0) || null;

/** Applies optional query filters to normalized stations. */
function filterStations(stations, { q, connector, speed, network } = {}) {
  const term = q ? String(q).trim().toLowerCase() : "";
  const connectors = connector
    ? String(connector)
        .split(",")
        .map((c) => c.trim().toLowerCase())
        .filter(Boolean)
    : [];
  return stations.filter((s) => {
    if (term) {
      const hay = [s.name, s.address, s.city, s.network].filter(Boolean).join(" ").toLowerCase();
      if (!hay.includes(term)) return false;
    }
    if (connectors.length && !s.connectors.some((c) => connectors.includes(c.type.toLowerCase()))) return false;
    if (speed && SPEEDS[speed] && !SPEEDS[speed](maxPower(s))) return false;
    if (network && (s.network || "").toLowerCase() !== String(network).toLowerCase()) return false;
    return true;
  });
}

module.exports = { filterStations, SPEEDS };
