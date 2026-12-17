'use strict';
const test = require('node:test');
const assert = require('node:assert');
const L = require('../src/core/leveling');

test('leveling: the act and penalty of an area from Client.txt', () => {
  assert.strictEqual(L.actOfArea('G1_1'), 1);
  assert.strictEqual(L.actOfArea('G3_10_Airlock'), 3);
  assert.strictEqual(L.actOfArea('G3_town'), 3);
  assert.strictEqual(L.actOfArea('Conquerors_Carver'), null);
  assert.strictEqual(L.penaltyOfArea('G1_4', 5), 0);
  assert.strictEqual(L.penaltyOfArea('G3_10', 38), -20);
  assert.strictEqual(L.penaltyOfArea('G6_2', 62), -50);
  assert.strictEqual(L.penaltyOfArea('Conquerors_Carver', 38), null, 'a league zone says nothing');
  assert.strictEqual(L.penaltyOfArea('P1_3', 56), -40, 'an interlude by its level');
  assert.strictEqual(L.penaltyOfArea('MapLostTowers', 70), -60);
});

test('leveling: which penalty to calculate with', () => {
  assert.strictEqual(L.resPenaltyFor(null), null);
  assert.strictEqual(L.resPenaltyFor({ on: false, level: 30 }), null, 'levelling off: the build decides');
  assert.strictEqual(L.resPenaltyFor({ on: true, level: 30, res: 'build' }), null);
  assert.strictEqual(L.resPenaltyFor({ on: true, level: 30, res: -40 }), -40, 'picked by hand');
  assert.strictEqual(L.resPenaltyFor({ on: true, level: 30, res: -15 }), null, 'not a value PoB knows');
  assert.strictEqual(L.resPenaltyFor({ on: true, level: 39, fromLog: true, logPen: -10 }), -10, 'auto: from the log');
  assert.strictEqual(L.resPenaltyFor({ on: true, level: 80, fromLog: false, logPen: -20 }), -60, 'a stale act from the log no longer counts once "from the log" is off');
  assert.strictEqual(L.resPenaltyFor({ on: true, level: 39 }), -20, 'auto without the log: a guess from the level');
  assert.strictEqual(L.resPenaltyFor({ on: true, level: 10 }), 0);
  assert.strictEqual(L.resPenaltyFor({ on: true, level: 80 }), -60);
  assert.strictEqual(L.resPenaltyFor({ on: true }), null);
});

test('leveling: resistancePenalty goes into the active config set of the build', () => {
  const xml = '<PathOfBuilding2><Build level="39"/><Config activeConfigSet="2"><ConfigSet id="1"><Input name="a" number="1"/></ConfigSet><ConfigSet id="2"><Input name="resistancePenalty" number="-60"/><Input name="b" number="2"/></ConfigSet></Config></PathOfBuilding2>';
  const out = L.withResPenalty(xml, -20);
  assert.ok(out.includes('<ConfigSet id="2"><Input name="resistancePenalty" number="-20"/><Input name="b" number="2"/></ConfigSet>'), out);
  assert.ok(out.includes('<ConfigSet id="1"><Input name="a" number="1"/></ConfigSet>'), 'the other set stays');
  // added when the build doesn't set it (PoB then defaults to the endgame's -60%)
  const out2 = L.withResPenalty('<PathOfBuilding2><Config activeConfigSet="1"><ConfigSet id="1"><Input name="x" number="1"/></ConfigSet></Config></PathOfBuilding2>', 0);
  assert.ok(out2.includes('<ConfigSet id="1"><Input name="resistancePenalty" number="0"/><Input name="x" number="1"/></ConfigSet>'), out2);
  // an old build without config sets, an empty one, and none at all
  assert.ok(L.withResPenalty('<PathOfBuilding2><Config><Input name="x" number="1"/></Config></PathOfBuilding2>', -10).includes('<Config><Input name="resistancePenalty" number="-10"/><Input name="x" number="1"/></Config>'));
  assert.ok(L.withResPenalty('<PathOfBuilding2><Build/><Config/></PathOfBuilding2>', -10).includes('<Config><Input name="resistancePenalty" number="-10"/></Config>'));
  assert.strictEqual(L.withResPenalty('<PathOfBuilding2><Build/></PathOfBuilding2>', -30), '<PathOfBuilding2><Build/><Config><Input name="resistancePenalty" number="-30"/></Config></PathOfBuilding2>');
  // the active set written empty, "$&" in the build's text, no active set named, an active set that isn't there
  const empty = L.withResPenalty('<PathOfBuilding2><Config activeConfigSet="2"><ConfigSet id="1"><Input name="a" number="1"/></ConfigSet><ConfigSet id="2"/></Config></PathOfBuilding2>', -20);
  assert.ok(empty.includes('<ConfigSet id="1"><Input name="a" number="1"/></ConfigSet><ConfigSet id="2"><Input name="resistancePenalty" number="-20"/></ConfigSet>'), empty);
  const dollar = '<PathOfBuilding2><Notes>a $& b $\' c</Notes><Config activeConfigSet="1"><ConfigSet id="1"><Input name="t" string="$&amp;"/></ConfigSet></Config></PathOfBuilding2>';
  const outD = L.withResPenalty(dollar, -10);
  assert.ok(outD.includes('<Notes>a $& b $\' c</Notes>') && outD.includes('<Input name="resistancePenalty" number="-10"/><Input name="t" string="$&amp;"/>'), outD);
  assert.ok(L.withResPenalty('<PathOfBuilding2><Config><ConfigSet id="1"/><ConfigSet id="2"/></Config></PathOfBuilding2>', 0).includes('<ConfigSet id="1"><Input name="resistancePenalty" number="0"/></ConfigSet><ConfigSet id="2"/>'));
  const missing = '<PathOfBuilding2><Config activeConfigSet="9"><ConfigSet id="1"/></Config></PathOfBuilding2>';
  assert.strictEqual(L.withResPenalty(missing, -20), missing);
  // nothing to set: the build as it is
  assert.strictEqual(L.withResPenalty(xml, null), xml);
  assert.strictEqual(L.withResPenalty(xml, -15), xml);
});

