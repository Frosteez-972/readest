import { describe, expect, it } from 'vitest';
import {
  analyzeWords,
  customExperiment,
  keepBeginning,
  runExperiment,
  splitSentences,
  textStats,
  wordDiff,
  type Morph,
} from '@/services/atelier/engine';

// A tiny lexicon in Grammalecte's morphology notation: enough to stand in for
// the dictionary the worker loads.
const LEXICON: Record<string, string[]> = {
  lentement: ['>lentement/:W/*'],
  doucement: ['>doucement/:W/*'],
  moment: ['>moment/:N:m:s/*'],
  vieux: ['>vieux/:A:m:i/*', '>vieux/:N:m:i/*'],
  vieille: ['>vieux/:A:f:s/*'],
  rouge: ['>rouge/:A:e:s/*'],
  porte: ['>porte/:N:f:s/*', '>porter/:V1_it_q_zz:Ip:1s/*'],
  maison: ['>maison/:N:f:s/*'],
  homme: ['>homme/:N:m:s/*'],
  heureux: ['>heureux/:A:m:i/*'],
  était: ['>être/:V0e_i_____a:Iq:3s/*'],
  pleuvait: ['>pleuvoir/:V3_i___zz:Iq:3s/*'],
  entra: ['>entrer/:V1_i__e_zz:Is:3s/*'],
  ferma: ['>fermer/:V1__t_q_zz:Is:3s/*'],
  marchait: ['>marcher/:V1_i_____zz:Iq:3s/*'],
  regarde: ['>regarder/:V1__t_q_zz:Ip:3s/*'],
  il: ['>il/:Ov:3s/*'],
  le: ['>le/:D:e:s/*'],
  la: ['>la/:N:m:i/*', '>la/:G:D:f:s/*', '>la/:G:Oo:Ov:f:s/*'],
  // As Grammalecte gives them: a preposition that is also an adjective, a
  // note name next to an adverb, a weather noun after "faire".
  sur: ['>sur/:A:m:s/*', '>sur/:G:R/*'],
  si: ['>si/:N:m:i/*', '>si/:W/*', '>si/:G:Cs/*'],
  froid: ['>froid/:N:A:m:s/*'],
  faisait: ['>faire/:V3_it_q__a:Iq:3s/*'],
  route: ['>route/:N:f:s/*', '>router/:V1__t___zz:Ip:Sp:1s:3s/*'],
  a: ['>avoir/:V0a__t___a:Ip:3s/*'],
  avait: ['>avoir/:V0a__t___a:Iq:3s/*'],
  mangé: ['>manger/:V1_i_t_q__a:Q:A:m:s/*'],
  dit: ['>dire/:V3__t_q__a:Ip:Is:3s/*', '>dit/:N:m:s/*'],
  pas: ['>pas/:G:X/*', '>pas/:N:m:i/*'],
  "s'": ['>se/:G:Oo:O3/*'],
  estompait: ['>estomper/:V1__t_q__a:Iq:3s/*'],
  puis: ['>puis/:G:W:Cc/*', '>pouvoir/:V3_it_xx_a:Ip:1s/*'],
  presque: ['>presque/:G:W/*'],
  dormit: ['>dormir/:V3_i_____a:Is:3s/*'],
  je: ['>je/:G:Os:O1s/*'],
  depuis: ['>depuis/:W/*', '>depuis/:G:R/*'],
  toute: ['>toute/:W/*', '>toute/:G:Di:f:s/*'],
  nuit: ['>nuit/:N:f:s/*'],
};
const morph: Morph = (word) => LEXICON[word.toLowerCase()] ?? [];

describe('splitSentences', () => {
  it('cuts after final punctuation and keeps closing quotes', () => {
    expect(splitSentences('Il entra. « Bonjour ! » Elle partit…')).toEqual([
      'Il entra.',
      '« Bonjour ! »',
      'Elle partit…',
    ]);
  });

  it('does not cut on initials or abbreviations like M.', () => {
    expect(splitSentences('M. Dupont arriva. Il dormit.')).toEqual([
      'M. Dupont arriva.',
      'Il dormit.',
    ]);
  });
});

