'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { normalizePobQuery } = require('../src/core/pobquery');

const STATS = [{ type: 'weight', value: { min: 10 }, filters: [{ id: 'explicit.stat_1', value: { weight: 1 } }] }];

test('PoB query: the bare query table from newer PoB gets wrapped in { query, sort }', () => {
  const q = normalizePobQuery({ filters: { type_filters: {} }, status: { option: 'online' }, stats: STATS });
  assert.deepStrictEqual(q.query.stats, STATS);
  assert.ok(q.query.filters && q.query.status);
  assert.deepStrictEqual(q.sort, { 'statgroup.0': 'desc' });
});

test('PoB query: an already wrapped query (object or JSON string) is kept as it is', () => {
  const wrapped = { query: { stats: STATS }, sort: { price: 'asc' } };
  assert.deepStrictEqual(normalizePobQuery(wrapped), wrapped);
  assert.deepStrictEqual(normalizePobQuery(JSON.stringify(wrapped)), wrapped);
});

test('PoB query: no usable search throws PoB own error message, or a clear one', () => {
  assert.throws(() => normalizePobQuery(null, 'found no mods'), /found no mods/);
  assert.throws(() => normalizePobQuery({ filters: {} }), /no search for this slot/);
  assert.throws(() => normalizePobQuery('not json'), /no search for this slot/);
});
