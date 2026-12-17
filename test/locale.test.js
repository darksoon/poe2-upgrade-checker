'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const L = require('../src/core/locale');
const { parseItem } = require('../src/core/parser');

const excerpt = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'locale-de-excerpt.json'), 'utf8'));
const dict = L.buildDictionary(excerpt);
const C = L.compile(dict);
const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', 'de', name), 'utf8');
const de = (text) => { const r = L.toEnglish(text, C); return { ...r, item: parseItem(r.text) }; };

test('locale: German text is recognised by its first line', () => {
  assert.ok(L.isGerman('Gegenstandsklasse: Ringe\nSeltenheit: Selten'));
  assert.ok(!L.isGerman('Item Class: Rings\nRarity: Rare'));
  assert.ok(!L.isGerman(''));
});

test('locale: the dictionary pairs stats by id, uniques one to one and bases between anchors', () => {
  const d = L.buildDictionary({
    deStats: { result: [{ id: 'pseudo', entries: [{ id: 'p1', text: '+X% gesamt' }] }, { id: 'explicit', entries: [
      { id: 's1', text: '# zu maximalem Leben' }, { id: 's2', text: '# zu Rüstung (Lokal)' },
      { id: 's3', text: 'Belegt #', option: { options: [{ id: 1, text: 'Eisenhaut' }] } },
    ] }] },
    enStats: { result: [{ id: 'pseudo', entries: [{ id: 'p1', text: '+#% total' }] }, { id: 'explicit', entries: [
      { id: 's1', text: '# to maximum Life' }, { id: 's2', text: '# to Armour (Local)' },
      { id: 's3', text: 'Allocates #', option: { options: [{ id: 1, text: 'Ironskin' }] } },
    ] }] },
    // the English list has one base more ("Extra Helm") in the second stretch: that stretch stays unmapped
    deItems: { result: [{ id: 'armour', entries: [
      { type: 'Helm A' }, { type: 'Helm B' }, { type: 'Helm C' }, { type: 'Helm D' }, { type: 'Helm E' },
      { type: 'Helm B', name: 'Krone', flags: { unique: true } }, { type: 'Helm D', name: 'Haube', flags: { unique: true } },
    ] }] },
    enItems: { result: [{ id: 'armour', entries: [
      { type: 'A Helm' }, { type: 'B Helm' }, { type: 'C Helm' }, { type: 'Extra Helm' }, { type: 'D Helm' }, { type: 'E Helm' },
      { type: 'B Helm', name: 'Crown', flags: { unique: true } }, { type: 'D Helm', name: 'Hood', flags: { unique: true } },
    ] }] },
  });
  assert.deepStrictEqual(d.stats, [['# zu maximalem Leben', '# to maximum Life'], ['# zu Rüstung', '# to Armour'], ['Belegt Eisenhaut', 'Allocates Ironskin']]);
  assert.deepStrictEqual(d.uniques, [['Krone', 'Crown'], ['Haube', 'Hood']]);
  const bases = new Map(d.bases);
  assert.strictEqual(bases.get('Helm A'), 'A Helm');
  assert.strictEqual(bases.get('Helm B'), 'B Helm');
  assert.strictEqual(bases.get('Helm C'), undefined, 'between B and D one English base is extra: no guess');
  assert.strictEqual(bases.get('Helm D'), 'D Helm');
  assert.strictEqual(bases.get('Helm E'), 'E Helm');
});

test('locale: real advanced copy, rare amulet with an implicit and a desecrated mod', () => {
  const r = de(fixture('amulette-hypnotisches-herz-erweitert.txt'));
  assert.ok(r.ok); assert.deepStrictEqual(r.missing, []);
  const it = r.item;
  assert.strictEqual(it.itemClass, 'Amulets'); assert.strictEqual(it.slot, 'Amulet');
  assert.strictEqual(it.rarity, 'Rare'); assert.strictEqual(it.name, 'Hypnotisches Herz'); assert.strictEqual(it.baseType, 'Lapis Amulet');
  assert.strictEqual(it.itemLevel, 25); assert.strictEqual(it.requiredLevel, 17);
  assert.deepStrictEqual(it.stats, {
    '# to Intelligence': 15, '# to maximum Life': 33, '# to Spirit': 33, '# to Level of all Melee Skills': 1,
    '# to Dexterity': 16, '#% increased Mana Regeneration Rate': 16,
  });
  assert.deepStrictEqual(it.lines.map((l) => l.tag), ['implicit', 'explicit', 'desecrated', 'explicit', 'explicit', 'explicit']);
  assert.strictEqual(it.lines[1].tier, 7);
  assert.strictEqual(it.lines[1].roll, 33); // +33(30-39)
  assert.deepStrictEqual(it.affixes, { known: true, prefixes: 2, suffixes: 3, openPrefix: 1, openSuffix: 0 });
  // Path of Building gets English text, with the advanced copy's ranges kept
  assert.match(it.raw, /^\+33\(30-39\) to maximum Life$/m);
});

