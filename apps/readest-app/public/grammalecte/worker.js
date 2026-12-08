/* Grammalecte (GPL-3.0, https://grammalecte.net), French grammar checker, run in
 * a classic worker. The SDK under vendor/ is ONLYOFFICE's browser build of it
 * (github.com/ONLYOFFICE/plugin-grammalecte), unmodified: it expects a page
 * with `window` and `document`, and an extension's `browser.runtime`, so they
 * are stood in for here and point its data files at this folder.
 *
 * Messages: { id, type: 'morph', words } → { id, result: { [word]: string[] } }
 *           { id, type: 'check', text }  → { id, result: [{ start, end, message, suggestions, kind }] }
 */
'use strict';

self.window = self;
const base = new URL('./', self.location.href);
self.document = {
  location: { protocol: base.protocol, host: base.host, pathname: `${base.pathname}index.html` },
};
self.browser = {
  runtime: {
    getURL: (path) =>
      new URL(path.startsWith('grammalecte/') ? `vendor/grammalecte-sdk/${path}` : path, base).href,
  },
};

const SDK = 'vendor/grammalecte-sdk/grammalecte/';
importScripts(
  ...[
    'graphspell/helpers.js',
    'graphspell/lexgraph_fr.js',
    'graphspell/char_player.js',
    'fr/conj.js',
    'fr/mfsp.js',
    'fr/phonet.js',
    'fr/gc_options.js',
    'fr/gc_engine.js',
    'fr/gc_functions.js',
    'fr/gc_rules.js',
    'fr/gc_rules_graph.js',
    'fr/cregex.js',
    'text.js',
    'graphspell/spellchecker.js',
    'graphspell/tokenizer.js',
    'graphspell/str_transform.js',
    'graphspell/ibdawg.js',
  ].map((file) => SDK + file),
);

const engine = self.grammalecte.gc_engine;
engine.load('JavaScript');
const speller = engine.getSpellChecker();

const suggestions = (word) => {
  const out = [];
  for (const list of speller.suggest(word, 6)) out.push(...list);
  return Array.from(new Set(out)).slice(0, 6);
};

const check = (text) => {
  const found = [];
  for (const error of engine.parse(text, 'FR', false, null, false)) {
    found.push({
      start: error.nStart,
      end: error.nEnd,
      message: error.sMessage,
      suggestions: error.aSuggestions || [],
      kind: 'grammar',
    });
  }
  const taken = (start, end) => found.some((e) => start < e.end && end > e.start);
  for (const token of speller.parseParagraph(text)) {
    if (taken(token.nStart, token.nEnd)) continue;
    found.push({
      start: token.nStart,
      end: token.nEnd,
      message: 'spelling',
      suggestions: suggestions(token.sValue),
      kind: 'spelling',
    });
  }
  return found.sort((a, b) => a.start - b.start);
};

self.onmessage = ({ data }) => {
  try {
    let result;
    if (data.type === 'morph') {
      result = {};
      for (const word of data.words) result[word] = speller.getMorph(word) || [];
    } else if (data.type === 'check') {
      result = data.text.split('\n').reduce(
        (acc, line) => {
          for (const e of check(line))
            acc.errors.push({ ...e, start: e.start + acc.at, end: e.end + acc.at });
          acc.at += line.length + 1;
          return acc;
        },
        { errors: [], at: 0 },
      ).errors;
    }
    self.postMessage({ id: data.id, result });
  } catch (error) {
    self.postMessage({ id: data.id, error: String(error) });
  }
};