test('leveling: the log moves the level and the penalty, only when asked to', () => {
  const lv = { on: true, level: 29, fromLog: true };
  assert.deepStrictEqual(L.fromLog(lv, { kind: 'level', character: 'Wanderin', className: 'Schamane', level: 39 }, 'Wanderin'), { ...lv, level: 39, logChar: 'Wanderin' });
  assert.deepStrictEqual(L.fromLog(lv, { kind: 'area', area: 'G3_10', areaLevel: 38 }), { ...lv, logPen: -20 });
  assert.strictEqual(L.fromLog({ ...lv, logPen: -20 }, { kind: 'area', area: 'G3_town', areaLevel: 44 }), null, 'same act: nothing changes');
  assert.strictEqual(L.fromLog(lv, { kind: 'area', area: 'Conquerors_Carver', areaLevel: 38 }), null);
  assert.strictEqual(L.fromLog({ ...lv, fromLog: false }, { kind: 'level', level: 39 }), null);
  assert.strictEqual(L.fromLog({ ...lv, on: false }, { kind: 'level', level: 39 }), null);
});

test('leveling: only your own character\'s level-ups move the level', () => {
  const lv = { on: true, level: 39, fromLog: true };
  const lvl = (character, level) => ({ kind: 'level', character, className: 'Hexe', level });
  // a party member levelling up
  assert.strictEqual(L.fromLog(lv, lvl('Freund', 7), 'Wanderin', { adopt: true }), null);
  assert.strictEqual(L.fromLog({ ...lv, logChar: 'Wanderin' }, lvl('Freund', 7), null, { adopt: true }), null, 'the character the log already follows');
  assert.deepStrictEqual(L.fromLog({ ...lv, logChar: 'Wanderin' }, lvl('wanderin', 40), null), { ...lv, logChar: 'Wanderin', level: 40 }, 'names match without case');
  // nobody known yet: the first one seen live, never one from the old lines read at start
  assert.strictEqual(L.fromLog(lv, lvl('Zweitchar', 12), null, { adopt: false }), null);
  assert.deepStrictEqual(L.fromLog(lv, lvl('Wanderin', 40), null, { adopt: true }), { ...lv, level: 40, logChar: 'Wanderin' });
  // the app's linked character wins over an older pick
  assert.deepStrictEqual(L.fromLog({ ...lv, logChar: 'Alt' }, lvl('Wanderin', 39), 'Wanderin'), { ...lv, logChar: 'Wanderin' });
  assert.strictEqual(L.fromLog({ ...lv, logChar: 'Wanderin' }, lvl('Wanderin', 39), 'Wanderin'), null, 'nothing new');
});
