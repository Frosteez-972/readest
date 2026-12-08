import React, { useEffect } from 'react';
import { RiBookOpenLine, RiDeleteBinLine } from 'react-icons/ri';
import { useEnv } from '@/context/EnvContext';
import { useTranslation } from '@/hooks/useTranslation';
import { useBookData } from '@/store/bookDataStore';
import { useReaderStore } from '@/store/readerStore';
import { ateliersToMarkdown, useAtelierStore } from '@/store/atelierStore';
import { makeSafeFilename } from '@/utils/misc';

// The Notebook's Workshops tab: the passages of this book taken to the
// Workshop, to open again, find in the book, delete or export.
const WorkshopView: React.FC<{ bookKey: string | null }> = ({ bookKey }) => {
  const _ = useTranslation();
  const { appService } = useEnv();
  const bookData = useBookData(bookKey);
  const { getView } = useReaderStore();
  const hash = bookData?.book?.hash;
  const ateliers = useAtelierStore((s) => (hash ? s.books[hash]?.ateliers : undefined));
  const { load, openAtelier, removeAtelier } = useAtelierStore.getState();

  useEffect(() => {
    if (hash && appService) void load(appService, hash);
  }, [hash, appService, load]);

  if (!bookKey || !hash || !appService) return null;

  const handleDelete = async (id: string) => {
    if (!(await appService.ask(_('Delete this workshop?')))) return;
    await removeAtelier(appService, hash, id);
  };

  const handleExport = async () => {
    const title = bookData?.book?.title ?? '';
    const md = ateliersToMarkdown(title, ateliers ?? [], {
      workshops: _('Workshops'),
      original: _('Original'),
      mine: _('My Version'),
      version: _('Version'),
    });
    await appService.saveFile(`${makeSafeFilename(title)} - ${_('Workshops')}.md`, md, {
      mimeType: 'text/markdown',
    });
  };

  return (
    <div className='flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3'>
      {!ateliers?.length ? (
        <p className='text-base-content/70 p-2 text-sm'>
          {_('Select a passage and choose Workshop to rewrite it here.')}
        </p>
      ) : (
        <>
          <ul className='flex flex-col gap-2'>
            {ateliers.map((a) => (
              <li
                key={a.id}
                className='eink-bordered bg-base-200/40 flex items-start gap-2 rounded-lg p-2'
              >
                <button
                  type='button'
                  className='min-w-0 flex-1 text-start'
                  onClick={() => openAtelier(bookKey, hash, a.id)}
                >
                  <span className='line-clamp-2 font-serif text-sm'>{a.title}</span>
                  <span className='text-base-content/60 block text-xs'>
                    {[a.chapter, new Date(a.updatedAt).toLocaleDateString()]
                      .filter(Boolean)
                      .join(' · ')}
                    {a.versions.length > 0 && ` · ${_('Versions')} ${a.versions.length}`}
                  </span>
                </button>
                {a.cfi && (
                  <button
                    type='button'
                    className='btn btn-ghost btn-xs'
                    title={_('Go to the passage')}
                    aria-label={_('Go to the passage')}
                    onClick={() => getView(bookKey)?.goTo(a.cfi!)}
                  >
                    <RiBookOpenLine size={14} />
                  </button>
                )}
                <button
                  type='button'
                  className='btn btn-ghost btn-xs'
                  aria-label={_('Delete')}
                  onClick={() => void handleDelete(a.id)}
                >
                  <RiDeleteBinLine size={14} />
                </button>
              </li>
            ))}
          </ul>
          <button
            type='button'
            className='btn btn-ghost btn-sm eink-bordered self-start'
            onClick={() => void handleExport()}
          >
            {_('Export as Markdown')}
          </button>
        </>
      )}
    </div>
  );
};

export default WorkshopView;