test('locale: real advanced copy, gloves and body armour (base defences, adds damage, resistances)', () => {
  const g = de(fixture('handschuhe-wunder-krallen-erweitert.txt')).item;
  assert.strictEqual(g.slot, 'Gloves'); assert.strictEqual(g.baseType, 'Ringmail Gauntlets');
  assert.strictEqual(g.stats['[Base] Armour'], 14); assert.strictEqual(g.stats['[Base] Evasion Rating'], 11);
  assert.strictEqual(g.stats['Adds # to # Physical Damage to Attacks'], 2);
  assert.strictEqual(g.stats['#% increased Critical Hit Chance'], 12);
  assert.strictEqual(g.stats['Gain # Mana per enemy killed'], 3);
  const b = de(fixture('koerperruestungen-daemonen-ueberwurf-erweitert.txt')).item;
  assert.strictEqual(b.slot, 'Body Armour'); assert.strictEqual(b.baseType, 'Votive Raiment');
  assert.strictEqual(b.stats['[Base] Energy Shield'], 115);
  assert.strictEqual(b.stats['#% increased Energy Shield'], 29);
  assert.strictEqual(b.stats['#% to Fire Resistance'], 12);
  assert.strictEqual(b.stats['#% to Lightning Resistance'], 15);
  assert.strictEqual(b.stats['#% to Cold Resistance'], 9);
  assert.match(b.raw, /^Requires: Level 33, 54 Int$/m);
});

test('locale: real advanced copy, boots with a fractured and a veiled desecrated mod', () => {
  const r = de(fixture('stiefel-blut-antrieb-erweitert.txt'));
  assert.ok(r.ok);
  const it = r.item;
  assert.strictEqual(it.baseType, 'Braced Sabatons');
  assert.match(it.raw, /^Requires: Level 19, 14 Str, 14 Dex$/m);
  assert.strictEqual(it.stats['#% increased Movement Speed'], 15);
  assert.strictEqual(it.stats['# to Stun Threshold'], 32);
  assert.ok(it.fractured);
  assert.strictEqual(it.lines.find((l) => l.key === '# to Stun Threshold').tag, 'fractured');
});

test('locale: real advanced copy, weapon properties give its DPS; English tags like (rune) are kept', () => {
  const r = de(fixture('talismane-freudloser-gesang-erweitert.txt'));
  assert.ok(r.ok); assert.deepStrictEqual(r.missing, []);
  const it = r.item;
  assert.strictEqual(it.itemClass, 'Talismans'); assert.strictEqual(it.slot, 'Weapon'); assert.ok(it.twoHanded);
  assert.strictEqual(it.baseType, 'Frenzied Talisman');
  assert.strictEqual(it.stats['[Weapon] Physical DPS'], 109.9);
  assert.strictEqual(it.stats['[Weapon] Elemental DPS'], 16.9);
  assert.strictEqual(it.stats['[Weapon] Critical Hit Chance'], 8);
  assert.strictEqual(it.stats['[Weapon] Attacks per Second'], 1.3);
  assert.strictEqual(it.stats['#% increased Physical Damage'], 43); // 28 (rune) + 15
  assert.strictEqual(it.lines.find((l) => l.tag === 'rune').key, '#% increased Physical Damage');
  assert.strictEqual(it.stats['Adds # to # Lightning Damage'], 13);
  assert.match(it.raw, /^Sockets: S S$/m);
});

