'use strict';

// Strength, Dexterity and Intelligence: what an item asks for, what it gives, and whether your
// character has enough. Used for "only items I have the attributes for" (levelling searches) and
// the popup's "Needs 24 more Strength than you have".

// key: Path of Building's stat name (pob/server.lua pick: Str/Dex/Int, ReqStr/ReqDex/ReqInt)
// trade: the trade sites' requirement filter ids (req_filters: str/dex/int), from
//   https://www.pathofexile.com/api/trade2/data/filters (PoE2) and .../api/trade/data/filters (PoE1),
//   both checked on 2026-12-17: { id: 'str', text: 'Strength', minMax: true } and so on
const ATTRS = [
  { key: 'Str', name: 'Strength', short: 'Str', trade: 'str', stat: '# to Strength' },
  { key: 'Dex', name: 'Dexterity', short: 'Dex', trade: 'dex', stat: '# to Dexterity' },
  { key: 'Int', name: 'Intelligence', short: 'Int', trade: 'int', stat: '# to Intelligence' },
];
// a little over what you have: the item you buy often brings some of the attribute itself, and a
// point or two is soon levelled into
const BUFFER = 5;

const byWord = (w) => ATTRS.find((a) => new RegExp(`^(${a.short}|${a.name})$`, 'i').test(w));
const finite = (v) => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);

// The attribute requirements of an item as copied in game, { Str, Dex, Int } (only those it has), or null.
//   PoE2: "Requires: Level 65, 101 Str, 33 Int" (a value can carry "(augmented)" or "(unmet)")
//   PoE1: "Requirements:" then "Str: 101" lines (also "Str: 101 (unmet)")
function requirementsOf(item) {
  const text = String((item && (item.raw || item.listingText)) || '');
  if (!text) return null;
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const l = line.trim();
    const req = l.match(/^Requires:?\s*(.+)$/i);
    if (req) {
      for (const part of req[1].split(',')) {
        const m = part.trim().match(/^(\d+)\s*(?:\([a-z ]+\)\s*)?([A-Za-z]+)$/);
        const a = m && byWord(m[2]);
        if (a) out[a.key] = Math.max(out[a.key] || 0, Number(m[1]));
      }
      continue;
    }
    const kv = l.match(/^(Str|Dex|Int|Strength|Dexterity|Intelligence):\s*(\d+)/i);
    if (kv) { const a = byWord(kv[1]); if (a) out[a.key] = Math.max(out[a.key] || 0, Number(kv[2])); }
  }
  return Object.keys(out).length ? out : null;
}

// The flat attributes an item gives (its "+# to Strength" mods; "all Attributes" and the
// two-attribute mods are already split up by the parser), { Str, Dex, Int }.
function givenBy(item) {
  const st = (item && item.stats) || {};
  const out = {};
  for (const a of ATTRS) out[a.key] = Number(st[a.stat]) || 0;
  return out;
}

// The most of each attribute an item may ask for so you can still wear it in place of `replaced`:
// what you have now (Path of Building's Str/Dex/Int) less what the item you take off gives, plus
// a small buffer. null when Path of Building didn't say what you have.
function maxRequirements(stats, replaced, buffer = BUFFER) {
  if (!stats) return null;
  const give = givenBy(replaced);
  const out = {};
  let any = false;
  for (const a of ATTRS) {
    const have = finite(stats[a.key]);
    if (have == null) continue;
    out[a.key] = Math.max(0, Math.round(have - give[a.key] + buffer));
    any = true;
  }
  return any ? out : null;
}

// What you're missing to use an item: [{ key, name, need, have, more }], empty when you have enough.
// have: your attributes with the item on (Path of Building's "after" Str/Dex/Int already counts what
// the new item gives and what the old one took with it).
function shortfall(req, have) {
  if (!req || !have) return [];
  const out = [];
  for (const a of ATTRS) {
    const need = finite(req[a.key]); const h = finite(have[a.key]);
    if (need == null || h == null || h >= need) continue;
    out.push({ key: a.key, name: a.name, need, have: Math.round(h), more: Math.ceil(need - h) });
  }
  return out;
}

// "Needs 24 more Strength than you have" / "Needs 24 more Strength and 10 more Intelligence than you have"
function shortfallText(list) {
  if (!list || !list.length) return null;
  const parts = list.map((x) => `${x.more} more ${x.name}`);
  const joined = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return `Needs ${joined} than you have`;
}

// "Str ≤ 120, Dex ≤ 40, Int ≤ 15" for the budget line
function capsLabel(caps) {
  if (!caps) return null;
  const parts = ATTRS.filter((a) => finite(caps[a.key]) != null).map((a) => `${a.short} ≤ ${Math.round(caps[a.key])}`);
  return parts.length ? parts.join(', ') : null;
}

// the trade site's requirement filters for those caps: { str: { max }, dex: { max }, int: { max } }
function tradeFilters(caps) {
  if (!caps) return null;
  const out = {};
  for (const a of ATTRS) { const v = finite(caps[a.key]); if (v != null && v >= 0) out[a.trade] = { max: Math.round(v) }; }
  return Object.keys(out).length ? out : null;
}

module.exports = { ATTRS, BUFFER, requirementsOf, givenBy, maxRequirements, shortfall, shortfallText, capsLabel, tradeFilters };
