#!/usr/bin/env node
'use strict';
// Makes src/data/levelcurve.json: how good each gear score stat can be at a given item level, so
// the gear score can judge a levelling character's items against what drops at its level (see
// src/core/levelcurve.js). Run it again when the bundled Path of Building 2 changes (a new patch):
//
//   node tools/level-curve.js
//
// Read from the bundled Path of Building 2 (vendor/pob/src/Data, item data (c) Grinding Gear Games):
// - Mods (ModItem.lua): for every stat the gear score profiles weigh, the highest roll of the best
//   tier with a mod level <= L that can roll on a base of that slot whose level requirement is <= L.
// - Bases (Bases/*.lua): "[Base] Armour / Evasion Rating / Energy Shield" is the best base of the
//   slot at level <= L with its best local "% increased" and flat defence mod at level <= L;
//   "[Weapon] Total DPS" is the best physical DPS (base damage, % increased Physical Damage, added
//   Physical Damage, attack speed) at level <= L, as a share of that weapon type's top, the median
//   over the weapon types; "[Base] Spirit" the best sceptre's Spirit.
// "*" is a stat's curve over all its weighted tiers, for slots without their own. The table keeps only the
// levels where the best value goes up.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'vendor', 'pob', 'src', 'Data');
const OUT = path.join(ROOT, 'src', 'data', 'levelcurve.json');
const MAX_LEVEL = 100;

const SLOT_OF_TYPE = {
  Helmet: 'Helmet', 'Body Armour': 'Body Armour', Gloves: 'Gloves', Boots: 'Boots',
  Belt: 'Belt', Amulet: 'Amulet', Ring: 'Ring',
  Shield: 'Offhand', Focus: 'Offhand', Quiver: 'Offhand',
};
const WEAPON_TYPES = ['Bow', 'Claw', 'Crossbow', 'Dagger', 'Flail', 'One Hand Axe', 'One Hand Mace', 'One Hand Sword', 'Sceptre', 'Spear', 'Staff', 'Talisman', 'Trap', 'Two Hand Axe', 'Two Hand Mace', 'Two Hand Sword', 'Wand'];
for (const t of WEAPON_TYPES) SLOT_OF_TYPE[t] = 'Weapon';

// ---------- mods ----------
const NUM = /\((-?[\d.]+)-(-?[\d.]+)\)|(-?[\d.]+)/g;
// "+(10-19) to maximum Life" -> { key: "# to maximum Life", values: [19] } (a range's top)
function normalise(text) {
  const values = [];
  const key = text.replace(NUM, (m, lo, hi, n) => { values.push(Number(hi != null ? hi : n)); return '#'; }).replace(/^\+/, '').replace(/ \+#/g, ' #');
  return { key, values };
}
function readMods() {
  const src = fs.readFileSync(path.join(DATA, 'ModItem.lua'), 'utf8');
  const mods = [];
  const re = /^\s*\["([^"]+)"\] = \{ type = "(Prefix|Suffix)", affix = "[^"]*", (.*?), statOrder = \{[^}]*\}, level = (\d+), group = "[^"]*", weightKey = \{ ([^}]*) \}, weightVal = \{ ([^}]*) \}/gm;
  let m;
  while ((m = re.exec(src))) {
    const lines = [...m[3].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]);
    if (lines.length !== 1) continue; // hybrids: their single-stat tiers are always at least as good
    const keys = [...m[5].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    const vals = m[6].split(',').map((x) => Number(x.trim())).filter((x) => Number.isFinite(x));
    const { key, values } = normalise(lines[0]);
    // "Adds # to # …": the average of the two tops
    const value = values.length === 2 && /^Adds # to #/.test(key) ? (values[0] + values[1]) / 2 : values[0];
    if (!Number.isFinite(value) || value <= 0) continue;
    mods.push({ id: m[1], level: Number(m[4]), key, value, weightKey: keys, weightVal: vals });
  }
  return mods;
}
// Path of Building's rule: the first weight key the base has decides
function canRoll(mod, tags) {
  for (let i = 0; i < mod.weightKey.length; i++) if (tags.has(mod.weightKey[i])) return (mod.weightVal[i] || 0) > 0;
  return false;
}

// ---------- bases ----------
function readBases() {
  const out = [];
  for (const f of fs.readdirSync(path.join(DATA, 'Bases'))) {
    const src = fs.readFileSync(path.join(DATA, 'Bases', f), 'utf8');
    for (const block of src.split(/^itemBases\[/m).slice(1)) {
      const type = (block.match(/^\s*type = "([^"]+)"/m) || [])[1];
      const slot = SLOT_OF_TYPE[type];
      if (!slot) continue;
      const tags = new Set([...((block.match(/^\s*tags = \{([^}]*)\}/m) || [])[1] || '').matchAll(/(\w+) = true/g)].map((x) => x[1]));
      if (tags.has('not_for_sale') || tags.has('demigods') || /^\s*hidden = true/m.test(block)) continue;
      const num = (obj, k) => { const mm = (block.match(new RegExp(`^\\s*${obj} = \\{([^}]*)\\}`, 'm')) || [])[1] || ''; const x = mm.match(new RegExp(`\\b${k} = ([\\d.]+)`)); return x ? Number(x[1]) : 0; };
      out.push({
        name: (block.match(/^\s*name = "([^"]+)"/m) || [])[1], type, slot, tags,
        req: num('req', 'level'),
        armour: { Armour: num('armour', 'Armour'), Evasion: num('armour', 'Evasion'), EnergyShield: num('armour', 'EnergyShield') },
        weapon: { min: num('weapon', 'PhysicalMin'), max: num('weapon', 'PhysicalMax'), aps: num('weapon', 'AttackRateBase') },
        spirit: Number((block.match(/^\s*spirit = (\d+)/m) || [])[1] || 0),
      });
    }
  }
  return out;
}

