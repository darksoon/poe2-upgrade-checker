'use strict';

const test = require('node:test');
const assert = require('node:assert');
const A = require('../src/core/attributes');
const T = require('../src/core/trade');
const { parseItem } = require('../src/core/parser');

const POE2_HELM = [
  'Item Class: Helmets', 'Rarity: Rare', 'Doom Visage', 'Expert Visored Helm', '--------',
  'Armour: 312 (augmented)', '--------', 'Requires: Level 65, 101 Str, 33 (augmented) Int', '--------',
  'Item Level: 79', '--------', '+89 to maximum Life', '+14 to Strength', '+6 to all Attributes',
].join('\n');
const POE1_HELM = [
  'Item Class: Helmets', 'Rarity: Rare', 'Doom Visage', 'Expert Visored Helm', '--------',
  'Requirements:', 'Level: 65', 'Str: 101 (unmet)', 'Dex: 40', '--------', 'Item Level: 79',
].join('\n');

test('attributes: requirements from the PoE2 and PoE1 item text', () => {
  assert.deepStrictEqual(A.requirementsOf({ raw: POE2_HELM }), { Str: 101, Int: 33 });
  assert.deepStrictEqual(A.requirementsOf({ raw: POE1_HELM }), { Str: 101, Dex: 40 });
  assert.deepStrictEqual(A.requirementsOf({ raw: 'Requires: Level 11, 14 Dex, 14 Int' }), { Dex: 14, Int: 14 });
  assert.strictEqual(A.requirementsOf({ raw: 'Requires: Level 11' }), null);
  assert.strictEqual(A.requirementsOf({}), null);
  assert.strictEqual(A.requirementsOf(null), null);
});

test('attributes: what an item gives, with "all Attributes" split by the parser', () => {
  const it = parseItem(POE2_HELM);
  assert.deepStrictEqual(A.givenBy(it), { Str: 20, Dex: 6, Int: 6 });
  assert.deepStrictEqual(A.givenBy(null), { Str: 0, Dex: 0, Int: 0 });
});

test('attributes: the most an item may ask for, less what the item you take off gives', () => {
  const stats = { Str: 120, Dex: 40, Int: 15 };
  // nothing taken off: what you have plus the buffer
  assert.deepStrictEqual(A.maxRequirements(stats, null), { Str: 125, Dex: 45, Int: 20 });
  // the helmet gives 20 Str, 6 Dex, 6 Int: without it you'd have 100 / 34 / 9
  assert.deepStrictEqual(A.maxRequirements(stats, parseItem(POE2_HELM)), { Str: 105, Dex: 39, Int: 14 });
  assert.deepStrictEqual(A.maxRequirements(stats, null, 0), { Str: 120, Dex: 40, Int: 15 });
  // never below 0; missing numbers are left out; no numbers at all: no caps
  assert.deepStrictEqual(A.maxRequirements({ Str: 3, Dex: null }, { stats: { '# to Strength': 30 } }), { Str: 0 });
  assert.strictEqual(A.maxRequirements(null, null), null);
  assert.strictEqual(A.maxRequirements({}, null), null);
});

test('attributes: what you are short of, and how it reads', () => {
  const need = A.shortfall({ Str: 101, Int: 33 }, { Str: 77, Dex: 50, Int: 40 });
  assert.deepStrictEqual(need, [{ key: 'Str', name: 'Strength', need: 101, have: 77, more: 24 }]);
  assert.strictEqual(A.shortfallText(need), 'Needs 24 more Strength than you have');
  const two = A.shortfall({ Str: 101, Dex: 20, Int: 33 }, { Str: 77, Dex: 10, Int: 23 });
  assert.strictEqual(A.shortfallText(two), 'Needs 24 more Strength, 10 more Dexterity and 10 more Intelligence than you have');
  assert.deepStrictEqual(A.shortfall({ Str: 50 }, { Str: 50 }), []);
  assert.deepStrictEqual(A.shortfall(null, { Str: 1 }), []);
  assert.deepStrictEqual(A.shortfall({ Str: 50 }, null), []);
  assert.deepStrictEqual(A.shortfall({ Str: 50 }, {}), []); // Path of Building didn't say: no warning
  assert.strictEqual(A.shortfallText([]), null);
});

test('attributes: trade filters and label', () => {
  assert.deepStrictEqual(A.tradeFilters({ Str: 105, Dex: 39, Int: 14 }), { str: { max: 105 }, dex: { max: 39 }, int: { max: 14 } });
  assert.strictEqual(A.tradeFilters(null), null);
  assert.strictEqual(A.tradeFilters({}), null);
  assert.strictEqual(A.capsLabel({ Str: 105, Dex: 39, Int: 14 }), 'Str ≤ 105, Dex ≤ 39, Int ≤ 14');
  assert.strictEqual(A.capsLabel(null), null);
});

test('leveling mode: attribute caps go into the trade search next to the level cap, and the label', () => {
  const body = { query: { filters: { req_filters: { filters: { lvl: { min: 1 } } } } } };
  T.applyBudget(body, { maxLevel: 34, maxAttrs: { Str: 105, Dex: 39, Int: 14 } }, 'poe2');
  assert.deepStrictEqual(body.query.filters.req_filters.filters, { lvl: { min: 1, max: 34 }, str: { max: 105 }, dex: { max: 39 }, int: { max: 14 } });
  assert.strictEqual(T.budgetLabel({ maxLevel: 34, maxAttrs: { Str: 105, Dex: 39, Int: 14 } }, 'poe2'), 'lvl ≤ 34 · Str ≤ 105, Dex ≤ 39, Int ≤ 14');
  assert.strictEqual(T.budgetLabel({ max: 20, currency: 'divine', divineRate: 150, maxLevel: 34, maxAttrs: { Str: 50 }, noCorrupted: true }, 'poe2'), '≤ 20 div (div listings only) · lvl ≤ 34 · Str ≤ 50 · not corrupted');
  // no attribute numbers (no Path of Building build): the search is as before
  const plain = { query: {} };
  T.applyBudget(plain, { maxLevel: 34, maxAttrs: null }, 'poe2');
  assert.deepStrictEqual(Object.keys(plain.query.filters.req_filters.filters), ['lvl']);
});
