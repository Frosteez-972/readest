import clsx from 'clsx';
import React, { useRef } from 'react';
import type { Mark, MarkKind } from '@/services/atelier/engine';
import { stubTranslation as _ } from '@/utils/misc';

// Lecteur's colours: verbs underlined in the colour of their tense, adjectives
// and adverbs on a coloured ground; [light, dark].
const TENSE_COLOURS: Record<string, [string, string]> = {
  ps: ['#1c64c8', '#74c0fc'],
  imp: ['#237032', '#8ce99a'],
  pres: ['#c2255c', '#faa2c1'],
  pc: ['#b8430a', '#ffa94d'],
  pqp: ['#8e3fb5', '#d0bfff'],
  fut: ['#5c6670', '#adb5bd'],
  autre: ['#5c6670', '#adb5bd'],
};
const GROUND_COLOURS: Record<string, [string, string]> = {
  adjectif: ['#fcc41980', '#7a5c00'],
  adverbe: ['#c5b3ff99', '#4c3a8f'],
};

export const MARK_KINDS: { kind: MarkKind; label: string }[] = [
  { kind: 'ps', label: _('Simple past') },
  { kind: 'imp', label: _('Imperfect') },
  { kind: 'pres', label: _('Present') },
  { kind: 'pc', label: _('Perfect (passé composé)') },
  { kind: 'pqp', label: _('Pluperfect') },
  { kind: 'fut', label: _('Future and conditional') },
  { kind: 'autre', label: _('Other tenses') },
  { kind: 'adjectif', label: _('Adjectives') },
  { kind: 'adverbe', label: _('Adverbs') },
];

export const markStyle = (kind: MarkKind, dark: boolean): React.CSSProperties => {
  const ground = GROUND_COLOURS[kind];
  if (ground) return { backgroundColor: ground[dark ? 1 : 0], borderRadius: 3 };
  return {
    textDecorationLine: 'underline',
    textDecorationColor: TENSE_COLOURS[kind]![dark ? 1 : 0],
    textDecorationThickness: 2,
    textUnderlineOffset: 4,
  };
};

const render = (text: string, marks: Mark[], shown: Set<MarkKind>, dark: boolean) => {
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const m of marks) {
    if (!shown.has(m.kind) || m.start < at) continue;
    out.push(text.slice(at, m.start));
    out.push(
      <span key={m.start} style={markStyle(m.kind, dark)}>
        {text.slice(m.start, m.end)}
      </span>,
    );
    at = m.end;
  }
  out.push(text.slice(at));
  return out;
};

const BOX = 'rounded-lg p-3 font-serif text-base leading-relaxed whitespace-pre-wrap break-words';

export const MarkedText: React.FC<{
  text: string;
  marks: Mark[];
  shown: Set<MarkKind>;
  dark: boolean;
  className?: string;
}> = ({ text, marks, shown, dark, className }) => (
  <div className={clsx(BOX, 'overflow-y-auto', className)}>{render(text, marks, shown, dark)}</div>
);

// A textarea over a copy of its text that carries the colours: the copy is
// laid out the same way and scrolled with it, its letters transparent.
export const MarkedTextarea: React.FC<{
  text: string;
  marks: Mark[];
  shown: Set<MarkKind>;
  dark: boolean;
  label: string;
  onChange: (value: string) => void;
}> = ({ text, marks, shown, dark, label, onChange }) => {
  const under = useRef<HTMLDivElement>(null);
  return (
    <div className='eink-bordered bg-base-100 border-base-content/20 relative min-h-24 flex-1 overflow-hidden rounded-lg border'>
      <div
        ref={under}
        aria-hidden
        className={clsx(
          BOX,
          'pointer-events-none absolute inset-0 overflow-hidden text-transparent [scrollbar-gutter:stable]',
        )}
      >
        {render(text, marks, shown, dark)}
        {'\n'}
      </div>
      <textarea
        className={clsx(
          BOX,
          'text-base-content absolute inset-0 h-full w-full resize-none overflow-y-auto bg-transparent outline-none [scrollbar-gutter:stable]',
        )}
        value={text}
        aria-label={label}
        spellCheck={false}
        onScroll={(e) => {
          if (under.current) under.current.scrollTop = e.currentTarget.scrollTop;
        }}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
};