test('locale: real advanced copy, a unique ring: its English name, an unscalable keyword mod, flavour text left alone', () => {
  const r = de(fixture('ringe-polarkreis-erweitert.txt'));
  assert.ok(r.ok);
  const it = r.item;
  assert.strictEqual(it.rarity, 'Unique'); assert.strictEqual(it.name, 'Polcirkeln'); assert.strictEqual(it.baseType, 'Sapphire Ring');
  assert.strictEqual(it.stats['#% to Cold Resistance'], 29);
  assert.strictEqual(it.stats['#% increased Cold Damage'], 26);
  assert.ok(it.lines.some((l) => l.kw === 'Enemies Chilled by your Hits can be Shattered as though Frozen'));
  assert.ok(!it.lines.some((l) => /Norden/.test(l.text)), 'flavour text is no mod');
});

test('locale: real copies of currency get their English name', () => {
  assert.strictEqual(de(fixture('stapelbare-waehrung-erhabene-sphaere-erweitert.txt')).item.name, 'Exalted Orb');
  const s = de(fixture('stapelbare-waehrung-identifikationsrolle-erweitert.txt')).item;
  assert.strictEqual(s.name, 'Scroll of Wisdom'); assert.strictEqual(s.itemClass, 'Stackable Currency'); assert.strictEqual(s.slot, null);
});

// The plain Ctrl+C format hasn't been seen from the German client yet: these follow the advanced copy
// without its headers.
test('locale: plain copy of a rare ring with resistances, and "reduced" wordings (unverified format)', () => {
  const r = de([
    'Gegenstandsklasse: Ringe', 'Seltenheit: Selten', 'Sturm Kreis', 'Rubinring', '--------',
    'Erfordert: Stufe 20', '--------', 'Gegenstandsstufe: 30', '--------',
    '+25% zu Feuerwiderstand (implicit)', '--------',
    '+12% zu allen Elementarwiderständen', '+7% zu Chaoswiderstand', '10% verringerte Bewegungsgeschwindigkeit',
  ].join('\n'));
  assert.ok(r.ok, JSON.stringify(r.missing));
  const it = r.item;
  assert.strictEqual(it.slot, 'Ring'); assert.strictEqual(it.baseType, 'Ruby Ring');
  assert.strictEqual(it.stats['#% to Fire Resistance'], 37);
  assert.strictEqual(it.stats['#% to Cold Resistance'], 12);
  assert.strictEqual(it.stats['#% to Chaos Resistance'], 7);
  assert.strictEqual(it.stats['#% increased Movement Speed'], -10);
  assert.strictEqual(it.lines[0].tag, 'implicit');
});

test('locale: a magic item is read by the base in its name; an unidentified item says so (unverified format)', () => {
  const m = de('Gegenstandsklasse: Ringe\nSeltenheit: Magisch\nRobuster Goldring der Robbe\n--------\nGegenstandsstufe: 12\n--------\n+20 zu maximalem Leben\n+9% zu Kältewiderstand');
  assert.ok(m.ok);
  assert.strictEqual(m.item.name, 'Gold Ring'); assert.strictEqual(m.item.rarity, 'Magic');
  assert.strictEqual(m.item.stats['# to maximum Life'], 20);
  const u = de('Gegenstandsklasse: Ringe\nSeltenheit: Selten\nGoldring\n--------\nGegenstandsstufe: 40\n--------\nNicht identifiziert');
  assert.ok(u.item.unidentified);
});

test('locale: a mod over two lines is matched as one', () => {
  const r = de('Gegenstandsklasse: Ringe\nSeltenheit: Selten\nX\nGoldring\n--------\n20% erhöhte Seltenheit gefundener Gegenstände\nEure anderen Modifikatoren der Seltenheit gefundener Gegenstände werden nicht angewendet');
  assert.ok(r.ok);
  assert.match(r.text, /^20% increased Rarity of Items found\nYour other Modifiers to Rarity of Items found do not apply$/m);
});

