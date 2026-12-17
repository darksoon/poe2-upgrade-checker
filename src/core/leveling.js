'use strict';

// Levelling (PoE2): the elemental resistance penalty you have right now, and what the game's log says
// about your level and where you are.
//
// Path of Building 2 defaults its "Elemental Resistance penalty" to the endgame's -60%. A character in
// the campaign has far less (0% in Act 1, then -10% per act), so every resistance, "LOSES RESISTANCE"
// verdict and resistance-first search was judged against a cap the character doesn't have yet.
// Values as in Path of Building 2's ConfigOptions.lua (resistancePenalty); the area-level steps for
// the interludes/endgame are from the 0.5.5 tables, which 1.0 kept.

const PENALTIES = [0, -10, -20, -30, -40, -50, -60]; // the values PoB 2 offers for resistancePenalty

// Act of a campaign area id from Client.txt ("G3_10", "G3_town" -> 3); null for anything else
function actOfArea(area) {
  const m = String(area || '').match(/^G(\d+)_/i);
  const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= 6 ? n : null;
}
const penaltyOfAct = (act) => (act >= 1 && act <= 6 ? (1 - act) * 10 : null);

// the penalty in an area: its act when it's a campaign area, else by the area's level
// (interludes 54-59: -40%, 60-64: -50%, endgame 65+: -60%); null when it can't tell (league zones…)
function penaltyOfArea(area, areaLevel) {
  const act = actOfArea(area);
  if (act) return penaltyOfAct(act);
  const lv = Number(areaLevel) || 0;
  if (/^Map/i.test(String(area || '')) || lv >= 65) return -60;
  if (lv >= 60) return -50;
  if (lv >= 54) return -40;
  return null;
}

// without the log: a guess from the character's level (the route's act level ranges)
function penaltyOfLevel(level) {
  const lv = Number(level) || 0;
  if (lv <= 0) return null;
  if (lv <= 14) return 0;
  if (lv <= 29) return -10;
  if (lv <= 41) return -20;
  if (lv <= 50) return -30;
  if (lv <= 59) return -40;
  if (lv <= 64) return -50;
  return -60;
}

// The penalty to calculate with, from the leveling setting:
//   { on, level, res: 'auto' (default) | 'build' | 0…-60, logPen }
// null: leave the build's own setting alone (levelling off, or "as in my build").
function resPenaltyFor(lv) {
  if (!lv || !lv.on) return null;
  const res = lv.res == null ? 'auto' : lv.res;
  if (res === 'build') return null;
  if (res !== 'auto') return PENALTIES.includes(Number(res)) ? Number(res) : null;
  // where the log last saw you counts only while the level comes from the log (it goes stale otherwise)
  if (lv.fromLog && PENALTIES.includes(lv.logPen)) return lv.logPen;
  return penaltyOfLevel(lv.level);
}

// Set PoB's resistancePenalty in the build's active config set (added when it isn't there).
function withResPenalty(xml, pen) {
  if (typeof xml !== 'string' || !PENALTIES.includes(pen)) return xml;
  const input = `<Input name="resistancePenalty" number="${pen}"/>`;
  // (replacements by function: a "$&" or "$'" in the build's text must stay as it is)
  const PEN = /<Input\b[^>]*\bname="resistancePenalty"[^>]*\/>/;
  const setIn = (body) => (PEN.test(body) ? body.replace(PEN, () => input) : input + body);
  const cfg = xml.match(/<Config\b([^>]*)>([\s\S]*?)<\/Config>/);
  if (cfg) {
    const active = (cfg[1].match(/\bactiveConfigSet="([^"]*)"/) || [])[1];
    const idOf = (attrs) => (attrs.match(/\bid="([^"]*)"/) || [])[1];
    let done = false;
    // every config set, open (<ConfigSet …>…</ConfigSet>) or empty (<ConfigSet …/>): the active one
    // (or the first, when the build names none) gets the penalty
    let inner = cfg[2].replace(/<ConfigSet\b([^>]*?)(\/>|>([\s\S]*?)<\/ConfigSet>)/g, (all, attrs, rest, body) => {
      if (done || (active != null && idOf(attrs) !== active)) return all;
      done = true;
      return rest === '/>' ? `<ConfigSet${attrs}>${input}</ConfigSet>` : `<ConfigSet${attrs}>${setIn(body)}</ConfigSet>`;
    });
    if (!done && !/<ConfigSet\b/.test(inner)) inner = setIn(inner); // an old build: the inputs sit right in <Config>
    if (!done && /<ConfigSet\b/.test(inner)) return xml; // the active set isn't there: leave the build alone
    return xml.replace(cfg[0], () => `<Config${cfg[1]}>${inner}</Config>`);
  }
  // an empty <Config/>, or none at all
  if (/<Config\b[^>]*\/>/.test(xml)) return xml.replace(/<Config\b([^>]*)\/>/, (all, attrs) => `<Config${attrs}>${input}</Config>`);
  return xml.replace(/(<\/PathOfBuilding2?>\s*)$/, (end) => `<Config>${input}</Config>${end}`);
}

const sameName = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

// A line from the log (core/route parseLine) for the leveling setting: the new setting, or null
// when nothing changes.
// Area lines are always the local player's zone, so they count as they come. Level-ups are also
// logged for party members, so only your character's count: `own` (the app's linked character or
// the route's), else the one the log follows already (lv.logChar), else the first one seen live
// (`opts.adopt`; never while catching up on old log lines, which may be another character's).
function fromLog(lv, e, own, opts = {}) {
  if (!lv || !lv.on || !lv.fromLog || !e) return null;
  if (e.kind === 'level' && e.level > 0) {
    const mine = own || lv.logChar;
    if (mine ? !sameName(e.character, mine) : !opts.adopt) return null;
    const next = { ...lv };
    if (!mine && e.character) next.logChar = e.character;
    if (own && !sameName(lv.logChar, own)) next.logChar = own;
    if (e.level !== Number(lv.level)) next.level = Math.min(100, e.level);
    return next.level !== lv.level || next.logChar !== lv.logChar ? next : null;
  }
  if (e.kind === 'area') {
    const pen = penaltyOfArea(e.area, e.areaLevel);
    if (pen != null && pen !== lv.logPen) return { ...lv, logPen: pen };
  }
  return null;
}

module.exports = { PENALTIES, actOfArea, penaltyOfAct, penaltyOfArea, penaltyOfLevel, resPenaltyFor, withResPenalty, fromLog };
