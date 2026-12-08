// The Workshop's experiments on a French passage: take a kind of word or
// sentence out (adverbs, epithets, dialogue tags, the imperfect…) to see what
// the text leans on. Word classes come from Grammalecte's lexicon when it is
// loaded (`Morph`, the morphologies it gives a word, e.g. ">être/:V0e…:Iq:3s/*");
// without it the experiments that can work from spelling alone fall back on it.

import { stubTranslation as _ } from '@/utils/misc';

export type Morph = (word: string) => string[];

export type ExperimentId =
  | 'adverbes'
  | 'adjectifs'
  | 'intensifs'
  | 'incises'
  | 'dialogue'
  | 'action'
  | 'decor'
  | 'lignes'
  | 'verbes';

export interface ExperimentResult {
  text: string;
  removed: string[];
  // The experiment needs the lexicon and it is not loaded.
  unavailable?: boolean;
}

export const EXPERIMENT_GROUPS: {
  title: string;
  items: { id: ExperimentId; label: string; needsLexicon?: boolean }[];
}[] = [
  {
    title: _('Words'),
    items: [
      { id: 'adverbes', label: _('Without -ment adverbs') },
      { id: 'adjectifs', label: _('Without adjectives'), needsLexicon: true },
      { id: 'intensifs', label: _('Without intensifiers (très, trop, si…)') },
    ],
  },
  {
    title: _('Dialogue'),
    items: [
      { id: 'incises', label: _('Without dialogue tags (dit-il, répondit Emma)') },
      { id: 'dialogue', label: _('Without dialogue (narration only)') },
    ],
  },
  {
    title: _('Scene'),
    items: [
      { id: 'action', label: _('Without the setting (no sentences in the imperfect)') },
      { id: 'decor', label: _('The setting alone (sentences in the imperfect)') },
    ],
  },
  {
    title: _('Form'),
    items: [
      { id: 'lignes', label: _('One sentence per line (see the rhythm)') },
      { id: 'verbes', label: _('The thread of verbs (the skeleton)'), needsLexicon: true },
    ],
  },
];

