'use client';

import { useMemo, useState } from 'react';
import {
  FolderInput,
  FolderOutput,
  Trash2,
  RotateCcw,
  Download,
  Eye,
  Search,
  CheckCircle2,
  AlertCircle,
  Clock,
} from 'lucide-react';
import {
  clearJobs,
  purgeLibraryFile,
  restoreLibraryFile,
  softDeleteLibraryFile,
  type JobRecord,
  type LibraryFileRecord,
} from '@/lib/cache/offline-db';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { DropdownActions, Modal } from '@/components/ui/Overlays';

interface LibraryActivityViewProps {
  files: LibraryFileRecord[];
  jobs: JobRecord[];
  initialTab?: 'files' | 'jobs';
  onDataChanged: () => Promise<void>;
}

export function LibraryActivityView({
  files,
  jobs,
  initialTab = 'files',
  onDataChanged,
}: LibraryActivityViewProps) {
  const { t, dateLocale } = useI18n();
  const [section, setSection] = useState<'files' | 'jobs'>(initialTab);
  const [rootFilter, setRootFilter] = useState<'all' | 'input' | 'output' | 'trash'>('all');
  const [query, setQuery] = useState('');
  const [confirmClearJobs, setConfirmClearJobs] = useState(false);
  const [previewFile, setPreviewFile] = useState<{
    record: LibraryFileRecord;
    url?: string;
    text?: string;
  } | null>(null);

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files.filter((f) => {
      if (rootFilter === 'trash') {
        if (!f.deletedAt) return false;
      } else {
        if (f.deletedAt) return false;
        if (rootFilter !== 'all' && f.root !== rootFilter) return false;
      }
      if (!q) return true;
      return f.name.toLowerCase().includes(q) || f.folder.toLowerCase().includes(q);
    });
  }, [files, rootFilter, query]);

  const handleDownload = (f: LibraryFileRecord) => {
    const url = URL.createObjectURL(f.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = f.name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const handleOpenPreview = async (f: LibraryFileRecord) => {
    if (f.mime.startsWith('image/') || f.mime === 'application/pdf') {
      const url = URL.createObjectURL(f.blob);
      setPreviewFile({ record: f, url });
    } else if (
      f.mime.startsWith('text/') ||
      f.mime.includes('json') ||
      f.mime.includes('xml') ||
      ['md', 'html', 'csv', 'txt', 'json', 'xml'].includes(f.format)
    ) {
      const text = await f.blob.text();
      setPreviewFile({ record: f, text });
    } else {
      handleDownload(f);
    }
  };

  const closePreview = () => {
    if (previewFile?.url) URL.revokeObjectURL(previewFile.url);
    setPreviewFile(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {t.library.title}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t.library.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 p-1 w-fit">
          <button
            type="button"
            onClick={() => setSection('files')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              section === 'files'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.library.tabFiles} ({files.filter((f) => !f.deletedAt).length})
          </button>
          <button
            type="button"
            onClick={() => setSection('jobs')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              section === 'jobs'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.library.tabJobs} ({jobs.length})
          </button>
        </div>
      </div>

      {section === 'files' ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-1 rounded-xl bg-slate-200/60 dark:bg-slate-800/70 p-1 w-fit">
              {(
                [
                  { id: 'all', label: t.library.filterAll },
                  { id: 'input', label: t.library.filterInput },
                  { id: 'output', label: t.library.filterOutput },
                  { id: 'trash', label: t.library.filterTrash },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRootFilter(r.id)}
                  className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                    rootFilter === r.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.library.searchPlaceholder}
                className="w-full rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/80 py-2 pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="glass-surface rounded-2xl overflow-hidden">
            {filteredFiles.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                {rootFilter === 'trash' ? t.library.trashEmpty : t.library.folderEmpty}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-100/60 dark:bg-slate-900/70 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">{t.library.colName}</th>
                      <th className="px-4 py-3 font-medium">{t.library.colFolder}</th>
                      <th className="px-4 py-3 font-medium text-right">{t.library.colSize}</th>
                      <th className="px-4 py-3 font-medium text-right">{t.library.colTime}</th>
                      <th className="px-4 py-3 font-medium text-right">{t.library.colActions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                    {filteredFiles.map((f) => (
                      <tr key={f.id} className="hover:bg-slate-100/60 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100 max-w-xs truncate">
                          <button
                            type="button"
                            onClick={() => handleOpenPreview(f)}
                            className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors text-left truncate max-w-full"
                          >
                            {f.name}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1.5">
                            {f.root === 'input' ? (
                              <FolderInput className="h-3.5 w-3.5 text-slate-400" />
                            ) : (
                              <FolderOutput className="h-3.5 w-3.5 text-blue-500" />
                            )}
                            {f.root} / {f.folder}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono-tabular text-slate-600 dark:text-slate-400">
                          {(f.size / 1024).toFixed(1)} KB
                        </td>
                        <td className="px-4 py-3 text-right font-mono-tabular text-slate-500 dark:text-slate-400">
                          {new Date(f.createdAt).toLocaleString(dateLocale, {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <DropdownActions
                            items={
                              !f.deletedAt
                                ? [
                                    {
                                      id: 'preview',
                                      label: t.common.preview,
                                      icon: Eye,
                                      onClick: () => handleOpenPreview(f),
                                    },
                                    {
                                      id: 'download',
                                      label: t.common.download,
                                      icon: Download,
                                      onClick: () => handleDownload(f),
                                    },
                                    {
                                      id: 'trash',
                                      label: t.library.moveToTrash,
                                      icon: Trash2,
                                      danger: true,
                                      onClick: async () => {
                                        await softDeleteLibraryFile(f.id);
                                        await onDataChanged();
                                      },
                                    },
                                  ]
                                : [
                                    {
                                      id: 'restore',
                                      label: t.common.restore,
                                      icon: RotateCcw,
                                      onClick: async () => {
                                        await restoreLibraryFile(f.id);
                                        await onDataChanged();
                                      },
                                    },
                                    {
                                      id: 'purge',
                                      label: t.common.deleteForever,
                                      icon: Trash2,
                                      danger: true,
                                      onClick: async () => {
                                        await purgeLibraryFile(f.id);
                                        await onDataChanged();
                                      },
                                    },
                                  ]
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="glass-surface rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 px-4 py-3">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              {t.library.execHistory} ({jobs.length} {t.library.tasks})
            </span>
            {jobs.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearJobs(true)}
                className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
              >
                {t.library.clearLogs}
              </button>
            )}
          </div>
          {jobs.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.library.noJobs}
            </div>
          ) : (
            <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
              {jobs.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {job.label}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {job.runtime === 'browser'
                        ? t.library.runtimeBrowser
                        : t.library.runtimeServer}{' '}
                      · {job.inputSummary}
                      {job.outputSummary ? ` → ${job.outputSummary}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs shrink-0">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                      {job.status === 'completed' ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />{' '}
                          {t.library.statusCompleted}
                        </>
                      ) : job.status === 'failed' ? (
                        <>
                          <AlertCircle className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />{' '}
                          {t.library.statusFailed}
                        </>
                      ) : (
                        <>
                          <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />{' '}
                          {t.library.statusRunning}
                        </>
                      )}
                    </span>
                    <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                      {new Date(job.createdAt).toLocaleString(dateLocale)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Unified Glass Modal for In-App File Preview */}
      <Modal
        open={previewFile !== null}
        onClose={closePreview}
        title={previewFile?.record.name || ''}
        subtitle={
          previewFile
            ? `${previewFile.record.mime} · ${(previewFile.record.size / 1024).toFixed(1)} KB`
            : undefined
        }
        maxWidthClass="max-w-3xl"
        footer={
          previewFile ? (
            <>
              <button
                type="button"
                onClick={closePreview}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                {t.common.close}
              </button>
              <button
                type="button"
                onClick={() => handleDownload(previewFile.record)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t.common.download}</span>
              </button>
            </>
          ) : undefined
        }
      >
        {previewFile && (
          <div className="rounded-xl bg-slate-100/70 dark:bg-slate-950/70 p-4">
            {previewFile.url && previewFile.record.mime.startsWith('image/') && (
              <img
                src={previewFile.url}
                alt={previewFile.record.name}
                className="mx-auto max-h-[60vh] object-contain bg-checkerboard rounded-lg"
                referrerPolicy="no-referrer"
              />
            )}
            {previewFile.url && previewFile.record.mime === 'application/pdf' && (
              <iframe
                src={previewFile.url}
                title={previewFile.record.name}
                className="h-[60vh] w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
              />
            )}
            {previewFile.text !== undefined && (
              <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-lg bg-white dark:bg-slate-900 p-4 text-xs font-mono text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800">
                {previewFile.text}
              </pre>
            )}
          </div>
        )}
      </Modal>

      {/* Confirm Clear Logs Modal */}
      <Modal
        open={confirmClearJobs}
        onClose={() => setConfirmClearJobs(false)}
        title={t.library.clearLogsTitle}
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmClearJobs(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={async () => {
                setConfirmClearJobs(false);
                await clearJobs();
                await onDataChanged();
              }}
              className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
            >
              {t.common.confirm}
            </button>
          </>
        }
      >
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {t.library.clearLogsBody}
        </p>
      </Modal>
    </div>
  );
}
