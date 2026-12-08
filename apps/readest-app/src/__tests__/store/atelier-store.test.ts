import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppService } from '@/types/system';
import { useAtelierStore } from '@/store/atelierStore';

const makeService = (files: Record<string, string> = {}) =>
  ({
    exists: vi.fn(async (path: string) => path in files),
    readFile: vi.fn(async (path: string) => files[path]!),
    writeFile: vi.fn(async (path: string, _base: string, content: string) => {
      files[path] = content;
    }),
  }) as unknown as AppService & { writeFile: ReturnType<typeof vi.fn> };

describe('atelierStore', () => {
  beforeEach(() => {
    useAtelierStore.setState({ books: {}, open: null });
  });

  it('creates a workshop from a passage, opens it and saves it with the book', async () => {
    const files: Record<string, string> = {};
    const service = makeService(files);
    const store = useAtelierStore.getState();
    const id = await store.createAtelier(service, 'h1', 'h1-key', {
      original: 'Il entra lentement dans la maison sombre et froide. Puis il dormit.',
      chapter: 'Chapitre 1',
    });
    const book = useAtelierStore.getState().books['h1']!;
    expect(book.ateliers[0]).toMatchObject({
      id,
      title: 'Il entra lentement dans la maison sombre et…',
      text: 'Il entra lentement dans la maison sombre et froide. Puis il dormit.',
      chapter: 'Chapitre 1',
      versions: [],
    });
    expect(useAtelierStore.getState().open).toEqual({ bookKey: 'h1-key', bookHash: 'h1', id });
    expect(JSON.parse(files['h1/ateliers.json']!).ateliers).toHaveLength(1);
  });

  it('loads what was saved, and starts empty when nothing was', async () => {
    const saved = {
      ateliers: [{ id: 'a', title: 't', original: 'o', text: 'x', versions: [] }],
      customWords: ['soudain'],
    };
    const service = makeService({ 'h2/ateliers.json': JSON.stringify(saved) });
    await useAtelierStore.getState().load(service, 'h2');
    expect(useAtelierStore.getState().books['h2']).toEqual(saved);
    await useAtelierStore.getState().load(makeService(), 'h3');
    expect(useAtelierStore.getState().books['h3']).toEqual({ ateliers: [], customWords: [] });
  });

  it('keeps versions, custom words and removals', async () => {
    const service = makeService();
    const s = useAtelierStore.getState();
    const id = await s.createAtelier(service, 'h4', 'k', { original: 'Un texte.' });
    await s.updateAtelier(service, 'h4', id, { text: 'Un autre texte.' });
    await s.addVersion(service, 'h4', id);
    await s.setCustomWords(service, 'h4', ['alors', 'soudain']);
    let book = useAtelierStore.getState().books['h4']!;
    expect(book.ateliers[0]!.text).toBe('Un autre texte.');
    expect(book.ateliers[0]!.versions.map((v) => v.text)).toEqual(['Un autre texte.']);
    expect(book.customWords).toEqual(['alors', 'soudain']);
    await s.removeAtelier(service, 'h4', id);
    book = useAtelierStore.getState().books['h4']!;
    expect(book.ateliers).toEqual([]);
    expect(useAtelierStore.getState().open).toBeNull();
  });
});

describe('ateliersToMarkdown', () => {
  it('writes each workshop with its chapter, original, version and saved versions', async () => {
    const { ateliersToMarkdown } = await import('@/store/atelierStore');
    const md = ateliersToMarkdown('Madame Bovary', [
      {
        id: 'a',
        title: 'Il entra.',
        original: 'Il entra.\n— Bonjour.',
        text: 'Il entra.',
        chapter: 'I',
        versions: [{ id: 'v', createdAt: 0, text: 'Entré.' }],
        createdAt: 0,
        updatedAt: 0,
      },
    ]);
    expect(md).toBe(
      [
        '# Madame Bovary — Workshops',
        '',
        '## Il entra.',
        '',
        '*I*',
        '',
        '### Original',
        '',
        '> Il entra.',
        '> — Bonjour.',
        '',
        '### My Version',
        '',
        'Il entra.',
        '',
        '### Version 1',
        '',
        'Entré.',
        '',
      ].join('\n'),
    );
  });
});