test('locale: what it can\'t read it says, instead of a quiet wrong verdict', () => {
  const many = L.toEnglish('Gegenstandsklasse: Ringe\nSeltenheit: Selten\nX\nGoldring\n--------\n+20 zu maximalem Leben\n+5 zu etwas Unbekanntem\n7% mehr Unfug', C);
  assert.strictEqual(many.ok, false);
  assert.strictEqual(many.missing.length, 2);
  const cls = L.toEnglish('Gegenstandsklasse: Wunderdinge\nSeltenheit: Selten\nX\nGoldring', C);
  assert.strictEqual(cls.ok, false); assert.strictEqual(cls.unknownClass, 'Wunderdinge');
  // one unknown line among several known ones: translated, the line kept as it was
  const one = L.toEnglish('Gegenstandsklasse: Ringe\nSeltenheit: Selten\nX\nGoldring\n--------\n+20 zu maximalem Leben\n+9% zu Kältewiderstand\n+5 zu etwas Unbekanntem', C);
  assert.strictEqual(one.ok, true); assert.deepStrictEqual(one.missing, ['+5 zu etwas Unbekanntem']);
});

test('locale: unknown "Key: value" lines become info lines, never mods', () => {
  const r = de('Gegenstandsklasse: Ringe\nSeltenheit: Selten\nX\nGoldring\n--------\nPrüfgröße: 12\n--------\n+20 zu maximalem Leben');
  assert.deepStrictEqual(Object.keys(r.item.stats), ['# to maximum Life']);
});

// ---------- the base, the unread lines and the download (December 2026 review, M1/M2/N9-N13) ----------

// a small dictionary: bases with the item list's group, as buildDictionary makes them
const small = L.compile({
  v: L.DICT_VERSION,
  stats: [['# zu maximalem Leben', '# to maximum Life'], ['#% zu Kältewiderstand', '#% to Cold Resistance'], ['#% zu Feuerwiderstand', '#% to Fire Resistance']],
  bases: [
    ['Römersandalen', 'Lattice Sandals', 'armour'], ['Ring', 'Ring', 'accessory'], ['Saphirring', 'Sapphire Ring', 'accessory'],
    ['Legierte Armbrust', 'Alloy Crossbow', 'weapon'], ['Armbrust', 'Simple Crossbow', 'weapon'], ['Wegstein (Level 12)', 'Waystone (Tier 12)', 'map'],
  ],
  uniques: [],
});
const head = (cls, rarity, ...names) => [`Gegenstandsklasse: ${cls}`, `Seltenheit: ${rarity}`, ...names, '--------'].join('\n');

test('locale: a rare or unique item\'s base must be known as it is, else it is turned down', () => {
  // "Runengeschmiedete Römersandalen" isn't in the list: no "Lattice Sandals" from the end of its name
  const r = L.toEnglish(head('Stiefel', 'Selten', 'Blut Antrieb', 'Runengeschmiedete Römersandalen') + '\n+20 zu maximalem Leben', small);
  assert.strictEqual(r.ok, false); assert.strictEqual(r.why, 'base');
  assert.strictEqual(r.unknownBase, 'Runengeschmiedete Römersandalen');
  assert.doesNotMatch(r.text, /Lattice Sandals/);
  const u = L.toEnglish(head('Stiefel', 'Einzigartig', 'Irgendwas', 'Runengeschmiedete Römersandalen') + '\n+20 zu maximalem Leben', small);
  assert.strictEqual(u.ok, false); assert.strictEqual(u.why, 'base');
  // the known base, as it is: read
  const k = L.toEnglish(head('Stiefel', 'Selten', 'Blut Antrieb', 'Römersandalen') + '\n+20 zu maximalem Leben', small);
  assert.strictEqual(k.ok, true); assert.strictEqual(parseItem(k.text).baseType, 'Lattice Sandals');
  // a normal item's name is its base: also only as it is
  assert.strictEqual(L.toEnglish(head('Stiefel', 'Normal', 'Runengeschmiedete Römersandalen'), small).why, 'base');
  assert.strictEqual(parseItem(L.toEnglish(head('Stiefel', 'Normal', 'Römersandalen'), small).text).name, 'Lattice Sandals');
});

