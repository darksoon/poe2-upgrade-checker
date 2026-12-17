'use strict';

// German game client: turns the text a German PoE2 client copies (Ctrl+C / Ctrl+Alt+C) into the
// English text the rest of the app reads, before parseItem. Everything after this step (the parser,
// trade stat matching, Path of Building, which only reads English) stays as it is.
//
// Where the words come from:
// - Mods: the trade site's stat lists in both languages (de.pathofexile.com and www.pathofexile.com,
//   /api/trade2/data/stats). Checked on 17 Dec 2026 (PoE2 1.0): every one of the 9452 German entries
//   has an English entry with the same id, in the same groups (explicit, implicit, rune, ...). Texts
//   use '#' for the numbers in both, no sign ("# zu maximalem Leben" / "# to maximum Life"), no space
//   before '%', a dot for decimals ("0.5 Metern"); multi-line mods have '\n' in both. Only 2 entries
//   have a different count of '#' (a pseudo stat and a map mod): those are skipped.
// - Bases and uniques: /api/trade2/data/items in both languages. It has no ids. Uniques line up one
//   to one (same count in every group, sorted by their English name: 846 of 846), and each gives a
//   German and English base name. The base lists don't line up (the English one has a few bases more:
//   3 in armour, 5 in weapons, 4 in gems), so bases are matched between anchors (bases a unique is
//   made from) only where the stretch between two anchors has the same length in both languages.
//   That maps about 2450 of the 2470 bases outside gems; gems are left out (no anchors). Groups with
//   the same count in both languages (currency, flasks, maps...) are mapped by position.
// - The words around the mods (item class, rarity, property names, mod headers): a small fixed table
//   below, checked against real German copies (test/fixtures/de, PoE2 1.0, advanced copy). Entries
//   marked "unverified" are guesses not yet seen in a real copy.

const NUM = '[+-]?\\d+(?:[.,]\\d+)?';
// a number in the item text, with the advanced copy's range after it: "+12(11-15)", "1(1-2)"
const TOKEN = `${NUM}(?:\\(${NUM}[-–]${NUM}\\))?`;
const TOKEN_RE = new RegExp(TOKEN, 'g');
const LITERAL_NUM = /\d+(?:\.\d+)?/g;

// The game always copies "Gegenstandsklasse:" first, as English copies start with "Item Class:".
function isGerman(text) { return /^\s*Gegenstandsklasse:/.test(String(text || '')); }

// the tables below are plain objects: a line like "constructor" must not find Object's own keys
const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

// ---------- fixed words ----------

