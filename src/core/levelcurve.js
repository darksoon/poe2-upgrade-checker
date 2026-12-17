'use strict';

// How good a gear score stat can be at a character level (levelling mode).
//
// The gear score's "excellent roll" for each stat is an endgame number (45% resistance, 100 life,
// 1200 Armour on a body armour, 400 weapon DPS…), so in the campaign almost every item was a D.
// With a level, each stat's excellent roll is scaled by the share of the stat's top roll that can
// drop at that level: the best tier with a mod level <= the character's level, on a base of that
// slot it can already wear (src/data/levelcurve.json, made from Path of Building 2's mod and base
// data by tools/level-curve.js). Item level is taken as the character's level: campaign drops come
// from areas about your level.
//   share(L) = best roll at level <= L / best roll at any level
// Flat stats (life, resistances, attributes) grow with their mod tiers; base Armour/Evasion/Energy
// Shield and weapon DPS grow with the bases too, so they start lower.

const DATA = require('../data/levelcurve.json');

const KEYS = Object.keys(DATA.keys);
const MIN_SHARE = 0.05;
const TOP = 100;

const valueAt = (c, L) => { let v = 0; for (const [l, x] of c || []) { if (l > L) break; v = x; } return v; };

const keysOf = new Map(); // test -> table keys it covers
function keysFor(test) {
  const id = test.source + '/' + test.flags;
  if (!keysOf.has(id)) keysOf.set(id, KEYS.filter((k) => test.test(k)));
  return keysOf.get(id);
}

// share of the top roll for one stat on a slot: { share, from } or null when the table doesn't know it
function statShare(test, slot, level) {
  const keys = keysFor(test);
  if (!keys.length) return null;
  let now = 0; let top = 0; let from = Infinity;
  for (const k of keys) {
    const c = DATA.keys[k][slot] || DATA.keys[k]['*'];
    if (!c || !c.length) continue;
    now = Math.max(now, valueAt(c, level));
    top = Math.max(top, valueAt(c, TOP));
    from = Math.min(from, c[0][0]);
  }
  if (!(top > 0)) return null;
  return { share: now / top, from };
}

// a stat the table doesn't know: the median share of the flat stats every slot has
const FLAT = ['# to maximum Life', '#% to Fire Resistance', '#% to Cold Resistance', '#% to Lightning Resistance', '# to Strength', '# to Dexterity', '# to Intelligence', '# to maximum Mana'];
const fallback = new Map();
function flatShare(level) {
  if (!fallback.has(level)) {
    const s = FLAT.filter((k) => DATA.keys[k]).map((k) => valueAt(DATA.keys[k]['*'], level) / valueAt(DATA.keys[k]['*'], TOP)).sort((a, b) => a - b);
    fallback.set(level, s.length ? s[Math.floor(s.length / 2)] : 1);
  }
  return fallback.get(level);
}

// For a gear score entry ({ test }) on a slot at a character level:
//   { factor: what to multiply its excellent roll by (0.05-1), reachable: can it roll at this level }
// level <= 0 or none: { factor: 1, reachable: true } (no scaling).
function levelScale(entry, slot, level) {
  const L = Math.floor(Number(level) || 0);
  if (!(L > 0) || !entry || !entry.test || slot === 'Jewel') return { factor: 1, reachable: true };
  const lv = Math.min(L, TOP);
  const s = statShare(entry.test, slot, lv);
  if (!s) return { factor: Math.max(MIN_SHARE, Math.min(1, flatShare(lv))), reachable: true };
  const reachable = lv >= s.from;
  // below its first tier: judge a stray roll (an item from a higher-level area) by that first tier
  const share = reachable ? s.share : statShare(entry.test, slot, s.from).share;
  return { factor: Math.max(MIN_SHARE, Math.min(1, share)), reachable };
}

module.exports = { levelScale, statShare, source: DATA.source, pob: DATA.pob };