const mods = readMods();
const bases = readBases();
const rollable = new Map(); // base -> mods it can roll
for (const b of bases) rollable.set(b, mods.filter((m) => canRoll(m, b.tags)));
const bestMod = (b, L, test) => {
  let v = 0;
  for (const m of rollable.get(b)) if (m.level <= L && test(m.key) && m.value > v) v = m.value;
  return v;
};

// the keys the gear score profiles weigh
const gear = require(path.join(ROOT, 'src', 'core', 'gearscore.js'));
const tests = new Map();
const addBuild = (b) => { for (const e of (b && b.stats) || []) tests.set(e.test.source + '/' + e.test.flags, e.test); };
for (const id of Object.keys(gear.BUILDS)) addBuild(gear.getBuild(id));
const parts = gear.buildParts();
for (const o of parts.off) for (const d of parts.def) addBuild(gear.getBuild(`${o.id}/${d.id}`));
const wanted = (key) => [...tests.values()].some((t) => t.test(key));

// breakpoints [[level, value], …] of a "best at level <= L" function
function curve(fn) {
  const out = []; let last = 0;
  for (let L = 1; L <= MAX_LEVEL; L++) {
    const v = Math.round(fn(L) * 10) / 10;
    if (v > last) { out.push([L, v]); last = v; }
  }
  return out;
}

const keys = {};
const modKeys = [...new Set(mods.map((m) => m.key))].filter(wanted).sort();
const SLOTS = [...new Set(bases.map((b) => b.slot))];
for (const key of modKeys) {
  for (const slot of SLOTS) {
    const bs = bases.filter((b) => b.slot === slot);
    const c = curve((L) => Math.max(0, ...bs.filter((b) => b.req <= L).map((b) => bestMod(b, L, (k) => k === key))));
    if (c.length) (keys[key] = keys[key] || {})[slot] = c;
  }
  // "*": every tier of the stat that rolls anywhere (for a slot without its own curve). Tiers
  // without any weight (special mods; also the weapons' spell damage in this data) are left out.
  const all = mods.filter((m) => m.key === key && m.weightVal.some((v) => v > 0));
  const c = curve((L) => Math.max(0, ...all.filter((m) => m.level <= L).map((m) => m.value)));
  if (c.length) (keys[key] = keys[key] || {})['*'] = c;
}

// base defences
const DEF = {
  Armour: { stat: '[Base] Armour', pct: /^#% increased Armour( and (Evasion|Energy Shield)|, Evasion and Energy Shield)?$/, flat: /^# to Armour$/ },
  Evasion: { stat: '[Base] Evasion Rating', pct: /^#% increased (Armour and )?Evasion( Rating)?( and Energy Shield)?$/, flat: /^# to Evasion Rating$/ },
  EnergyShield: { stat: '[Base] Energy Shield', pct: /^#% increased (Armour and |Evasion and )?Energy Shield$|^#% increased Armour, Evasion and Energy Shield$/, flat: /^# to maximum Energy Shield$/ },
};
for (const [d, x] of Object.entries(DEF)) {
  for (const slot of ['Helmet', 'Body Armour', 'Gloves', 'Boots', 'Offhand']) {
    const bs = bases.filter((b) => b.slot === slot && b.armour[d] > 0);
    const c = curve((L) => Math.max(0, ...bs.filter((b) => b.req <= L).map((b) => b.armour[d] * (1 + bestMod(b, L, (k) => x.pct.test(k)) / 100) + bestMod(b, L, (k) => x.flat.test(k)))));
    if (c.length) (keys[x.stat] = keys[x.stat] || {})[slot] = c;
  }
}

// weapon DPS: share of each weapon type's top, the median over the types
const dpsOf = (b, L) => {
  const avg = (b.weapon.min + b.weapon.max) / 2;
  const pct = bestMod(b, L, (k) => k === '#% increased Physical Damage');
  const added = bestMod(b, L, (k) => k === 'Adds # to # Physical Damage');
  const as = bestMod(b, L, (k) => k === '#% increased Attack Speed');
  return (avg * (1 + pct / 100) + added) * b.weapon.aps * (1 + as / 100);
};
const shares = [];
for (const t of WEAPON_TYPES) {
  const bs = bases.filter((b) => b.type === t && b.weapon.max > 0);
  if (!bs.length) continue;
  const best = (L) => Math.max(0, ...bs.filter((b) => b.req <= L).map((b) => dpsOf(b, L)));
  const top = best(MAX_LEVEL);
  if (top > 0) shares.push((L) => best(L) / top);
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };
keys['[Weapon] Total DPS'] = { Weapon: curve((L) => 100 * median(shares.map((f) => f(L)))) };

// Spirit on sceptres
keys['[Base] Spirit'] = { Weapon: curve((L) => Math.max(0, ...bases.filter((b) => b.slot === 'Weapon' && b.spirit > 0 && b.req <= L).map((b) => b.spirit))) };

const version = (() => { try { return fs.readFileSync(path.join(ROOT, 'vendor', 'pob', '.pob-version'), 'utf8').trim(); } catch (_) { return null; } })();
const out = {
  source: 'Path of Building 2 data (vendor/pob/src/Data: ModItem.lua, Bases/*.lua), item data (c) Grinding Gear Games. Made by tools/level-curve.js.',
  pob: version,
  keys,
};
fs.writeFileSync(OUT, JSON.stringify(out) + '\n');
console.log(`${Object.keys(keys).length} stats, ${bases.length} bases, ${mods.length} mods -> ${path.relative(ROOT, OUT)} (${fs.statSync(OUT).size} bytes)`);
