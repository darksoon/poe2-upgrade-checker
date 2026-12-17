'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { parseItem } = require('../src/core/parser');
const { gearScore, searchWeights, usefulness, topStats } = require('../src/core/gearscore');
const { levelScale } = require('../src/core/levelcurve');

const HELMET = `Item Class: Helmets
Rarity: Rare
Gale Crown
Soldier Greathelm
--------
Armour: 160 (augmented)
--------
Item Level: 31
--------
+45 to maximum Life
+18% to Fire Resistance
+15% to Cold Resistance
+12 to Strength`;

const LIFE = { test: /^# to maximum Life$/ };
const FIRE = { test: /^#% to Fire Resistance$/ };

test('level curve: resistances follow their mod tiers (best fire res tier at level 30 is 16-20 of 45)', () => {
  assert.strictEqual(Math.round(levelScale(FIRE, 'Helmet', 30).factor * 1000), Math.round((20 / 45) * 1000));
  assert.strictEqual(levelScale(FIRE, 'Helmet', 82).factor, 1);
  assert.strictEqual(levelScale(FIRE, 'Helmet', 100).factor, 1);
});

test('level curve: per slot (a ring tops out at 139 life, a body armour at 250)', () => {
  assert.strictEqual(Math.round(levelScale(LIFE, 'Ring', 30).factor * 139), 59);
  assert.strictEqual(Math.round(levelScale(LIFE, 'Body Armour', 30).factor * 250), 59);
  assert.ok(levelScale(LIFE, 'Ring', 30).factor > levelScale(LIFE, 'Body Armour', 30).factor);
});

test('level curve: grows with the level, base defences and weapon DPS start lower than flat stats', () => {
  const AR = { test: /^\[Base\] (Armour|Evasion Rating)$/ };
  const DPS = { test: /^\[Weapon\] Total DPS$/ };
  let last = 0;
  for (const L of [1, 10, 20, 30, 45, 60, 75, 82]) {
    const f = levelScale(LIFE, 'Helmet', L).factor;
    assert.ok(f >= last, `life share at ${L}`);
    last = f;
  }
  assert.ok(levelScale(DPS, 'Weapon', 30).factor < levelScale(FIRE, 'Helmet', 30).factor);
  assert.ok(levelScale(AR, 'Body Armour', 30).factor < 0.5);
  assert.strictEqual(levelScale(DPS, 'Weapon', 82).factor, 1);
});

test('level curve: no level, a jewel, or an unknown stat', () => {
  assert.deepStrictEqual(levelScale(LIFE, 'Helmet', 0), { factor: 1, reachable: true });
  assert.deepStrictEqual(levelScale(LIFE, 'Helmet', undefined), { factor: 1, reachable: true });
  assert.deepStrictEqual(levelScale(LIFE, 'Jewel', 20), { factor: 1, reachable: true });
  const odd = levelScale({ test: /^Something no item has$/ }, 'Helmet', 30);
  assert.ok(odd.reachable && odd.factor > 0.05 && odd.factor < 1);
});

test('level curve: a stat that cannot roll yet is out of reach', () => {
  // +1 to Level of all Spell Skills rolls on rings from level 45 (Path of Building 2's data)
  const SPELL = { test: /^# to Level of all Spell Skills$/ };
  const l30 = levelScale(SPELL, 'Ring', 30);
  assert.strictEqual(l30.reachable, false);
  assert.strictEqual(l30.factor, 1); // a stray +1 is judged as that first (and only) tier
  assert.strictEqual(levelScale(SPELL, 'Ring', 45).reachable, true);
});

test('gear score in levelling mode: a level-30 rare is judged against level-30 drops', () => {
  const it = parseItem(HELMET);
  const end = gearScore(it, { build: 'life-res' });
  const l30 = gearScore(it, { build: 'life-res', level: 30 });
  assert.strictEqual(end.grade, 'D');
  assert.ok(l30.score >= end.score + 25, `${end.score} -> ${l30.score}`);
  assert.strictEqual(l30.level, 30);
  assert.strictEqual(end.level, undefined);
  // a higher level expects more of the same item
  assert.ok(gearScore(it, { build: 'life-res', level: 60 }).score < l30.score);
  // level 82+ is the endgame again
  assert.strictEqual(gearScore(it, { build: 'life-res', level: 90 }).score, end.score);
});

test('gear score without a level is exactly what it was', () => {
  const it = parseItem(HELMET);
  const a = gearScore(it, { build: 'life-res' });
  const b = gearScore(it, { build: 'life-res', level: 0 });
  assert.deepStrictEqual(b, a);
  assert.deepStrictEqual(searchWeights('Helmet', { build: 'life-res', level: 0 }), searchWeights('Helmet', { build: 'life-res' }));
});

test('search weights and top stats use the excellent rolls at your level', () => {
  const end = Object.fromEntries(searchWeights('Helmet', { build: 'life-res' }).map((w) => [w.label, w]));
  const l30 = Object.fromEntries(searchWeights('Helmet', { build: 'life-res', level: 30 }).map((w) => [w.label, w]));
  assert.strictEqual(end['Fire res'].cap, 45);
  assert.ok(l30['Fire res'].cap < 25 && l30['Fire res'].cap > 15);
  assert.ok(l30.Life.w > end.Life.w);
  assert.ok(usefulness('Helmet', '# to maximum Life', { build: 'life-res', level: 30 }) > usefulness('Helmet', '# to maximum Life', { build: 'life-res' }));
  const top = topStats('Helmet', 2, { build: 'life-res', level: 30 });
  assert.ok(top.every((t) => t.cap > 0));
});
