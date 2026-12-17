'use strict';

// The German game client: its copied item text is turned into English before anything reads it
// (src/core/locale.js). The German -> English tables come from the trade site's data in both
// languages, downloaded the first time a German item is copied and then once a day, and kept in
// locale-de.json next to the English trade cache.
const path = require('path');
const fs = require('fs');
const { app, net } = require('electron');
const localeLib = require('../core/locale');

module.exports = function (C, opts) {
  opts = opts || {};
  const DAY = 24 * 3600 * 1000;
  // after a failed download (and no cache to fall back on) German items are turned down for this long
  // without asking the site again: every copy would otherwise send four requests to a site that's down
  const RETRY = 5 * 60 * 1000;
  const MAX_BYTES = 32 * 1024 * 1024; // the four answers are about 1-2 MB each
  // PoE2 only: PoE1's German client isn't read yet
  const API = 'api/trade2/data';
  const HOSTS = { de: 'https://de.pathofexile.com', en: 'https://www.pathofexile.com' };
  // this fork's own name for these requests, with no contact address (the rest of the app still sends
  // the upstream User-Agent from features/search.js)
  const UA = () => `poe-upgrade-checker-fork/${app.getVersion()}`;
  const now = opts.now || Date.now;
  let compiled = null; let dictAt = 0; let loading = null; let failed = null; // { at, message }

  const cacheFile = () => path.join(app.getPath('userData'), 'locale-de.json');

  async function getJson(url) {
    const res = await net.fetch(url, { headers: { 'User-Agent': UA(), Accept: 'application/json' } });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} from ${url}`);
    const size = Number(res.headers && res.headers.get && res.headers.get('content-length'));
    if (size > MAX_BYTES) throw new Error(`the answer from ${url} is too big (${size} bytes)`);
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new Error(`the answer from ${url} is too big`);
    return JSON.parse(text);
  }

  async function download() {
    // one after the other: when the site is down, the first failure stops the rest
    const deStats = await getJson(`${HOSTS.de}/${API}/stats`);
    const enStats = await getJson(`${HOSTS.en}/${API}/stats`);
    const deItems = await getJson(`${HOSTS.de}/${API}/items`);
    const enItems = await getJson(`${HOSTS.en}/${API}/items`);
    const dict = localeLib.buildDictionary({ deStats, enStats, deItems, enItems });
    if (!dict.stats.length) throw new Error('the trade site sent no German mods');
    dict.fetchedAt = now();
    try { fs.writeFileSync(cacheFile(), JSON.stringify(dict)); } catch (_) { /* ignore */ }
    C.log(`german: ${dict.coverage.stats} mods, ${dict.coverage.bases} bases, ${dict.coverage.uniques} uniques from the trade site`);
    return dict;
  }

  // the tables, from memory, the cache, or the trade site (a day-old cache, or one from an older
  // version of the app, is refreshed, but kept when the site can't be reached)
  function load() {
    if (compiled && now() - dictAt <= DAY) return Promise.resolve(compiled);
    if (loading) return loading;
    if (failed && now() - failed.at < RETRY) return Promise.reject(new Error(failed.message));
    loading = (async () => {
      let dict = null;
      try { dict = JSON.parse(fs.readFileSync(cacheFile(), 'utf8')); } catch (_) { dict = null; }
      // a cache of the wrong form (not just broken JSON) is thrown away too
      if (!localeLib.isDictionary(dict)) dict = null;
      if (!dict || dict.v !== localeLib.DICT_VERSION || now() - (dict.fetchedAt || 0) > DAY) {
        try { dict = await download(); failed = null; } catch (err) {
          C.log('german: could not load the trade site data: ' + (err.message || err));
          if (!dict) { failed = { at: now(), message: err.message || String(err) }; throw err; }
        }
      }
      compiled = localeLib.compile(dict); dictAt = now(); // offline: the site is tried again in a day
      return compiled;
    })().finally(() => { loading = null; });
    return loading;
  }

  // Item text -> { text (English), german, ok, reason, unread }. English text comes back as it is.
  // unread: the mod lines that couldn't be translated, on an item that can still be judged (at most a
  // third of its mods): the popup says they were left out.
  async function toEnglish(text) {
    if (!localeLib.isGerman(text)) return { text, german: false, ok: true };
    let dict;
    try { dict = await load(); } catch (err) {
      return { text, german: true, ok: false, reason: 'That\'s an item from the German game client. Reading it needs the German item names from the trade site, which couldn\'t be loaded (' + (err.message || err) + '). Check your connection and try again in a few minutes.' };
    }
    const r = localeLib.toEnglish(text, dict);
    // never the lines themselves in the log: only how many
    C.log(`german: item translated, ${r.mods - r.missing.length}/${r.mods} mods${r.unknownClass ? ', unknown item class' : ''}${r.unknownBase ? ', unknown base' : ''}${r.unknownUnique ? ', unknown unique' : ''}`);
    if (r.ok) return { text: r.text, german: true, ok: true, unread: r.missing };
    const reason = r.why === 'class'
      ? `That's an item from the German game client, and its item class "${r.unknownClass}" isn't known yet, so the app can't tell what kind of item it is. Copy it with the game's language set to English for now, and please report the class.`
      : r.why === 'base'
        ? `That's an item from the German game client, and its base "${r.unknownBase}" isn't known yet. The base sets the item's armour, evasion, energy shield or damage, so a verdict without it would be wrong. Copy it with the game's language set to English for now, and please report the base.`
        : `That's an item from the German game client, and ${r.missing.length} of its ${r.mods} mods couldn't be translated, so a verdict would be wrong. Copy it with the game's language set to English for now.`;
    return { text: r.text, german: true, ok: false, reason, unknownClass: r.unknownClass };
  }

  return { toEnglish, isGerman: localeLib.isGerman, load };
};
