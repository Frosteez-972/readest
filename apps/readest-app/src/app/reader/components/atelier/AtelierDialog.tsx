import clsx from 'clsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useEnv } from '@/context/EnvContext';
import { useTranslation } from '@/hooks/useTranslation';
import { useAtelierStore } from '@/store/atelierStore';
import { eventDispatcher } from '@/utils/event';
import {
  customExperiment,
  EXPERIMENT_GROUPS,
  keepBeginning,
  runExperiment,
  textStats,
  wordDiff,
  type ExperimentId,
  type Morph,
  type TextStats,
} from '@/services/atelier/engine';
import { checkGrammar, loadMorph, type GrammarError } from '@/services/atelier/grammalecte';
import Dialog from '@/components/Dialog';

type Panel = 'edit' | 'diff' | 'figures' | 'check';

const AtelierDialog: React.FC = () => {
  const _ = useTranslation();
  const { appService } = useEnv();
  const open = useAtelierStore((s) => s.open);
  const atelier = useAtelierStore((s) =>
    s.open ? s.books[s.open.bookHash]?.ateliers.find((a) => a.id === s.open!.id) : undefined,
  );
  const customWords = useAtelierStore((s) =>
    s.open ? (s.books[s.open.bookHash]?.customWords ?? []) : [],
  );
  const { updateAtelier, addVersion, setCustomWords, close } = useAtelierStore.getState();

  const [text, setText] = useState('');
  const [past, setPast] = useState<string[]>([]);
  const [future, setFuture] = useState<string[]>([]);
  const [panel, setPanel] = useState<Panel>('edit');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<GrammarError[] | null>(null);
  const [wordsDraft, setWordsDraft] = useState('');
  const morphRef = useRef<Morph | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setText(atelier?.text ?? '');
    setPast([]);
    setFuture([]);
    setPanel('edit');
    setNote('');
    setErrors(null);
    morphRef.current = null;
    // Reset only when another workshop opens, not on each save of this one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atelier?.id]);

  useEffect(() => setWordsDraft(customWords.join(', ')), [customWords]);

  const persist = (value: string) => {
    if (!open || !appService) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      void updateAtelier(appService, open.bookHash, open.id, { text: value });
    }, 600);
  };

  const flush = () => {
    if (!saveTimer.current || !open || !appService) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = null;
    void updateAtelier(appService, open.bookHash, open.id, { text });
  };

  const replace = (value: string, message = '') => {
    setPast((p) => [...p, text]);
    setFuture([]);
    setText(value);
    setNote(message);
    setErrors(null);
    persist(value);
  };

  const getMorph = async () => {
    if (morphRef.current) return morphRef.current;
    try {
      morphRef.current = await loadMorph(`${atelier?.original ?? ''}\n${text}`);
    } catch (error) {
      console.error('Grammalecte failed to load:', error);
      return undefined;
    }
    return morphRef.current;
  };

  const handleExperiment = async (id: ExperimentId) => {
    setBusy(true);
    const morph = await getMorph();
    const result = runExperiment(id, text, morph);
    setBusy(false);
    if (result.unavailable) {
      setNote(_('This experiment needs the French dictionary, which could not be loaded.'));
      return;
    }
    replace(result.text, removedNote(result.removed));
    setPanel('edit');
  };

  const removedNote = (removed: string[]) =>
    removed.length
      ? _('{{n}} removed: {{words}}', {
          n: removed.length,
          words: removed.slice(0, 8).join(', ') + (removed.length > 8 ? '…' : ''),
        })
      : _('Nothing to remove.');

  const handleCustom = () => {
    const words = wordsDraft
      .split(/[,;\n]/)
      .map((w) => w.trim())
      .filter(Boolean);
    if (open && appService) void setCustomWords(appService, open.bookHash, words);
    const result = customExperiment(text, words);
    replace(result.text, removedNote(result.removed));
  };

  const handleUndo = () => {
    const previous = past[past.length - 1];
    if (previous === undefined) return;
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [text, ...f]);
    setText(previous);
    persist(previous);
  };

  const handleRedo = () => {
    const next = future[0];
    if (next === undefined) return;
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, text]);
    setText(next);
    persist(next);
  };

  const handleCheck = async () => {
    setPanel('check');
    setBusy(true);
    try {
      setErrors(await checkGrammar(text));
    } catch (error) {
      console.error('Grammalecte check failed:', error);
      setErrors(null);
      setNote(_('The French dictionary could not be loaded.'));
    } finally {
      setBusy(false);
    }
  };

  const applySuggestion = (error: GrammarError, suggestion: string) => {
    const value = text.slice(0, error.start) + suggestion + text.slice(error.end);
    replace(value);
    void (async () => setErrors(await checkGrammar(value)))();
  };

  const handleSaveVersion = async () => {
    if (!open || !appService) return;
    flush();
    await updateAtelier(appService, open.bookHash, open.id, { text });
    await addVersion(appService, open.bookHash, open.id);
    eventDispatcher.dispatch('toast', { type: 'info', message: _('Version saved'), timeout: 2000 });
  };

  const handleCopy = async () => {
    await navigator.clipboard?.writeText(text);
    eventDispatcher.dispatch('toast', { type: 'info', message: _('Copied'), timeout: 1500 });
  };

  const handleClose = () => {
    flush();
    close();
  };

  const diff = useMemo(
    () => (panel === 'diff' && atelier ? wordDiff(atelier.original, text) : []),
    [panel, atelier, text],
  );
  const figures = useMemo(
    () =>
      panel === 'figures' && atelier
        ? ([textStats(atelier.original), textStats(text)] as const)
        : null,
    [panel, atelier, text],
  );

  if (!open || !atelier) return null;

  const tab = (id: Panel, label: string, onClick?: () => void) => (
    <button
      type='button'
      className={clsx('btn btn-sm', panel === id ? 'btn-contrast' : 'btn-ghost eink-bordered')}
      onClick={onClick ?? (() => setPanel(id))}
    >
      {label}
    </button>
  );

  const FIGURE_ROWS: [keyof TextStats, string][] = [
    ['words', _('Words')],
    ['sentences', _('Sentences')],
    ['paragraphs', _('Paragraphs')],
    ['wordsPerSentence', _('Words per sentence')],
    ['longestSentence', _('Longest sentence (words)')],
    ['adverbs', _('-ment adverbs')],
    ['intensifiers', _('Intensifiers')],
    ['dialogueLines', _('Dialogue lines')],
  ];

  return (
    <Dialog
      isOpen
      title={_('Workshop')}
      onClose={handleClose}
      boxClassName='sm:w-[94%]! sm:h-[90vh]! sm:max-h-[90vh]! sm:max-w-6xl!'
      contentClassName='flex min-h-0 flex-col gap-3 px-4 pb-4'
    >
      <div className='flex flex-wrap items-center gap-2'>
        <span className='text-base-content/70 hidden min-w-0 flex-1 truncate text-sm sm:inline'>
          {atelier.chapter ? `${atelier.chapter} · ` : ''}
          {atelier.title}
        </span>
        {tab('edit', _('My Version'))}
        {tab('diff', _('Differences'))}
        {tab('figures', _('Figures'))}
        {tab('check', _('Check'), () => void handleCheck())}
      </div>

      <div className='flex min-h-0 flex-1 flex-col gap-3 sm:flex-row'>
        <div className='flex min-h-0 flex-1 flex-col gap-1'>
          <span className='text-xs font-medium uppercase opacity-60'>{_('Original')}</span>
          <div className='eink-bordered bg-base-200/40 min-h-24 flex-1 overflow-y-auto whitespace-pre-wrap rounded-lg p-3 font-serif leading-relaxed'>
            {atelier.original}
          </div>
        </div>

        <div className='flex min-h-0 flex-1 flex-col gap-1'>
          <span className='text-xs font-medium uppercase opacity-60'>
            {panel === 'diff'
              ? _('Differences')
              : panel === 'figures'
                ? _('Figures')
                : panel === 'check'
                  ? _('Check')
                  : _('My Version')}
          </span>
          {panel === 'edit' && (
            <textarea
              className='textarea eink-bordered bg-base-100 min-h-24 w-full flex-1 resize-none font-serif text-base leading-relaxed'
              value={text}
              aria-label={_('My Version')}
              onChange={(e) => {
                setText(e.target.value);
                setErrors(null);
                persist(e.target.value);
              }}
            />
          )}
          {panel === 'diff' && (
            <div className='eink-bordered min-h-24 flex-1 overflow-y-auto whitespace-pre-wrap rounded-lg p-3 font-serif leading-relaxed'>
              {diff.map((part, i) =>
                part.type === 'same' ? (
                  <span key={i}>{part.text}</span>
                ) : part.type === 'del' ? (
                  <del key={i} className='text-error/80 decoration-2'>
                    {part.text}
                  </del>
                ) : (
                  <ins key={i} className='text-success font-medium no-underline'>
                    {part.text}
                  </ins>
                ),
              )}
            </div>
          )}
          {panel === 'figures' && figures && (
            <div className='eink-bordered min-h-24 flex-1 overflow-y-auto rounded-lg p-3'>
              <table className='table-sm table w-full'>
                <thead>
                  <tr>
                    <th />
                    <th className='text-end'>{_('Original')}</th>
                    <th className='text-end'>{_('My Version')}</th>
                  </tr>
                </thead>
                <tbody>
                  {FIGURE_ROWS.map(([key, label]) => (
                    <tr key={key}>
                      <td>{label}</td>
                      <td className='text-end tabular-nums'>{figures[0][key]}</td>
                      <td className='text-end tabular-nums'>{figures[1][key]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {panel === 'check' && (
            <div className='eink-bordered min-h-24 flex-1 overflow-y-auto rounded-lg p-3 text-sm'>
              {busy && !errors ? (
                <span className='opacity-60'>{_('Checking…')}</span>
              ) : errors && errors.length === 0 ? (
                <span>{_('No mistakes found.')}</span>
              ) : (
                <ul className='flex flex-col gap-3'>
                  {errors?.map((error) => (
                    <li key={`${error.start}-${error.end}`} className='flex flex-col gap-1'>
                      <span className='font-serif font-medium'>
                        « {text.slice(error.start, error.end)} »
                      </span>
                      <span className='opacity-75'>
                        {error.kind === 'spelling' ? _('Unknown word') : error.message}
                      </span>
                      <span className='flex flex-wrap gap-1'>
                        {error.suggestions.map((s) => (
                          <button
                            key={s}
                            type='button'
                            className='btn btn-ghost btn-xs eink-bordered'
                            onClick={() => applySuggestion(error, s)}
                          >
                            {s}
                          </button>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {note && <p className='text-base-content/75 text-sm'>{note}</p>}

      <details className='eink-bordered bg-base-200/30 rounded-lg px-3 py-2'>
        <summary className='cursor-pointer text-sm font-medium'>{_('Experiments')}</summary>
        <div className='mt-2 grid gap-3 sm:grid-cols-2'>
          {EXPERIMENT_GROUPS.map((group) => (
            <div key={group.title} className='flex flex-col gap-1'>
              <span className='text-xs font-medium uppercase opacity-60'>{_(group.title)}</span>
              {group.items.map((item) => (
                <button
                  key={item.id}
                  type='button'
                  disabled={busy}
                  className='btn btn-ghost btn-sm eink-bordered h-auto min-h-8 justify-start py-1 text-start font-normal'
                  onClick={() => void handleExperiment(item.id)}
                >
                  {_(item.label)}
                </button>
              ))}
            </div>
          ))}
          <div className='flex flex-col gap-1 sm:col-span-2'>
            <span className='text-xs font-medium uppercase opacity-60'>{_('My Experiments')}</span>
            <div className='flex gap-2'>
              <input
                className='input input-sm eink-bordered min-w-0 flex-1'
                value={wordsDraft}
                placeholder={_('Words to remove, separated by commas')}
                aria-label={_('Words to remove')}
                onChange={(e) => setWordsDraft(e.target.value)}
              />
              <button
                type='button'
                className='btn btn-sm btn-ghost eink-bordered'
                onClick={handleCustom}
              >
                {_('Take Out')}
              </button>
            </div>
          </div>
        </div>
      </details>

      {atelier.versions.length > 0 && (
        <details className='eink-bordered rounded-lg px-3 py-2'>
          <summary className='cursor-pointer text-sm font-medium'>
            {_('Versions')} ({atelier.versions.length})
          </summary>
          <ul className='mt-2 flex max-h-40 flex-col gap-1 overflow-y-auto'>
            {atelier.versions
              .slice()
              .reverse()
              .map((v) => (
                <li key={v.id} className='flex items-center gap-2 text-sm'>
                  <span className='min-w-0 flex-1 truncate'>
                    {new Date(v.createdAt).toLocaleString()} — {v.text.slice(0, 80)}
                  </span>
                  <button
                    type='button'
                    className='btn btn-ghost btn-xs eink-bordered'
                    onClick={() => replace(v.text)}
                  >
                    {_('Restore')}
                  </button>
                </li>
              ))}
          </ul>
        </details>
      )}

      <div className='flex flex-wrap items-center gap-2'>
        <button
          type='button'
          className='btn btn-ghost btn-sm'
          disabled={!past.length}
          onClick={handleUndo}
        >
          {_('Undo')}
        </button>
        <button
          type='button'
          className='btn btn-ghost btn-sm'
          disabled={!future.length}
          onClick={handleRedo}
        >
          {_('Redo')}
        </button>
        <button
          type='button'
          className='btn btn-ghost btn-sm'
          onClick={() => replace(atelier.original, _('Back to the original.'))}
        >
          {_('Restore Original')}
        </button>
        <button
          type='button'
          className='btn btn-ghost btn-sm'
          onClick={() => replace(keepBeginning(text), _('Kept the first 300 words or so.'))}
        >
          {_('Keep the Beginning')}
        </button>
        <span className='flex-1' />
        <button
          type='button'
          className='btn btn-ghost btn-sm eink-bordered'
          onClick={() => void handleCopy()}
        >
          {_('Copy')}
        </button>
        <button
          type='button'
          className='btn btn-contrast btn-sm'
          onClick={() => void handleSaveVersion()}
        >
          {_('Save Version')}
        </button>
      </div>
    </Dialog>
  );
};

export default AtelierDialog;