test('locale: a magic item\'s base is a whole word of its name, from its own item class', () => {
  // "Ring" is in "des Ringers", but neither a whole word nor a crossbow
  const m = L.toEnglish(head('Armbrüste', 'Magisch', 'Legierte Armbrust des Ringers') + '\n+20 zu maximalem Leben', small);
  assert.strictEqual(m.ok, true); assert.strictEqual(parseItem(m.text).name, 'Alloy Crossbow');
  assert.strictEqual(parseItem(L.toEnglish(head('Armbrüste', 'Magisch', 'Scharfe Legierte Armbrust des Ringers'), small).text).name, 'Alloy Crossbow');
  // the longest base that fits wins ("Legierte Armbrust", not "Armbrust")
  assert.strictEqual(L.findBase('Legierte Armbrust des Ringers', small, { group: 'weapon' }), 'Alloy Crossbow');
  assert.strictEqual(L.findBase('Robuster Saphirring der Robbe', small, { group: 'accessory' }), 'Sapphire Ring');
  // never a base from another class, never a part of a word
  assert.strictEqual(L.findBase('Kühner Bogen des Ringers', small, { group: 'weapon' }), null);
  assert.strictEqual(L.findBase('Kühner Bogen des Ringers', small, { group: 'accessory' }), null, '"ring" in "Ringers" is no word');
  assert.strictEqual(L.findBase('Ring des Ringers', small, { group: 'weapon' }), null, 'a ring is no crossbow');
  // a magic piece of gear whose base isn't found is turned down
  const n = L.toEnglish(head('Bögen', 'Magisch', 'Kühner Bogen des Ringers') + '\n+20 zu maximalem Leben', small);
  assert.strictEqual(n.ok, false); assert.strictEqual(n.why, 'base'); assert.strictEqual(n.unknownBase, 'Kühner Bogen des Ringers');
  // an older cache without groups: whole words still count
  const old = L.compile({ stats: [], bases: [['Ring', 'Ring'], ['Legierte Armbrust', 'Alloy Crossbow']], uniques: [] });
  assert.strictEqual(L.findBase('Legierte Armbrust des Ringers', old, {}), 'Alloy Crossbow');
  assert.strictEqual(L.findBase('Kühner Bogen des Ringers', old, {}), null);
});

test('locale: an unknown base of something that isn\'t gear doesn\'t stop it being read', () => {
  const w = L.toEnglish(head('Wegsteine', 'Selten', 'Dunkle Tiefe', 'Wegstein (Level 13)') + '\n+20 zu maximalem Leben', small);
  assert.strictEqual(w.ok, true); assert.strictEqual(w.unknownBase, 'Wegstein (Level 13)');
});

test('locale: a few unread mod lines are kept for the popup; more than a third are turned down', () => {
  const one = L.toEnglish(head('Ringe', 'Selten', 'X', 'Saphirring') + '\n+20 zu maximalem Leben\n+9% zu Kältewiderstand\n+1 zu Stufe aller Zauber', small);
  assert.strictEqual(one.ok, true); assert.strictEqual(one.why, null);
  assert.deepStrictEqual(one.missing, ['+1 zu Stufe aller Zauber']);
  const two = L.toEnglish(head('Ringe', 'Selten', 'X', 'Saphirring') + '\n+20 zu maximalem Leben\n+9% zu Kältewiderstand\n+1 zu Stufe aller Zauber\n+5 zu Unfug', small);
  assert.strictEqual(two.ok, false); assert.strictEqual(two.why, 'mods');
});

test('locale: the tables don\'t answer with Object\'s own keys; "Stä" in the requirements is read', () => {
  const r = L.toEnglish(head('Ringe', 'Selten', 'X', 'Saphirring') + '\nconstructor: 5\nErfordert: Stufe 19, 14 Stä, 14 Ges\n--------\n+20 zu maximalem Leben', small);
  assert.doesNotMatch(r.text, /native code|function/);
  assert.match(r.text, /^Requires: Level 19, 14 Str, 14 Dex$/m);
  assert.strictEqual(L.toEnglish('Gegenstandsklasse: constructor\nSeltenheit: Selten\nX', small).why, 'class');
  assert.strictEqual(L.toEnglish(head('Ringe', 'toString', 'X', 'Saphirring'), small).ok, true);
});