describe('adverbes', () => {
  it('removes the -ment adverbs the lexicon knows and mends the punctuation', () => {
    const { text, removed } = runExperiment(
      'adverbes',
      'Il marchait lentement, puis, doucement, il ferma la porte. Un moment passa.',
      morph,
    );
    expect(text).toBe('Il marchait, puis, il ferma la porte. Un moment passa.');
    expect(removed).toEqual(['lentement', 'doucement']);
  });

  it('falls back on the -ment ending without a lexicon, keeping common nouns', () => {
    const { text } = runExperiment('adverbes', 'Il parla rapidement au moment voulu.');
    expect(text).toBe('Il parla au moment voulu.');
  });

  it('capitalises the sentence when its first word goes', () => {
    expect(runExperiment('adverbes', 'Lentement, il entra.', morph).text).toBe('Il entra.');
  });
});

describe('adjectifs', () => {
  it('removes epithets next to a noun and keeps attributes after a copula', () => {
    const { text, removed } = runExperiment(
      'adjectifs',
      'La vieille maison rouge était là. Le homme était heureux.',
      morph,
    );
    expect(text).toBe('La maison était là. Le homme était heureux.');
    expect(removed).toEqual(['vieille', 'rouge']);
  });

  it('keeps prepositions, and an adjective after "faire" or next to grammatical words', () => {
    const t = 'Il faisait si froid sur la route.';
    expect(runExperiment('adjectifs', t, morph).text).toBe(t);
  });

  it('needs the lexicon', () => {
    expect(runExperiment('adjectifs', 'La maison rouge.').unavailable).toBe(true);
  });
});

describe('intensifs', () => {
  it('drops très, trop and an intensifying si, but not a conditional si', () => {
    const { text } = runExperiment(
      'intensifs',
      'Il était très las et trop fatigué. Si tu viens, ce sera si beau.',
    );
    expect(text).toBe('Il était las et fatigué. Si tu viens, ce sera beau.');
  });
});

describe('incises', () => {
  it('removes dialogue tags after a reply', () => {
    const { text, removed } = runExperiment(
      'incises',
      '— Je viens, dit-il. Attends-moi, répondit Emma.\n« Non », murmura-t-elle.',
    );
    expect(text).toBe('— Je viens. Attends-moi.\n« Non ».');
    expect(removed).toEqual(['dit-il', 'répondit Emma', 'murmura-t-elle']);
  });

  it('leaves a clause whose verb is not a speech verb', () => {
    const t = 'Il rentra, mangea-t-il vraiment ?';
    expect(runExperiment('incises', t).text).toBe(t);
  });
});

describe('dialogue', () => {
  it('keeps only the narration', () => {
    const t = 'Il entra.\n— Bonjour, dit-il.\n« Salut. »\nLa porte claqua.';
    expect(runExperiment('dialogue', t).text).toBe('Il entra.\nLa porte claqua.');
  });

  it('removes quoted speech inside a narrative paragraph', () => {
    expect(runExperiment('dialogue', 'Il cria « Au secours ! » et partit.').text).toBe(
      'Il cria et partit.',
    );
  });
});

describe('action and decor', () => {
  const t = 'Il pleuvait. Il entra. La maison était vieille. Il ferma la porte.';

  it('action drops sentences in the imperfect', () => {
    expect(runExperiment('action', t, morph).text).toBe('Il entra. Il ferma la porte.');
  });

  it('decor keeps only them', () => {
    expect(runExperiment('decor', t, morph).text).toBe('Il pleuvait. La maison était vieille.');
  });

  it('guesses the imperfect from the ending without a lexicon', () => {
    expect(runExperiment('decor', 'Il dormait. Mais il partit. Jamais.').text).toBe('Il dormait.');
  });
});

describe('lignes and verbes', () => {
  it('puts one sentence per line', () => {
    expect(runExperiment('lignes', 'Il entra. Il ferma la porte.\nFin.').text).toBe(
      'Il entra.\nIl ferma la porte.\n\nFin.',
    );
  });

  it('keeps the conjugated verbs of each sentence', () => {
    expect(runExperiment('verbes', 'Il entra et ferma la porte. Il pleuvait.', morph).text).toBe(
      'entra ferma\npleuvait',
    );
  });
});

describe('customExperiment', () => {
  it('removes the listed words, whole words only, ignoring case', () => {
    const { text, removed } = customExperiment(
      'Soudain, il vit le soudainement. Alors il partit.',
      ['soudain', 'alors'],
    );
    expect(text).toBe('Il vit le soudainement. Il partit.');
    expect(removed).toEqual(['Soudain', 'Alors']);
  });
});

