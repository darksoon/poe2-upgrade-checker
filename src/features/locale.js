'use strict';

// The German game client: its copied item text is turned into English before anything reads it
// (src/core/locale.js). The German -> English tables come from the trade site's data in both
// languages, downloaded the first time a German item is copied and then once a day, and kept in
// locale-de.json next to the English trade cache.
const path = require('path');
const fs = require('fs');
const { app, net } = require('electron');
const localeLib = require('../core/locale');

module.exports = function (C) {
  const DAY = 24 * 3600 * 1000;
  // PoE2 only: PoE1's German client isn't read yet
  const API = 'api/trade2/data';
  const HOSTS = { de: 'https://de.pathofexile.com', en: 'https://www.pathofexile.com' };
  let compiled = null; let dictAt = 0; let loading = null;

  const cacheFile = () => path.join(app.getPath('userData'), 'locale-de.json');

  async function getJson(url) {
    const res = await net.fetch(url, { headers: { 'User-Agent': C.UA, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} from ${url}`);
    return res.json();
  }

  async function download() {
    const [deStats, enStats, deItems, enItems] = await Promise.all([
      getJson(`${HOSTS.de}/${API}/stats`), getJson(`${HOSTS.en}/${API}/stats`),
      getJson(`${HOSTS.de}/${API}/items`), getJson(`${HOSTS.en}/${API}/items`),
    ]);
    const dict = localeLib.buildDictionary({ deStats, enStats, deItems, enItems });
    if (!dict.stats.length) throw new Error('the trade site sent no German mods');
    dict.fetchedAt = Date.now();
    try { fs.writeFileSync(cacheFile(), JSON.stringify(dict)); } catch (_) { /* ignore */ }
    C.log(`german: ${dict.coverage.stats} mods, ${dict.coverage.bases} bases, ${dict.coverage.uniques} uniques from the trade site`);
    return dict;
  }

  // the tables, from memory, the cache, or the trade site (a day-old cache is refreshed, but kept
  // when the site can't be reached)
  function load() {
    if (compiled && Date.now() - dictAt <= DAY) return Promise.resolve(compiled);
    if (loading) return loading;
    loading = (async () => {
      let dict = null;
      try { dict = JSON.parse(fs.readFileSync(cacheFile(), 'utf8')); } catch (_) { dict = null; }
      if (!dict || dict.v !== 1 || Date.now() - (dict.fetchedAt || 0) > DAY) {
        try { dict = await download(); } catch (err) {
          C.log('german: could not load the trade site data: ' + (err.message || err));
          if (!dict || dict.v !== 1) throw err;
        }
      }
      compiled = localeLib.compile(dict); dictAt = Date.now(); // offline: the site is tried again in a day
      return compiled;
    })().finally(() => { loading = null; });
    return loading;
  }

  // Item text -> { text (English), german, ok, reason }. English text comes back as it is.
  async function toEnglish(text) {
    if (!localeLib.isGerman(text)) return { text, german: false, ok: true };
    let dict;
    try { dict = await load(); } catch (err) {
      return { text, german: true, ok: false, reason: 'That\'s an item from the German game client. Reading it needs the German item names from the trade site, which couldn\'t be loaded (' + (err.message || err) + '). Check your connection and try again.' };
    }
    const r = localeLib.toEnglish(text, dict);
    // never the lines themselves in the log: only how many
    C.log(`german: item translated, ${r.mods - r.missing.length}/${r.mods} mods${r.unknownClass ? ', unknown item class' : ''}${r.unknownBase ? ', unknown base' : ''}`);
    if (r.ok) return { text: r.text, german: true, ok: true, missing: r.missing.length };
    const reason = r.unknownClass
      ? `That's an item from the German game client, and its item class "${r.unknownClass}" isn't known yet, so the app can't tell what kind of item it is. Copy it with the game's language set to English for now, and please report the class.`
      : `That's an item from the German game client, and ${r.missing.length} of its ${r.mods} mods couldn't be translated, so a verdict would be wrong. Copy it with the game's language set to English for now.`;
    return { text: r.text, german: true, ok: false, reason, unknownClass: r.unknownClass };
  }

  return { toEnglish, isGerman: localeLib.isGerman, load };
};