test('locale: the dictionary keeps each base\'s group, and its form is checked', () => {
  const d = L.buildDictionary({
    deStats: { result: [{ id: 'explicit', entries: [{ id: 's1', text: '# zu maximalem Leben' }] }] },
    enStats: { result: [{ id: 'explicit', entries: [{ id: 's1', text: '# to maximum Life' }] }] },
    deItems: { result: [{ id: 'accessory', entries: [{ type: 'Goldring' }] }, { id: 'weapon', entries: [{ type: 'Legierte Armbrust' }] }] },
    enItems: { result: [{ id: 'accessory', entries: [{ type: 'Gold Ring' }] }, { id: 'weapon', entries: [{ type: 'Alloy Crossbow' }] }] },
  });
  assert.strictEqual(d.v, L.DICT_VERSION);
  assert.deepStrictEqual(d.bases, [['Goldring', 'Gold Ring', 'accessory'], ['Legierte Armbrust', 'Alloy Crossbow', 'weapon']]);
  assert.ok(L.isDictionary(d));
  assert.ok(!L.isDictionary({ v: 2, stats: {}, bases: [], uniques: [] }), 'stats not a list');
  assert.ok(!L.isDictionary({ v: 2, stats: [[1, 2]], bases: [], uniques: [] }));
  assert.ok(!L.isDictionary(null));
  // every class the table knows has a group or is meant to have none (currency, gems, soul cores)
  const none = Object.values(L.CLASSES).filter((c) => !L.CLASS_GROUP[c]);
  assert.deepStrictEqual(none.sort(), ['Skill Gems', 'Soul Cores', 'Stackable Currency', 'Support Gems']);
});

// features/locale.js with a stand-in for Electron: the download, the cache and the unread lines
const Module = require('module');
const os = require('os');
const tmpDirs = [];
test.after(() => { for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true }); });
function localeFeature(fetch, now) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poeuc-locale-'));
  tmpDirs.push(dir);
  const fake = { app: { getPath: () => dir, getVersion: () => '1.2.3' }, net: { fetch } };
  const load = Module._load;
  Module._load = function (req, ...rest) { return req === 'electron' ? fake : load.call(this, req, ...rest); };
  const file = require.resolve('../src/features/locale');
  delete require.cache[file];
  try { return { dir, f: require(file)({ log: () => {} }, { now }) }; } finally { Module._load = load; delete require.cache[file]; }
}
const API_DATA = {
  'de.pathofexile.com/api/trade2/data/stats': { result: [{ id: 'explicit', entries: [{ id: 's1', text: '# zu maximalem Leben' }, { id: 's2', text: '#% zu Kältewiderstand' }, { id: 's3', text: '#% zu Feuerwiderstand' }] }] },
  'www.pathofexile.com/api/trade2/data/stats': { result: [{ id: 'explicit', entries: [{ id: 's1', text: '# to maximum Life' }, { id: 's2', text: '#% to Cold Resistance' }, { id: 's3', text: '#% to Fire Resistance' }] }] },
  'de.pathofexile.com/api/trade2/data/items': { result: [{ id: 'accessory', entries: [{ type: 'Saphirring' }] }] },
  'www.pathofexile.com/api/trade2/data/items': { result: [{ id: 'accessory', entries: [{ type: 'Sapphire Ring' }] }] },
};
const answer = (body, status) => ({ ok: !status, status: status || 200, statusText: status ? 'Service Unavailable' : 'OK', headers: { get: () => null }, text: async () => JSON.stringify(body) });