describe('wordDiff', () => {
  it('marks removed and added words', () => {
    expect(wordDiff('le chat noir dort', 'le chat dort bien')).toEqual([
      { type: 'same', text: 'le chat ' },
      { type: 'del', text: 'noir ' },
      { type: 'same', text: 'dort' },
      { type: 'add', text: ' bien' },
    ]);
  });
});

describe('analyzeWords', () => {
  const kinds = (t: string) =>
    analyzeWords(t, morph).map((m) => `${t.slice(m.start, m.end)}:${m.kind}`);

  it('marks each verb with its tense, compound tenses on both words', () => {
    expect(kinds('Il entra. Il pleuvait. Il regarde. Il a mangé. Il avait pas mangé.')).toEqual([
      'entra:ps',
      'pleuvait:imp',
      'regarde:pres',
      'a:pc',
      'mangé:pc',
      'avait:pqp',
      'mangé:pqp',
    ]);
  });

  it('marks adverbs and adjectives, epithets and attributes alike', () => {
    expect(kinds('Le homme était lentement heureux. La vieille maison rouge.')).toEqual([
      'était:imp',
      'lentement:adverbe',
      'heureux:adjectif',
      'vieille:adjectif',
      'rouge:adjectif',
    ]);
  });

  it('reads an adverb that is also a verb form as the adverb, unless its subject is there', () => {
    expect(kinds('Il entra, puis il dormit. Il était presque las. Je puis.')).toEqual([
      'entra:ps',
      'dormit:ps',
      'était:imp',
      'presque:adverbe',
      'puis:pres',
    ]);
  });

  it('leaves prepositions and determiners that are also adverbs, and a "puis" before a comma', () => {
    expect(
      kinds('Il pleuvait depuis le matin, toute la nuit. Il entra, puis, lentement, il dormit.'),
    ).toEqual(['pleuvait:imp', 'entra:ps', 'lentement:adverbe', 'dormit:ps']);
  });

  it('marks an intensifying "si" as an adverb, not a conditional one', () => {
    expect(kinds('Si tu viens, il faisait si froid.')).toEqual([
      'faisait:imp',
      'si:adverbe',
      'froid:adjectif',
    ]);
  });

  it('reads an elided verb apart from its pronoun', () => {
    expect(kinds("il s'estompait")).toEqual(['estompait:imp']);
  });

  it('takes a form shared by present and simple past as past in a past narrative', () => {
    expect(kinds('Il entra. Il dit non.')).toEqual(['entra:ps', 'dit:ps']);
    expect(kinds('Il regarde. Il dit non.')).toEqual(['regarde:pres', 'dit:pres']);
  });

  it('counts them in textStats when the lexicon is there', () => {
    const s = textStats('Il entra lentement. Il pleuvait. La maison rouge.', morph);
    expect(s.marks).toEqual({ ps: 1, imp: 1, adverbe: 1, adjectif: 1 });
    expect(textStats('Il entra.').marks).toBeUndefined();
    expect(textStats('Il a mangé.', morph).marks).toEqual({ pc: 1 });
  });
});

describe('wordDiff punctuation', () => {
  it('keeps a word that only lost the punctuation after it', () => {
    expect(wordDiff('en retard, dit-elle.', 'en retard.')).toEqual([
      { type: 'same', text: 'en retard' },
      { type: 'del', text: ', dit-elle' },
      { type: 'same', text: '.' },
    ]);
  });
});

describe('textStats and keepBeginning', () => {
  it('counts words, sentences and the -ment adverbs', () => {
    const s = textStats('Il entra lentement. Puis il partit.\n— Adieu.');
    expect(s.words).toBe(7);
    expect(s.sentences).toBe(3);
    expect(s.paragraphs).toBe(2);
    expect(s.longestSentence).toBe(3);
    expect(s.adverbs).toBe(1);
    expect(s.dialogueLines).toBe(1);
  });

  it('keeps whole sentences up to the word budget', () => {
    expect(keepBeginning('Un deux trois. Quatre cinq. Six sept huit.', 4)).toBe(
      'Un deux trois. Quatre cinq.',
    );
  });
});
