/** "in, np" → ["IN", "NP"]; defaults to India. */
function parseCountries(value) {
  const list = String(value || "IN")
    .split(/[\s,]+/)
    .map((c) => c.trim().toUpperCase())
    .filter((c) => /^[A-Z]{2}$/.test(c));
  return list.length ? [...new Set(list)] : ["IN"];
}

module.exports = { parseCountries };