// Item classes (the "Gegenstandsklasse:" line), German plural -> English.
const CLASSES = {
  // seen in real copies
  'handschuhe': 'Gloves', 'talismane': 'Talismans', 'körperrüstungen': 'Body Armours', 'stapelbare währung': 'Stackable Currency',
  'stiefel': 'Boots', 'ringe': 'Rings', 'amulette': 'Amulets',
  // unverified: guessed from the trade site's German category names
  'helme': 'Helmets', 'gürtel': 'Belts', 'schilde': 'Shields', 'faustschilde': 'Bucklers', 'foki': 'Foci', 'köcher': 'Quivers',
  'juwelen': 'Jewels', 'phiolen': 'Charms', 'lebensfläschchen': 'Life Flasks', 'manafläschchen': 'Mana Flasks',
  'einhandstreitkolben': 'One Hand Maces', 'zweihandstreitkolben': 'Two Hand Maces', 'einhandschwerter': 'One Hand Swords',
  'zweihandschwerter': 'Two Hand Swords', 'einhandäxte': 'One Hand Axes', 'zweihandäxte': 'Two Hand Axes',
  'kampfstäbe': 'Quarterstaves', 'stäbe': 'Staves', 'zauberstäbe': 'Wands', 'zepter': 'Sceptres', 'bögen': 'Bows',
  'armbrüste': 'Crossbows', 'speere': 'Spears', 'flegel': 'Flails', 'dolche': 'Daggers', 'klauen': 'Claws', 'fallen': 'Traps',
  'wegsteine': 'Waystones', 'fertigkeitsgemmen': 'Skill Gems', 'unterstützungsgemmen': 'Support Gems', 'relikte': 'Relics',
  'tafeln': 'Tablets', 'vorläufertafeln': 'Precursor Tablets', 'seelenkerne': 'Soul Cores',
};
// Which group of the trade site's item list (/data/items) holds an item class's bases. A magic item's
// base is only looked for among these. Checked against the 1.0 lists (17 Dec 2026).
const CLASS_GROUP = {
  'Gloves': 'armour', 'Boots': 'armour', 'Body Armours': 'armour', 'Helmets': 'armour', 'Shields': 'armour',
  'Bucklers': 'armour', 'Foci': 'armour', 'Quivers': 'armour',
  'Rings': 'accessory', 'Amulets': 'accessory', 'Belts': 'accessory',
  'One Hand Maces': 'weapon', 'Two Hand Maces': 'weapon', 'One Hand Swords': 'weapon', 'Two Hand Swords': 'weapon',
  'One Hand Axes': 'weapon', 'Two Hand Axes': 'weapon', 'Quarterstaves': 'weapon', 'Staves': 'weapon', 'Wands': 'weapon',
  'Sceptres': 'weapon', 'Bows': 'weapon', 'Crossbows': 'weapon', 'Spears': 'weapon', 'Flails': 'weapon', 'Daggers': 'weapon',
  'Claws': 'weapon', 'Traps': 'weapon', 'Talismans': 'weapon',
  'Life Flasks': 'flask', 'Mana Flasks': 'flask', 'Charms': 'flask', 'Jewels': 'jewel',
  'Waystones': 'map', 'Tablets': 'map', 'Precursor Tablets': 'map', 'Relics': 'sanctum',
};
// groups where the base sets what the item does (armour, evasion, energy shield, weapon damage,
// implicits): an item whose base isn't known can't be judged
const BASE_MATTERS = new Set(['armour', 'weapon', 'accessory', 'flask', 'jewel']);
const RARITIES = {
  'normal': 'Normal', 'magisch': 'Magic', 'selten': 'Rare', 'einzigartig': 'Unique', 'währung': 'Currency', // seen (Normal/Magisch: trade site)
  'gemme': 'Gem', 'weissagungskarte': 'Divination Card', 'quest': 'Quest', // unverified
};

// "Key: value" lines -> English key. Values are kept as they are (the "(augmented)" tags stay English
// in the German client).
const PROPERTIES = {
  // seen in real copies
  'gegenstandsstufe': 'Item Level', 'qualität': 'Quality', 'rüstung': 'Armour', 'ausweichwert': 'Evasion Rating',
  'energieschild': 'Energy Shield', 'physischer schaden': 'Physical Damage', 'blitzschaden': 'Lightning Damage',
  'kritische trefferchance': 'Critical Hit Chance', 'angriffe pro sekunde': 'Attacks per Second', 'fassungen': 'Sockets',
  'stapelgröße': 'Stack Size',
  // unverified (from the trade site's filter names, or guessed)
  'wille': 'Spirit', 'runenschutz': 'Runic Ward', 'chance auf blocken': 'Block chance', 'blockchance': 'Block chance',
  'feuerschaden': 'Fire Damage', 'kälteschaden': 'Cold Damage', 'chaosschaden': 'Chaos Damage', 'elementarschaden': 'Elemental Damage',
  'nachladezeit': 'Reload Time', 'stufe': 'Level', 'stä': 'Str', 'str': 'Str', 'ges': 'Dex', 'int': 'Int',
  'wegstein-stufe': 'Waystone Tier', 'wegstein-level': 'Waystone Tier', 'notiz': 'Note', 'begrenzt auf': 'Limited to',
};
// lines that are a word or two
const WHOLE_LINES = {
  // seen in real copies
  'brüchiger gegenstand': 'Fractured Item',
  // unverified
  'verderbt': 'Corrupted', 'doppelt verderbt': 'Twice Corrupted', 'nicht identifiziert': 'Unidentified', 'gespiegelt': 'Mirrored',
  'geheiligt': 'Sanctified', 'nicht modifizierbar': 'Unmodifiable', 'anforderungen:': 'Requirements:',
  // seen; the English wording is unverified
  'entweihtes präfix': 'Desecrated Prefix', 'entweihtes suffix': 'Desecrated Suffix',
};
// unverified
const CANNOT_USE_DE = /^Sie können diesen Gegenstand nicht verwenden/i;

