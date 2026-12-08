// Grammalecte runs in its own worker (public/grammalecte/worker.js): its
// dictionary takes about a second to load and must not block the reader.
import type { Morph } from './engine';

export interface GrammarError {
  start: number;
  end: number;
  // Grammalecte's explanation in French, or 'spelling' for an unknown word.
  message: string;
  suggestions: string[];
  kind: 'grammar' | 'spelling';
}

type Reply = { id: number; result?: unknown; error?: string };

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

const ask = <T>(message: Record<string, unknown>): Promise<T> => {
  if (!worker) {
    worker = new Worker('/grammalecte/worker.js');
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      const waiting = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) waiting?.reject(new Error(data.error));
      else waiting?.resolve(data.result);
    };
    worker.onerror = (event) => {
      for (const waiting of pending.values()) waiting.reject(new Error(event.message));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  const id = ++nextId;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: (v) => resolve(v as T), reject });
    worker!.postMessage({ ...message, id });
  });
};

const WORD = /[\p{L}\p{N}][\p{L}\p{N}’'-]*/gu;

// The lexicon's word classes for every word of the text.
export const loadMorph = async (text: string): Promise<Morph> => {
  const words = Array.from(new Set(text.match(WORD) ?? []));
  const found = await ask<Record<string, string[]>>({ type: 'morph', words });
  return (word) => found[word] ?? [];
};

export const checkGrammar = (text: string) => ask<GrammarError[]>({ type: 'check', text });
