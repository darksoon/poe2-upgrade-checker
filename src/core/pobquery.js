'use strict';
// Path of Building's trade query generator hands its search to the requester callback.
// Older builds passed { query, sort } (often as a JSON string); newer ones pass the bare
// query table { filters, status, stats } and only PoB's own TradeQuery.lua wraps it.
// The app always wants { query: { stats, ... }, sort }.
function normalizePobQuery(q, errMsg) {
  if (typeof q === 'string') {
    try { q = JSON.parse(q); } catch { q = null; }
  }
  if (q && typeof q === 'object' && !q.query && Array.isArray(q.stats)) {
    q = { query: q, sort: { 'statgroup.0': 'desc' } };
  }
  if (!q || !q.query || !Array.isArray(q.query.stats)) {
    throw new Error(errMsg || 'Path of Building returned no search for this slot.');
  }
  return q;
}

module.exports = { normalizePobQuery };
