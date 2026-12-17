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
  if (PENALTIES.includes(lv.logPen)) return lv.logPen;
  return penaltyOfLevel(lv.level);
}

// Set PoB's resistancePenalty in the build's active config set (added when it isn't there).
function withResPenalty(xml, pen) {
  if (typeof xml !== 'string' || !PENALTIES.includes(pen)) return xml;
  const input = `<Input name="resistancePenalty" number="${pen}"/>`;
  const setIn = (body) => (/<Input\b[^>]*\bname="resistancePenalty"[^>]*\/>/.test(body)
    ? body.replace(/<Input\b[^>]*\bname="resistancePenalty"[^>]*\/>/, input)
    : input + body);
  const cfg = xml.match(/<Config\b([^>]*)>([\s\S]*?)<\/Config>/);
  if (cfg) {
    const active = (cfg[1].match(/\bactiveConfigSet="([^"]*)"/) || [])[1];
    let done = false;
    let inner = cfg[2].replace(/(<ConfigSet\b([^>]*)>)([\s\S]*?)(<\/ConfigSet>)/g, (all, open, attrs, body, close) => {
      const id = (attrs.match(/\bid="([^"]*)"/) || [])[1];
      if (done || (active != null && id !== active)) return all;
      done = true;
      return open + setIn(body) + close;
    });
    if (!done) {
      if (/<ConfigSet\b[^>]*\/>/.test(inner)) inner = inner.replace(/<ConfigSet\b([^>]*)\/>/, `<ConfigSet$1>${input}</ConfigSet>`);
      else inner = setIn(inner); // an old build: the inputs sit right in <Config>
    }
    return xml.replace(cfg[0], `<Config${cfg[1]}>${inner}</Config>`);
  }
  // an empty <Config/>, or none at all
  if (/<Config\b[^>]*\/>/.test(xml)) return xml.replace(/<Config\b([^>]*)\/>/, `<Config$1>${input}</Config>`);
  return xml.replace(/(<\/PathOfBuilding2?>\s*)$/, `<Config>${input}</Config>$1`);
}

// A line from the log (core/route parseLine) for the leveling setting: the new setting, or null
// when nothing changes. Follows whoever is playing (the setting is per game, like the search is).
function fromLog(lv, e) {
  if (!lv || !lv.on || !lv.fromLog || !e) return null;
  if (e.kind === 'level' && e.level > 0 && e.level !== Number(lv.level)) return { ...lv, level: Math.min(100, e.level) };
  if (e.kind === 'area') {
    const pen = penaltyOfArea(e.area, e.areaLevel);
    if (pen != null && pen !== lv.logPen) return { ...lv, logPen: pen };
  }
  return null;
}

module.exports = { PENALTIES, actOfArea, penaltyOfAct, penaltyOfArea, penaltyOfLevel, resPenaltyFor, withResPenalty, fromLog };