// German mod tags, should a client print them (the 1.0 client keeps "(rune)", "(augmented)" in
// English). unverified
const TAGS_DE = {
  implizit: 'implicit', rune: 'rune', verzaubert: 'enchant', verzauberung: 'enchant', angefertigt: 'crafted',
  brüchig: 'fractured', entweiht: 'desecrated', augmentiert: 'augmented', erweitert: 'augmented',
};
const TAIL_TAG = /\s*\(([A-Za-zÄÖÜäöüß]+)\)\s*$/;
// the advanced copy's note after a unique's fixed value (seen)
const UNSCALABLE = /\s+[—–-]+\s*Nicht skalierbarer Wert\s*$/i;

// "{ Präfix-Modifikator "Funkelnde" (Level: 9) — Schaden, Physisch, Angriff }" ->
// "{ Prefix Modifier "Funkelnde" (Tier: 9) — Schaden, Physisch, Angriff }"
// The parser reads: Prefix/Suffix/Implicit Modifier, Fractured, Desecrated, Enchant, Rune Modifier,
// the "name" and "(Tier: N)". The German client says "(Level: N)" where the English one says
// "(Tier: N)" (unverified that it is the same number). The tags after the dash stay German: only shown.
function translateHeader(line) {
  let s = line
    .replace(/[„“”»«]/g, '"')
    .replace(/Präfix-Modifikator/g, 'Prefix Modifier')
    .replace(/Suffix-Modifikator/g, 'Suffix Modifier')
    .replace(/Impliziter Modifikator/g, 'Implicit Modifier')
    .replace(/Einzigartiger Modifikator/g, 'Unique Modifier')
    .replace(/Verzauberungs-Modifikator|Verzauberung/g, 'Enchant Modifier') // unverified
    .replace(/Runen-Modifikator/g, 'Rune Modifier') // unverified
    .replace(/\bAngefertigt\b/g, 'Crafted')
    .replace(/\bBrüchig\b/g, 'Fractured')
    .replace(/\bEntweiht\b/g, 'Desecrated')
    .replace(/\((?:Level|Stufe):\s*(\d+)\)/g, '(Tier: $1)')
    .replace(/\(Rang:\s*(\d+)\)/g, '(Rank: $1)'); // unverified
  return s;
}

// ---------- the dictionary ----------

