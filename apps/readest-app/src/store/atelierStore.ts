import { create } from 'zustand';
import type { AppService } from '@/types/system';
import { uniqueId } from '@/utils/misc';

// The Workshop: a passage of the book copied out to be rewritten ("Ma
// version"), with its saved versions. Kept per book beside its config, in
// `<hash>/ateliers.json`.

export interface AtelierVersion {
  id: string;
  createdAt: number;
  text: string;
}

export interface Atelier {
  id: string;
  title: string;
  original: string;
  text: string;
  chapter?: string;
  cfi?: string;
  versions: AtelierVersion[];
  createdAt: number;
  updatedAt: number;
}

export interface AtelierBook {
  ateliers: Atelier[];
  // "Mes expériences": the reader's own list of words to take out.
  customWords: string[];
}

interface AtelierState {
  books: Record<string, AtelierBook>;
  open: { bookKey: string; bookHash: string; id: string } | null;
  load: (service: AppService, bookHash: string) => Promise<AtelierBook>;
  createAtelier: (
    service: AppService,
    bookHash: string,
    bookKey: string,
    passage: { original: string; chapter?: string; cfi?: string },
  ) => Promise<string>;
  updateAtelier: (
    service: AppService,
    bookHash: string,
    id: string,
    patch: Partial<Pick<Atelier, 'text' | 'title'>>,
  ) => Promise<void>;
  addVersion: (service: AppService, bookHash: string, id: string) => Promise<void>;
  removeAtelier: (service: AppService, bookHash: string, id: string) => Promise<void>;
  setCustomWords: (service: AppService, bookHash: string, words: string[]) => Promise<void>;
  openAtelier: (bookKey: string, bookHash: string, id: string) => void;
  close: () => void;
}

const fileOf = (bookHash: string) => `${bookHash}/ateliers.json`;
const EMPTY: AtelierBook = { ateliers: [], customWords: [] };

const titleOf = (text: string) => {
  const words = text.trim().split(/\s+/);
  return words.length > 8 ? `${words.slice(0, 8).join(' ')}…` : words.join(' ');
};

export const useAtelierStore = create<AtelierState>((set, get) => {
  const save = async (service: AppService, bookHash: string, book: AtelierBook) => {
    set((s) => ({ books: { ...s.books, [bookHash]: book } }));
    await service.writeFile(fileOf(bookHash), 'Books', JSON.stringify(book));
  };

  const change = async (
    service: AppService,
    bookHash: string,
    edit: (book: AtelierBook) => AtelierBook,
  ) => save(service, bookHash, edit(await get().load(service, bookHash)));

  const changeAtelier = (
    service: AppService,
    bookHash: string,
    id: string,
    edit: (atelier: Atelier) => Atelier,
  ) =>
    change(service, bookHash, (book) => ({
      ...book,
      ateliers: book.ateliers.map((a) => (a.id === id ? { ...edit(a), updatedAt: Date.now() } : a)),
    }));

  return {
    books: {},
    open: null,

    load: async (service, bookHash) => {
      const known = get().books[bookHash];
      if (known) return known;
      let book = EMPTY;
      if (await service.exists(fileOf(bookHash), 'Books')) {
        const text = (await service.readFile(fileOf(bookHash), 'Books', 'text')) as string;
        book = { ...EMPTY, ...(JSON.parse(text) as Partial<AtelierBook>) };
      }
      set((s) => ({ books: { ...s.books, [bookHash]: book } }));
      return book;
    },

    createAtelier: async (service, bookHash, bookKey, passage) => {
      const now = Date.now();
      const atelier: Atelier = {
        id: uniqueId(),
        title: titleOf(passage.original),
        original: passage.original,
        text: passage.original,
        chapter: passage.chapter,
        cfi: passage.cfi,
        versions: [],
        createdAt: now,
        updatedAt: now,
      };
      await change(service, bookHash, (book) => ({
        ...book,
        ateliers: [atelier, ...book.ateliers],
      }));
      set({ open: { bookKey, bookHash, id: atelier.id } });
      return atelier.id;
    },

    updateAtelier: (service, bookHash, id, patch) =>
      changeAtelier(service, bookHash, id, (a) => ({ ...a, ...patch })),

    addVersion: (service, bookHash, id) =>
      changeAtelier(service, bookHash, id, (a) => ({
        ...a,
        versions: [...a.versions, { id: uniqueId(), createdAt: Date.now(), text: a.text }],
      })),

    removeAtelier: async (service, bookHash, id) => {
      await change(service, bookHash, (book) => ({
        ...book,
        ateliers: book.ateliers.filter((a) => a.id !== id),
      }));
      if (get().open?.id === id) set({ open: null });
    },

    setCustomWords: (service, bookHash, words) =>
      change(service, bookHash, (book) => ({ ...book, customWords: words })),

    openAtelier: (bookKey, bookHash, id) => set({ open: { bookKey, bookHash, id } }),
    close: () => set({ open: null }),
  };
});

// The Carnet's export: every workshop of the book as Markdown, its headings
// in the reader's language.
export const ateliersToMarkdown = (
  bookTitle: string,
  ateliers: Atelier[],
  labels = { workshops: 'Workshops', original: 'Original', mine: 'My Version', version: 'Version' },
) => {
  const lines = [`# ${bookTitle} — ${labels.workshops}`, ''];
  for (const a of ateliers) {
    lines.push(`## ${a.title}`, '');
    if (a.chapter) lines.push(`*${a.chapter}*`, '');
    lines.push(`### ${labels.original}`, '', ...a.original.split('\n').map((l) => `> ${l}`), '');
    lines.push(`### ${labels.mine}`, '', a.text, '');
    a.versions.forEach((v, i) => lines.push(`### ${labels.version} ${i + 1}`, '', v.text, ''));
  }
  return lines.join('\n');
};
