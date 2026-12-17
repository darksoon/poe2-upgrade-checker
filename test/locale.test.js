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