// strip the "(Local)" marker the trade site adds to some stats: the item text never shows it
const unLocal = (s) => s.replace(/\s*\((?:Lokal|Local)\)\s*$/, '');
// a template's or line's shape: numbers (with their sign and range) are '#', case and spaces don't count
function skeleton(s) {
  return String(s).replace(TOKEN_RE, '#').replace(/[+-]?#/g, '#').replace(/#/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();
}
function templateSkeleton(s) {
  return String(s).replace(LITERAL_NUM, '#').replace(/[+-]?#/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();
}

const GROUP_ORDER = ['explicit', 'implicit', 'rune', 'enchant', 'desecrated', 'fractured', 'crafted', 'skill', 'sanctum'];

// Build the German -> English tables from the trade site's data in both languages. Plain arrays, so
// the result can be cached as JSON. data: { deStats, enStats, deItems, enItems } (the API answers).
function buildDictionary({ deStats, enStats, deItems, enItems }) {
  const stats = []; const seen = new Set();
  const enById = new Map();
  for (const g of (enStats && enStats.result) || []) for (const e of g.entries || []) if (!enById.has(e.id)) enById.set(e.id, e);
  const groups = ((deStats && deStats.result) || []).filter((g) => g.id !== 'pseudo')
    .sort((a, b) => (GROUP_ORDER.indexOf(a.id) + 1 || 99) - (GROUP_ORDER.indexOf(b.id) + 1 || 99));
  const addStat = (de, en) => {
    de = unLocal(de); en = unLocal(en);
    if (!de || !en) return;
    if ((de.match(/#/g) || []).length !== (en.match(/#/g) || []).length) return;
    const k = de + '\u0000' + en;
    if (seen.has(k)) return;
    seen.add(k); stats.push([de, en]);
  };
  let statIds = 0; let statMatched = 0;
  for (const g of groups) {
    for (const e of g.entries || []) {
      statIds++;
      const en = enById.get(e.id);
      if (!en || typeof e.text !== 'string' || typeof en.text !== 'string') continue;
      statMatched++;
      // a stat with options ("Allocates #"): one entry per option, matched by the option's id
      if (e.option && Array.isArray(e.option.options) && en.option && Array.isArray(en.option.options) && (e.text.match(/#/g) || []).length === 1) {
        const enOpt = new Map(en.option.options.map((o) => [o.id, o.text]));
        for (const o of e.option.options) {
          const eo = enOpt.get(o.id);
          if (typeof o.text === 'string' && typeof eo === 'string') addStat(e.text.replace('#', o.text), en.text.replace('#', eo));
        }
        continue;
      }
      addStat(e.text, en.text);
    }
  }

  // items: uniques line up one to one; bases between anchors (see the top of this file)
  const uniques = []; const bases = new Map(); const groupOf = new Map(); const names = [];
  const setBase = (de, en, group) => { if (!bases.has(de)) { bases.set(de, en); groupOf.set(de, group); } };
  const enGroups = new Map(((enItems && enItems.result) || []).map((g) => [g.id, g.entries || []]));
  for (const g of (deItems && deItems.result) || []) {
    const deE = g.entries || []; const enE = enGroups.get(g.id) || [];
    const du = deE.filter((e) => e.name); const eu = enE.filter((e) => e.name);
    if (du.length === eu.length) {
      du.forEach((d, i) => {
        uniques.push([d.name, eu[i].name]);
        if (d.type && eu[i].type) setBase(d.type, eu[i].type, g.id);
      });
    }
  }
  for (const g of (deItems && deItems.result) || []) {
    if (g.id === 'gem') continue; // no anchors, and the lists differ: not mapped
    const a = (g.entries || []).filter((e) => !e.name).map((e) => e.type);
    const b = (enGroups.get(g.id) || []).filter((e) => !e.name).map((e) => e.type);
    if (a.length === b.length) { a.forEach((t, i) => setBase(t, b[i], g.id)); continue; }
    const bi = new Map(b.map((t, i) => [t, i]));
    const pts = [[-1, -1]]; let lastJ = -1;
    a.forEach((t, i) => { const en = bases.get(t); const j = en != null ? bi.get(en) : undefined; if (j != null && j > lastJ) { pts.push([i, j]); lastJ = j; } });
    pts.push([a.length, b.length]);
    for (let k = 0; k + 1 < pts.length; k++) {
      const [i0, j0] = pts[k]; const [i1, j1] = pts[k + 1];
      if (i1 - i0 !== j1 - j0) continue; // something is missing in this stretch: can't tell what
      for (let n = 1; i0 + n < i1; n++) setBase(a[i0 + n], b[j0 + n], g.id);
    }
  }
  // [German, English, the item list's group] (the group: a magic item's base is looked for in its
  // class's group only)
  for (const [de, en] of bases) names.push([de, en, groupOf.get(de)]);
  return { v: DICT_VERSION, stats, bases: names, uniques, coverage: { statIds, statMatched, stats: stats.length, bases: names.length, uniques: uniques.length } };
}
// bumped when the tables' form changes: an older cache is then fetched again (and only used while the
// trade site can't be reached)
const DICT_VERSION = 2;
// a dictionary (from the cache or the trade site) has the form compile() needs
function isDictionary(d) {
  return !!(d && typeof d === 'object' && Array.isArray(d.stats) && Array.isArray(d.bases) && Array.isArray(d.uniques)
    && d.stats.every((x) => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string')
    && d.bases.every((x) => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string')
    && d.uniques.every((x) => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string'));
}

// ---------- translating ----------

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The dictionary in a form fast to look up. Built once per dictionary.
function compile(dict) {
  const statsBy = new Map();
  for (const [de, en] of dict.stats || []) {
    const key = templateSkeleton(de);
    // '#' (with an optional sign in front) is a number token; literal numbers must be there as they are
    const parts = de.split(/[+-]?#/);
    const re = new RegExp('^' + parts.map((p) => escRe(p).replace(/\s+/g, '\\s+')).join(`(${TOKEN})`) + '$', 'i');
    const list = statsBy.get(key) || [];
    list.push({ re, en });
    statsBy.set(key, list);
  }
  const lower = (pairs) => new Map((pairs || []).map(([d, e]) => [String(d).toLowerCase(), e]));
  const bases = lower(dict.bases);
  // (an older cache has no groups: then a magic item's base is looked for in every group)
  const baseGroup = new Map((dict.bases || []).filter((x) => x[2]).map(([d, , g]) => [String(d).toLowerCase(), g]));
  // longest first, to find the base in a magic item's name ("Robuster Saphirring der Robbe")
  const baseList = [...bases.keys()].filter((k) => k.length >= 3).sort((x, y) => y.length - x.length);
  return { statsBy, bases, baseGroup, baseList, uniques: lower(dict.uniques) };
}

// German "reduced" / "less" wordings: the trade site lists most mods only as increased / more.
// The English parser turns "reduced" into a negative value.
const OPPOSITES = [
  [/\bverringert(e|er|es|en|em)?\b/i, (m, e) => 'erhöht' + (e || ''), [/\bincreased\b/i, 'reduced']],
  [/\bverkleinert(e|er|es|en|em)?\b/i, (m, e) => 'vergrößert' + (e || ''), [/\bincreased\b/i, 'reduced']],
  [/\bweniger\b/i, () => 'mehr', [/\bmore\b/i, 'less']],
];

function fill(en, tokens) {
  let i = 0;
  return en.replace(/(\+?)#/g, (m, plus) => {
    const t = (tokens[i++] || '').replace(/(\d),(\d)/g, '$1.$2');
    return (plus && /^[+-]/.test(t) ? '' : plus) + t;
  });
}

function lookupStat(text, C) {
  const list = C.statsBy.get(skeleton(text));
  if (!list) return null;
  for (const { re, en } of list) {
    const m = text.match(re);
    if (m) return fill(en, m.slice(1));
  }
  return null;
}

// one mod line (or several joined by '\n') -> English, or null
function translateMod(text, C) {
  let core = text; let tail = '';
  const unsc = core.match(UNSCALABLE);
  if (unsc) { core = core.slice(0, unsc.index); tail = ' — Unscalable Value'; }
  const tm = core.match(TAIL_TAG);
  if (tm) {
    const t = tm[1].toLowerCase();
    const known = /^(implicit|rune|enchant|crafted|fractured|desecrated|augmented|unmet|veiled|mutated|lightning|fire|cold|chaos|physical)$/.test(t) ? t : own(TAGS_DE, t);
    if (known) { core = core.slice(0, tm.index); tail = ` (${known})` + tail; }
  }
  core = core.trim();
  let en = lookupStat(core, C);
  if (en == null) {
    for (const [re, to, back] of OPPOSITES) {
      if (!re.test(core)) continue;
      const v = lookupStat(core.replace(re, to), C);
      if (v != null && back[0].test(v)) { en = v.replace(back[0], back[1]); break; }
    }
  }
  return en == null ? null : en + tail;
}

function translateProperty(line) {
  const m = line.match(/^([^:{(]+?):\s*(.*)$/);
  if (!m) return null;
  const key = m[1].trim().toLowerCase();
  if (key === 'erfordert' || key === 'benötigt') {
    // "Erfordert: Stufe 19, 14 Str, 14 Ges" -> "Requires: Level 19, 14 Str, 14 Dex"
    // (no \b after "ä": JavaScript's \b only knows ASCII letters)
    return 'Requires: ' + m[2].trim().replace(/\bStufe\b/g, 'Level').replace(/\bGes\b/g, 'Dex').replace(/\bStä(?![\p{L}\d])/gu, 'Str');
  }
  const p = own(PROPERTIES, key);
  if (p) return `${p}: ${m[2].trim()}`;
  return null;
}

// a "Key: value" line this table doesn't know: made plain ASCII so the parser reads it as an info
// line (it only takes [A-Za-z ] keys) and never as a mod with a number in it
function asInfoLine(line) {
  const m = line.match(/^([^:{(\d]+?):\s*(.*)$/);
  if (!m) return null;
  const key = m[1].replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss').replace(/[^A-Za-z ]/g, ' ');
  return `${key.replace(/\s+/g, ' ').trim()}: ${m[2]}`;
}

// The English base of a German base name. A rare or unique item has its base on a line of its own,
// and a normal item's name is its base: only the exact name counts there (a near one, "Runengeschmiedete
// Römersandalen" read as "Römersandalen", gives Path of Building the wrong armour or damage). A magic
// item's name has affix words around the base ("Legierte Armbrust des Ringers"): the longest base of
// the item's group (opts.group) that stands as whole words in it.
const LETTER = /[\p{L}\p{N}-]/u;
function atWords(s, k) {
  for (let i = s.indexOf(k); i >= 0; i = s.indexOf(k, i + 1)) {
    if ((i === 0 || !LETTER.test(s[i - 1])) && (i + k.length === s.length || !LETTER.test(s[i + k.length]))) return true;
  }
  return false;
}
function findBase(name, C, opts) {
  opts = opts || {};
  const low = String(name).trim().toLowerCase();
  const exact = C.bases.get(low);
  if (exact) return exact;
  if (opts.exact) return null;
  for (const k of C.baseList) {
    const g = C.baseGroup && C.baseGroup.get(k);
    if (opts.group && g && g !== opts.group) continue;
    if (atWords(low, k)) return C.bases.get(k);
  }
  return null;
}

// German item text -> English item text.
// Returns { text, missing: [lines not translated that hold a number], unknownClass, unknownBase,
// unknownUnique, mods, ok, why }.
// Lines it can't translate stay as they are. ok is false when the item can't be judged from it (why
// says which): the item class is unknown ('class'), the base of a piece of gear isn't known ('base'),
// or more than a third of the mod lines are missing ('mods'). A few missing lines leave ok true: the
// caller has to say they were left out.
function toEnglish(raw, compiled) {
  const C = compiled;
  const lines = String(raw).replace(/\r\n?/g, '\n').trim().split('\n');
  const out = []; const missing = [];
  let block = 0; let rarity = null; let nameLines = []; let unknownClass = null; let unknownBase = null; let unknownUnique = null; let mods = 0;
  let group = null; // the item list's group of the item class (CLASS_GROUP)
  const flushNames = () => {
    if (!nameLines.length) return;
    const r = (rarity || '').toLowerCase();
    if (r === 'unique') {
      const n = C.uniques.get(nameLines[0].toLowerCase());
      if (!n) unknownUnique = nameLines[0];
      out.push(n || nameLines[0]);
      if (nameLines[1]) { const b = findBase(nameLines[1], C, { exact: true }); if (!b) unknownBase = nameLines[1]; out.push(b || nameLines[1]); }
    } else if (r === 'rare') {
      out.push(nameLines[0]);
      if (nameLines[1]) { const b = findBase(nameLines[1], C, { exact: true }); if (!b) unknownBase = nameLines[1]; out.push(b || nameLines[1]); }
    } else if (r === 'magic' || r === 'normal') {
      // a normal item's name is its base; a magic one's holds it between the affix words, which are left out
      const b = findBase(nameLines[0], C, { exact: r === 'normal', group });
      if (!b) unknownBase = nameLines[0];
      out.push(b || nameLines[0]);
      for (const l of nameLines.slice(1)) out.push(C.bases.get(l.toLowerCase()) || l);
    } else {
      // currency, gems...: the name is the base
      const b = C.bases.get(nameLines[0].toLowerCase()) || (nameLines[1] && C.bases.get(nameLines[1].toLowerCase()));
      out.push(b || nameLines[0]);
      for (const l of nameLines.slice(1)) out.push(C.bases.get(l.toLowerCase()) || l);
    }
    nameLines = [];
  };
  let inReminder = false;
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();
    if (/^-{4,}\s*$/.test(line)) { if (block === 0) flushNames(); block++; out.push('--------'); continue; }
    if (!line) continue;
    if (block === 0) {
      let m;
      if ((m = line.match(/^Gegenstandsklasse:\s*(.+)$/))) {
        const c = own(CLASSES, m[1].trim().toLowerCase());
        if (!c) unknownClass = m[1].trim();
        group = (c && own(CLASS_GROUP, c)) || null;
        out.push(`Item Class: ${c || m[1].trim()}`); continue;
      }
      if ((m = line.match(/^Seltenheit:\s*(.+)$/))) {
        rarity = own(RARITIES, m[1].trim().toLowerCase()) || m[1].trim();
        out.push(`Rarity: ${rarity}`); continue;
      }
      if (CANNOT_USE_DE.test(line)) { out.push('You cannot use this item. Its stats will be ignored'); continue; }
      nameLines.push(line); continue;
    }
    // reminder text in brackets: kept as it is (the parser skips it)
    if (inReminder) { out.push(line); if (/\)\s*$/.test(line)) inReminder = false; continue; }
    if (line.startsWith('(')) { out.push(line); if (!/\)\s*$/.test(line)) inReminder = true; continue; }
    if (line.startsWith('{')) { out.push(translateHeader(line)); continue; }
    const whole = own(WHOLE_LINES, line.toLowerCase());
    if (whole) { out.push(whole); continue; }
    const prop = translateProperty(line);
    if (prop) { out.push(prop); continue; }
    // mods: a multi-line mod first (up to three lines), then the line alone
    let done = false;
    for (let n = 3; n >= 2 && !done; n--) {
      if (i + n > lines.length) continue;
      const parts = lines.slice(i, i + n).map((l) => l.trim());
      if (parts.some((p) => !p || /^-{4,}/.test(p) || p.startsWith('{'))) continue;
      const en = translateMod(parts.join('\n'), C);
      if (en != null) { out.push(...en.split('\n')); i += n - 1; mods++; done = true; }
    }
    if (done) continue;
    const en = translateMod(line, C);
    if (en != null) { out.push(en); mods++; continue; }
    const info = asInfoLine(line);
    if (info && /\d/.test(line)) { out.push(info); continue; }
    // not translated: kept. A line with a number in it was a mod that now goes unjudged; a line
    // without is mostly flavour or help text
    if (/\d/.test(line)) { missing.push(line); mods++; }
    out.push(line);
  }
  if (block === 0) flushNames();
  const why = unknownClass ? 'class'
    : unknownBase && BASE_MATTERS.has(group) ? 'base'
      : missing.length && missing.length / Math.max(1, mods) > 1 / 3 ? 'mods' : null;
  return { text: out.join('\n'), missing, unknownClass, unknownBase, unknownUnique, mods, ok: !why, why };
}

module.exports = { isGerman, buildDictionary, compile, toEnglish, translateHeader, skeleton, findBase, isDictionary, DICT_VERSION, CLASSES, CLASS_GROUP, RARITIES, PROPERTIES };