test('locale download: its own User-Agent without a contact, one request after the other, unread lines handed on', async () => {
  const seen = [];
  const { f } = localeFeature(async (url, o) => { seen.push({ url, ua: o.headers['User-Agent'] }); return answer(API_DATA[url.replace(/^https:\/\//, '')]); });
  const r = await f.toEnglish(head('Ringe', 'Selten', 'X', 'Saphirring') + '\n+20 zu maximalem Leben\n+9% zu Kältewiderstand\n+1 zu Stufe aller Zauber');
  assert.strictEqual(r.ok, true, r.reason);
  assert.deepStrictEqual(r.unread, ['+1 zu Stufe aller Zauber']);
  assert.strictEqual(seen.length, 4);
  for (const s of seen) { assert.strictEqual(s.ua, 'poe-upgrade-checker-fork/1.2.3'); assert.doesNotMatch(s.ua, /@|contact/i); }
  const base = await f.toEnglish(head('Ringe', 'Selten', 'X', 'Rubinring') + '\n+20 zu maximalem Leben');
  assert.strictEqual(base.ok, false); assert.match(base.reason, /base "Rubinring" isn't known/);
});

test('locale download: after a failure the site is left alone for five minutes', async () => {
  let t = 1e12; let calls = 0;
  const { f } = localeFeature(async () => { calls++; return answer({}, 503); }, () => t);
  const item = head('Ringe', 'Selten', 'X', 'Saphirring') + '\n+20 zu maximalem Leben';
  const a = await f.toEnglish(item);
  assert.strictEqual(a.ok, false); assert.match(a.reason, /couldn't be loaded/);
  assert.strictEqual(calls, 1, 'the first failure stops the other three requests');
  t += 60 * 1000;
  assert.strictEqual((await f.toEnglish(item)).ok, false);
  assert.strictEqual(calls, 1, 'no new requests within five minutes');
  t += 5 * 60 * 1000;
  await f.toEnglish(item);
  assert.strictEqual(calls, 2, 'tried again after five minutes');
});

test('locale download: a cache of the wrong form is fetched again; an older one is kept while the site is down', async () => {
  let up = true; let calls = 0;
  const { dir, f } = localeFeature(async (url) => { calls++; return up ? answer(API_DATA[url.replace(/^https:\/\//, '')]) : answer({}, 503); });
  const cache = path.join(dir, 'locale-de.json');
  fs.writeFileSync(cache, JSON.stringify({ v: L.DICT_VERSION, fetchedAt: Date.now(), stats: 'no', bases: [], uniques: [] }));
  assert.strictEqual((await f.toEnglish(head('Ringe', 'Selten', 'X', 'Saphirring') + '\n+20 zu maximalem Leben')).ok, true);
  assert.strictEqual(calls, 4);
  // an older version's cache (no groups), the site down: used as it is
  up = false; calls = 0;
  fs.writeFileSync(cache, JSON.stringify({ v: 1, fetchedAt: Date.now(), stats: [['# zu maximalem Leben', '# to maximum Life']], bases: [['Saphirring', 'Sapphire Ring']], uniques: [] }));
  // (a new instance has its own folder: the cache is copied there)
  const g = localeFeature(async () => { calls++; return answer({}, 503); });
  fs.copyFileSync(cache, path.join(g.dir, 'locale-de.json'));
  const r = await g.f.toEnglish(head('Ringe', 'Selten', 'X', 'Saphirring') + '\n+20 zu maximalem Leben');
  assert.strictEqual(r.ok, true, r.reason);
  assert.strictEqual(calls, 1);
});

test('locale: an item with unread lines is "upgrade, but…" at most, and the popup says why', () => {
  const ev = require('../src/features/evaluate')({});
  const item = { unreadLines: ['+1 zu Stufe aller Zauber'] };
  assert.strictEqual(ev.unsureIfUnread({ verdict: 'upgrade' }, item).verdict, 'risky');
  assert.strictEqual(ev.unsureIfUnread({ verdict: 'small' }, item).verdict, 'risky');
  assert.strictEqual(ev.unsureIfUnread({ verdict: 'downgrade' }, item).verdict, 'downgrade');
  assert.strictEqual(ev.unsureIfUnread({ verdict: 'upgrade' }, {}).verdict, 'upgrade');
  assert.strictEqual(ev.unsureIfUnread({ verdict: 'upgrade', isEquipped: true }, item).verdict, 'upgrade');
  // the line in the popup (render-blocks.js, run without a browser)
  const vm = require('vm');
  const window = { ICON: { warn: '!' }, RENDER: { esc: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;') } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'render-blocks.js'), 'utf8'), { window });
  assert.strictEqual(window.unreadHtml({}), '');
  assert.match(window.unreadHtml(item), /1 line of this item couldn't be read from the German client – the verdict leaves it out\./);
  assert.match(window.unreadHtml({ unreadLines: ['a', 'b'] }), /2 lines of this item .* leaves them out\./);
  assert.match(window.unreadHtml(item), /title="Not read: \+1 zu Stufe aller Zauber"/);
});