const WORD = /[\p{L}\p{N}][\p{L}\p{N}’'-]*/gu;
const LOWER_START = /^\s*[\p{Ll}]/u;
const ABBREVIATIONS = new Set([
  'm',
  'mm',
  'mme',
  'mmes',
  'mlle',
  'mlles',
  'dr',
  'st',
  'ste',
  'cf',
  'etc',
  'p',
  'av',
  'apr',
  'j.-c',
]);
const DETERMINERS = new Set([
  'le',
  'la',
  'les',
  "l'",
  'l’',
  'un',
  'une',
  'des',
  'du',
  'au',
  'aux',
  'ce',
  'cet',
  'cette',
  'ces',
  'mon',
  'ma',
  'mes',
  'ton',
  'ta',
  'tes',
  'son',
  'sa',
  'ses',
  'notre',
  'nos',
  'votre',
  'vos',
  'leur',
  'leurs',
]);
const SUBJECTS = new Set([
  'je',
  "j'",
  'j’',
  'tu',
  'il',
  'elle',
  'on',
  'nous',
  'vous',
  'ils',
  'elles',
  'ce',
  "c'",
  'c’',
  'ça',
  'cela',
]);

interface Token {
  text: string;
  start: number;
  end: number;
}

const tokens = (s: string): Token[] =>
  Array.from(s.matchAll(WORD), (m) => ({ text: m[0], start: m.index, end: m.index + m[0].length }));

const lower = (w: string) => w.toLowerCase();
const paragraphs = (text: string) => text.split('\n');
const has = (morphs: string[], tag: RegExp) => morphs.some((m) => tag.test(m));
const lemma = (morphs: string[]) => morphs.map((m) => m.slice(1, m.indexOf('/')));

export const splitSentences = (paragraph: string): string[] => {
  const out: string[] = [];
  const end = /[.!?…]+(?:\s*[»”])?[)"'’]*(?=\s|$)/gu;
  let from = 0;
  for (const m of paragraph.matchAll(end)) {
    const stop = m.index + m[0].length;
    const before = paragraph.slice(from, m.index).match(/([\p{L}.-]+)$/u)?.[1] ?? '';
    const isAbbreviation =
      m[0] === '.' && (ABBREVIATIONS.has(lower(before)) || /^\p{Lu}$/u.test(before));
    if (isAbbreviation || LOWER_START.test(paragraph.slice(stop))) continue;
    const sentence = paragraph.slice(from, stop).trim();
    if (sentence) out.push(sentence);
    from = stop;
  }
  const rest = paragraph.slice(from).trim();
  if (rest) out.push(rest);
  return out;
};

const capitalize = (s: string) =>
  s.replace(/^([\s«“"—–-]*)(\p{Ll})/u, (_m, lead: string, c: string) => lead + c.toUpperCase());

const tidy = (s: string) =>
  s
    .replace(/[ \t ]{2,}/g, ' ')
    .replace(/\s+([,.])/g, '$1')
    .replace(/,(?:\s*,)+/g, ',')
    .replace(/,\s*([.…])/g, '$1')
    .replace(/,\s*([;:!?])/g, ' $1')
    .replace(/([?!…])\s*\.(?!\.)/g, '$1')
    .replace(/^([—–-]\s+|«\s*)?,\s*/, '$1')
    .trim();

// Take out the tokens `pick` selects, sentence by sentence, and mend the text.
const removeWords = (
  text: string,
  pick: (toks: Token[], i: number) => boolean,
): { text: string; removed: string[] } => {
  const removed: string[] = [];
  const out = paragraphs(text).map((para) =>
    splitSentences(para)
      .map((sentence) => {
        const toks = tokens(sentence);
        let result = '';
        let at = 0;
        let firstGone = false;
        toks.forEach((t, i) => {
          if (!pick(toks, i)) return;
          removed.push(t.text);
          if (i === 0) firstGone = true;
          result += sentence.slice(at, t.start);
          at = t.end;
        });
        if (at === 0) return sentence;
        result = tidy(result + sentence.slice(at));
        return firstGone ? capitalize(result) : result;
      })
      .filter(Boolean)
      .join(' '),
  );
  return { text: out.join('\n'), removed };
};

const NOUNS_IN_MENT = new Set([
  'moment',
  'comment',
  'jument',
  'gouvernement',
  'mouvement',
  'sentiment',
  'monument',
  'appartement',
  'bâtiment',
  'élément',
  'événement',
  'évènement',
  'logement',
  'jugement',
  'traitement',
  'changement',
  'commencement',
  'comportement',
  'enseignement',
  'développement',
  'département',
  'document',
  'instrument',
  'argument',
  'aliment',
  'vêtement',
  'testament',
  'tourment',
  'serment',
  'ciment',
  'segment',
  'fragment',
  'régiment',
  'compliment',
  'supplément',
  'parlement',
  'paiement',
  'firmament',
  'froment',
  'lieutenant',
  'ornement',
  'armement',
  'châtiment',
  'tempérament',
  'médicament',
]);

const isAdverb = (toks: Token[], i: number, morph?: Morph) => {
  const word = lower(toks[i]!.text);
  if (!word.endsWith('ment') || word.length < 6) return false;
  const morphs = morph?.(toks[i]!.text) ?? [];
  if (morphs.length) return has(morphs, /:W/) && !has(morphs, /:N/);
  const previous = i > 0 ? lower(toks[i - 1]!.text) : '';
  return !NOUNS_IN_MENT.has(word) && !DETERMINERS.has(previous);
};

// "Il fait froid" works like "il est froid": the adjective is an attribute.
const COPULAS = new Set([
  'être',
  'sembler',
  'paraître',
  'devenir',
  'rester',
  'demeurer',
  'redevenir',
  'faire',
]);

// Grammatical words (:G: articles, prepositions, pronouns…) are never the
// adjective or the noun, even when the lexicon also knows them as such ("sur",
// "la" the note).
const isEpithet = (toks: Token[], i: number, morph: Morph) => {
  const m = morph(toks[i]!.text);
  if (!has(m, /:A/) || has(m, /:[VG]/)) return false;
  let j = i - 1;
  while (j >= 0 && has(morph(toks[j]!.text), /:W/)) j--;
  if (j >= 0 && lemma(morph(toks[j]!.text)).some((l) => COPULAS.has(l))) return false;
  const isNoun = (k: number) => {
    const n = k >= 0 && k < toks.length ? morph(toks[k]!.text) : [];
    return has(n, /:N/) && !has(n, /:G/);
  };
  return isNoun(i - 1) || isNoun(i + 1);
};

const INTENSIFIERS = new Set(['très', 'trop', 'si', 'tellement', 'fort', 'plutôt', 'assez']);
const NOT_INTENSIFIED = new Set([
  ...SUBJECTS,
  ...DETERMINERS,
  'de',
  "d'",
  'd’',
  'que',
  "qu'",
  'qu’',
]);

const isIntensifier = (toks: Token[], i: number) => {
  const word = lower(toks[i]!.text);
  if (!INTENSIFIERS.has(word) || i === 0 || i === toks.length - 1) return false;
  if (word === 'très' || word === 'trop' || word === 'tellement') return true;
  return !NOT_INTENSIFIED.has(lower(toks[i + 1]!.text));
};

// Speech verbs (Lecteur's list), matched through the lexicon's lemma or, without
// it, through their third-person forms in the tenses of a narrative.
const SPEECH_VERBS = [
  'dire',
  'répondre',
  'demander',
  'reprendre',
  'écrier',
  'exclamer',
  'murmurer',
  'crier',
  'faire',
  'ajouter',
  'répliquer',
  'continuer',
  'poursuivre',
  'lancer',
  'souffler',
  'interrompre',
  'déclarer',
  'observer',
  'objecter',
  'expliquer',
  'hurler',
  'balbutier',
  'bégayer',
  'chuchoter',
  'gémir',
  'soupirer',
  'insister',
  'conclure',
  'avouer',
  'répéter',
  'affirmer',
  'rétorquer',
  'grogner',
  'grommeler',
  'ricaner',
  'sangloter',
  'supplier',
  'ordonner',
  'protester',
  'penser',
  'songer',
  'commencer',
];
const IRREGULAR_FORMS: Record<string, string[]> = {
  dire: ['dit', 'disent', 'dirent', 'disait', 'disaient'],
  répondre: ['répond', 'répondent', 'répondit', 'répondirent', 'répondait', 'répondaient'],
  reprendre: ['reprend', 'reprennent', 'reprit', 'reprirent', 'reprenait', 'reprenaient'],
  faire: ['fait', 'font', 'fit', 'firent', 'faisait', 'faisaient'],
  poursuivre: ['poursuit', 'poursuivent', 'poursuivit', 'poursuivirent', 'poursuivait'],
  interrompre: ['interrompt', 'interrompent', 'interrompit', 'interrompirent', 'interrompait'],
  gémir: ['gémit', 'gémissent', 'gémirent', 'gémissait', 'gémissaient'],
  conclure: ['conclut', 'concluent', 'conclurent', 'concluait'],
};
const SPEECH_FORMS = new Set(
  SPEECH_VERBS.flatMap((verb) => {
    if (IRREGULAR_FORMS[verb]) return IRREGULAR_FORMS[verb];
    const stem = verb.slice(0, -2);
    const soft = stem.endsWith('c')
      ? `${stem.slice(0, -1)}ç`
      : stem.endsWith('g')
        ? `${stem}e`
        : stem;
    const grave = stem.replace(/é(?=[^aeiouyé]+$)/u, 'è');
    return [`${grave}e`, `${grave}ent`, `${soft}a`, `${stem}èrent`, `${soft}ait`, `${soft}aient`];
  }),
);

const PRONOUN = '(?:il|elle|ils|elles|on|je|tu|nous|vous)';
const CLITICS = "(?:(?:lui|leur|me|m['’]|te|t['’]|nous|vous|se|s['’]|en|y)\\s*)*";
const VERB = '[\\p{L}]+';
const NAMED_SUBJECT =
  "(?:\\p{Lu}[\\p{L}’'-]+(?:\\s+\\p{Lu}[\\p{L}’'-]+)?|(?:le|la|l['’]|les|son|sa|mon|ma)\\s*[\\p{L}’'-]+)";
const INCISE = new RegExp(
  `(?<av>,\\s*|(?<=[?!…])\\s+|(?<=»)\\s*,?\\s*)(?<inc>${CLITICS}(?<v>${VERB})(?:-t)?-${PRONOUN}(?![\\p{L}])|${CLITICS}(?<v2>${VERB})\\s+${NAMED_SUBJECT})(?<suite>(?:[^,.;:!?…»\\n—–]*[^,.;:!?…»\\n—–\\s])?)(?=\\s*[,.;:!?…»\\n—–]|\\s*$)`,
  'gu',
);

const isSpeechVerb = (verb: string, morph?: Morph) => {
  const morphs = morph?.(verb) ?? [];
  if (morphs.length && lemma(morphs).some((l) => SPEECH_VERBS.includes(l))) return true;
  return SPEECH_FORMS.has(lower(verb));
};

const withoutIncises = (text: string, morph?: Morph): ExperimentResult => {
  const removed: string[] = [];
  const out = text.replace(INCISE, (...args: unknown[]) => {
    const whole = args[0] as string;
    const groups = args[args.length - 1] as Record<string, string | undefined>;
    if (!isSpeechVerb(groups['v'] ?? groups['v2'] ?? '', morph)) return whole;
    removed.push(groups['inc']!.trim());
    return '';
  });
  return { text: paragraphs(out).map(tidy).join('\n'), removed };
};

export const isDialogueLine = (line: string) => {
  if (/^\s*[—–-]\s/.test(line)) return true;
  if (!/^\s*«/.test(line)) return false;
  return tokens(line.replace(/«[^»]*»?/g, ' ')).length < 5;
};

const withoutDialogue = (text: string): ExperimentResult => {
  const removed: string[] = [];
  const kept = paragraphs(text).filter((line) => {
    if (!isDialogueLine(line)) return true;
    if (line.trim()) removed.push(line.trim());
    return false;
  });
  const out = kept.map((line) =>
    tidy(
      line.replace(/\s*«[^»]*»/g, (quote) => {
        removed.push(quote.trim());
        return '';
      }),
    ),
  );
  return { text: out.join('\n'), removed };
};

const NOT_IMPERFECT = new Set([
  'mais',
  'jamais',
  'désormais',
  'palais',
  'frais',
  'épais',
  'anglais',
  'français',
  'relais',
  'marais',
  'biais',
  'dais',
  'rabais',
  'harnais',
  'lait',
  'fait',
  'parfait',
  'trait',
  'portrait',
  'attrait',
  'retrait',
  'souhait',
  'extrait',
  'abstrait',
  'distrait',
  'forfait',
  'bienfait',
  'méfait',
  'jais',
]);

const isImperfect = (word: string, morph?: Morph) => {
  const morphs = morph?.(word) ?? [];
  if (morphs.length) return has(morphs, /:Iq/);
  const w = lower(word);
  return /(?:ais|ait|aient|ions|iez)$/u.test(w) && w.length > 4 && !NOT_IMPERFECT.has(w);
};

const keepSentences = (text: string, keep: (sentence: string) => boolean): ExperimentResult => {
  const removed: string[] = [];
  const out = paragraphs(text)
    .map((para) =>
      splitSentences(para)
        .filter((s) => {
          if (keep(s)) return true;
          removed.push(s);
          return false;
        })
        .join(' '),
    )
    .filter((para, _i, all) => para || all.length === 1);
  return { text: out.join('\n'), removed };
};

const imperfectSentence = (sentence: string, morph?: Morph) =>
  tokens(sentence).some((t) => isImperfect(t.text, morph));

const CONJUGATED = /:(?:I[pqsf]|K|S|E)/;

const verbThread = (text: string, morph: Morph): ExperimentResult => {
  const lines = paragraphs(text)
    .flatMap(splitSentences)
    .map((sentence) => {
      const toks = tokens(sentence);
      return toks
        .filter((t, i) => {
          const m = morph(t.text);
          if (!has(m, CONJUGATED)) return false;
          const previous = i > 0 ? lower(toks[i - 1]!.text) : '';
          return !(has(m, /:[NAD]/) && DETERMINERS.has(previous));
        })
        .map((t) => t.text)
        .join(' ');
    })
    .filter(Boolean);
  return { text: lines.join('\n'), removed: [] };
};

export const runExperiment = (id: ExperimentId, text: string, morph?: Morph): ExperimentResult => {
  switch (id) {
    case 'adverbes':
      return removeWords(text, (toks, i) => isAdverb(toks, i, morph));
    case 'adjectifs':
      if (!morph) return { text, removed: [], unavailable: true };
      return removeWords(text, (toks, i) => isEpithet(toks, i, morph));
    case 'intensifs':
      return removeWords(text, isIntensifier);
    case 'incises':
      return withoutIncises(text, morph);
    case 'dialogue':
      return withoutDialogue(text);
    case 'action':
      return keepSentences(text, (s) => !imperfectSentence(s, morph));
    case 'decor':
      return keepSentences(text, (s) => imperfectSentence(s, morph));
    case 'lignes':
      return {
        text: paragraphs(text)
          .map((p) => splitSentences(p).join('\n'))
          .join('\n\n'),
        removed: [],
      };
    case 'verbes':
      if (!morph) return { text, removed: [], unavailable: true };
      return verbThread(text, morph);
  }
};

// "Mes expériences": take out the words of the reader's own list.
export const customExperiment = (text: string, words: string[]) => {
  const list = new Set(words.map((w) => lower(w.trim())).filter(Boolean));
  return removeWords(text, (toks, i) => list.has(lower(toks[i]!.text)));
};

export interface DiffPart {
  type: 'same' | 'del' | 'add';
  text: string;
}

// Word-level diff (longest common subsequence). Past a size the table would be
// too large for, compare whole lines instead.
export const wordDiff = (before: string, after: string): DiffPart[] => {
  const pieces = (t: string): string[] => t.match(/\s+|[\p{L}\p{N}’'-]+|[^\s\p{L}\p{N}]/gu) ?? [];
  let a = pieces(before);
  let b = pieces(after);
  if (a.length * b.length > 4_000_000) {
    a = before.split(/(?<=\n)/);
    b = after.split(/(?<=\n)/);
  }
  const n = a.length;
  const m = b.length;
  const lcs = new Uint32Array((n + 1) * (m + 1));
  const at = (i: number, j: number) => lcs[i * (m + 1) + j]!;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i * (m + 1) + j] =
        a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const parts: DiffPart[] = [];
  const push = (type: DiffPart['type'], text: string) => {
    const last = parts[parts.length - 1];
    if (last?.type === type) last.text += text;
    else parts.push({ type, text });
  };
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      push('same', a[i]!);
      i++;
      j++;
    } else if (j >= m || (i < n && at(i + 1, j) >= at(i, j + 1))) {
      push('del', a[i++]!);
    } else {
      push('add', b[j++]!);
    }
  }
  return parts;
};

export interface TextStats {
  words: number;
  sentences: number;
  paragraphs: number;
  wordsPerSentence: number;
  longestSentence: number;
  adverbs: number;
  intensifiers: number;
  dialogueLines: number;
}

export const textStats = (text: string, morph?: Morph): TextStats => {
  const lines = paragraphs(text).filter((p) => p.trim());
  const sentences = lines.flatMap(splitSentences);
  const lengths = sentences.map((s) => tokens(s).length);
  const words = lengths.reduce((sum, n) => sum + n, 0);
  let adverbs = 0;
  let intensifiers = 0;
  for (const s of sentences) {
    const toks = tokens(s);
    toks.forEach((_t, i) => {
      if (isAdverb(toks, i, morph)) adverbs++;
      if (isIntensifier(toks, i)) intensifiers++;
    });
  }
  return {
    words,
    sentences: sentences.length,
    paragraphs: lines.length,
    wordsPerSentence: sentences.length ? Math.round((words / sentences.length) * 10) / 10 : 0,
    longestSentence: Math.max(0, ...lengths),
    adverbs,
    intensifiers,
    dialogueLines: lines.filter(isDialogueLine).length,
  };
};

// "Garder le début": whole sentences until the word budget is reached.
export const keepBeginning = (text: string, budget = 300) => {
  let count = 0;
  const out: string[] = [];
  for (const para of paragraphs(text)) {
    if (count >= budget) break;
    const kept: string[] = [];
    for (const s of splitSentences(para)) {
      if (count >= budget) break;
      kept.push(s);
      count += tokens(s).length;
    }
    out.push(kept.join(' '));
  }
  return out.join('\n');
};
