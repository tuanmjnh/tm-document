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
  Archive,
} from 'lucide-react';
import {
  clearJobs,
  deleteJob,
  purgeLibraryFile,
  restoreLibraryFile,
  softDeleteLibraryFile,
  type JobRecord,
  type LibraryFileRecord,
} from '@/lib/cache/offline-db';
import { parseFileToDocModel } from '@/shared/engine/parsers';
import { renderDocModel } from '@/shared/engine/renderers';
import { packageFilesAsZip } from '@/shared/image/image-tools';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { usePageOptions } from '@/lib/storage/page-options';
import { ConfirmModal, DropdownActions, Modal } from '@/components/ui/Overlays';
import { TextInput } from '@/components/ui/FormControls';

interface LibraryPageOptions extends Record<string, unknown> {
  section: 'files' | 'jobs';
  rootFilter: 'all' | 'input' | 'output' | 'trash';
}

function validateLibraryOptions(raw: Record<string, unknown>): Partial<LibraryPageOptions> {
  const out: Partial<LibraryPageOptions> = {};
  if (raw.section === 'files' || raw.section === 'jobs') out.section = raw.section;
  if (
    raw.rootFilter === 'all' ||
    raw.rootFilter === 'input' ||
    raw.rootFilter === 'output' ||
    raw.rootFilter === 'trash'
  ) {
    out.rootFilter = raw.rootFilter;
  }
  return out;
}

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
  const { options: libOpts, setOption: setLibOpt } = usePageOptions<LibraryPageOptions>(
    'library',
    { section: initialTab, rootFilter: 'all' },
    validateLibraryOptions
  );
  const section = libOpts.section;
  const setSection = (next: 'files' | 'jobs') => setLibOpt('section', next);
  const rootFilter = libOpts.rootFilter;
  const setRootFilter = (next: 'all' | 'input' | 'output' | 'trash') => setLibOpt('rootFilter', next);
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busyBatch, setBusyBatch] = useState(false);

  const [confirmClearJobs, setConfirmClearJobs] = useState(false);
  const [deleteJobTarget, setDeleteJobTarget] = useState<JobRecord | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<LibraryFileRecord | null>(null);
  const [confirmPurgeSelected, setConfirmPurgeSelected] = useState(false);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);

  const [previewFile, setPreviewFile] = useState<{
    record: LibraryFileRecord;
    url?: string;
    text?: string;
    html?: string;
  } | null>(null);

  const trashFiles = useMemo(() => files.filter((f) => Boolean(f.deletedAt)), [files]);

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

  const visibleSelectedIds = useMemo(() => {
    const visibleSet = new Set(filteredFiles.map((f) => f.id));
    return selectedIds.filter((id) => visibleSet.has(id));
  }, [filteredFiles, selectedIds]);

  const allVisibleSelected =
    filteredFiles.length > 0 && visibleSelectedIds.length === filteredFiles.length;

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredFiles.map((f) => f.id));
    }
  };

  const handleDownload = (f: LibraryFileRecord) => {
    const url = URL.createObjectURL(f.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = f.name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const handleBatchDownloadZip = async () => {
    if (visibleSelectedIds.length === 0) return;
    setBusyBatch(true);
    try {
      const selectedRecords = filteredFiles.filter((f) => visibleSelectedIds.includes(f.id));
      const zipBlob = await packageFilesAsZip(
        selectedRecords.map((r) => ({ filename: r.name, blob: r.blob }))
      );
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tm-document-library-${selectedRecords.length}-files.zip`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    } finally {
      setBusyBatch(false);
    }
  };

  const handleBatchSoftDelete = async () => {
    if (visibleSelectedIds.length === 0) return;
    setBusyBatch(true);
    try {
      for (const id of visibleSelectedIds) {
        await softDeleteLibraryFile(id);
      }
      setSelectedIds([]);
      await onDataChanged();
    } finally {
      setBusyBatch(false);
    }
  };

  const handleBatchRestore = async () => {
    if (visibleSelectedIds.length === 0) return;
    setBusyBatch(true);
    try {
      for (const id of visibleSelectedIds) {
        await restoreLibraryFile(id);
      }
      setSelectedIds([]);
      await onDataChanged();
    } finally {
      setBusyBatch(false);
    }
  };

  const handleOpenPreview = async (f: LibraryFileRecord) => {
    const blob = f.blob instanceof Blob ? f.blob : new Blob([f.blob], { type: f.mime });
    const lowerName = f.name.toLowerCase();
    const isPdf = f.mime === 'application/pdf' || f.format === 'pdf' || lowerName.endsWith('.pdf');
    const isImage =
      f.mime.startsWith('image/') ||
      ['png', 'jpeg', 'jpg', 'webp', 'svg'].includes(f.format);
    const isDocx = f.format === 'docx' || lowerName.endsWith('.docx');
    const isXlsx = f.format === 'xlsx' || lowerName.endsWith('.xlsx');
    const isHtml = f.format === 'html' || f.mime === 'text/html' || lowerName.endsWith('.html');

    if (isImage || isPdf) {
      const url = URL.createObjectURL(blob);
      setPreviewFile({ record: f, url });
    } else if (isDocx || isXlsx) {
      try {
        const fileObj = new File([blob], f.name, { type: f.mime });
        const model = await parseFileToDocModel(fileObj, isXlsx ? 'xlsx' : 'docx', {
          layout: 'smart',
        });
        const rendered = await renderDocModel(model, 'html');
        setPreviewFile({ record: f, html: rendered.previewText || '' });
      } catch {
        handleDownload(f);
      }
    } else if (isHtml) {
      const html = await blob.text();
      setPreviewFile({ record: f, html });
    } else if (
      f.mime.startsWith('text/') ||
      f.mime.includes('json') ||
      f.mime.includes('xml') ||
      ['md', 'csv', 'txt', 'json', 'xml'].includes(f.format)
    ) {
      const text = await blob.text();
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
    <div className="flex-1 min-h-0 flex flex-col gap-4">
      <div className="shrink-0 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100">
            {t.library.title}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t.library.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70 p-1 w-fit">
          <button
            type="button"
            onClick={() => setSection('files')}
            className={`rounded-md px-3 py-1.5 text-xs font-normal transition-colors ${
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
            className={`rounded-md px-3 py-1.5 text-xs font-normal transition-colors ${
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
        <div className="flex-1 min-h-0 flex flex-col gap-3">
          <div className="shrink-0 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-1 rounded-lg bg-slate-200/60 dark:bg-slate-800/70 p-1 w-fit">
                {(
                  [
                    { id: 'all', label: t.library.filterAll },
                    { id: 'input', label: t.library.filterInput },
                    { id: 'output', label: t.library.filterOutput },
                    {
                      id: 'trash',
                      label:
                        trashFiles.length > 0
                          ? `${t.library.filterTrash} (${trashFiles.length})`
                          : t.library.filterTrash,
                    },
                  ] as const
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setRootFilter(r.id);
                      setSelectedIds([]);
                    }}
                    className={`rounded-md px-3 py-1 text-xs font-normal transition-colors ${
                      rootFilter === r.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>

              {rootFilter === 'trash' && trashFiles.length > 0 && (
                <button
                  type="button"
                  disabled={busyBatch}
                  onClick={() => setConfirmEmptyTrash(true)}
                  className="btn-glass-danger h-8 px-2.5 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t.library.emptyTrashBtn}</span>
                </button>
              )}
            </div>

            <TextInput
              type="search"
              value={query}
              maxLength={80}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.library.searchPlaceholder}
              leftIcon={<Search className="h-3.5 w-3.5" />}
              containerClassName="w-full sm:w-68"
            />
          </div>

          {visibleSelectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200/80 dark:border-blue-800/60 bg-blue-50/75 dark:bg-blue-950/35 px-3.5 py-2 text-xs">
              <span className="font-mono-tabular text-blue-800 dark:text-blue-200">
                {t.library.selectedCount.replace('{count}', String(visibleSelectedIds.length))}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {rootFilter !== 'trash' ? (
                  <>
                    <button
                      type="button"
                      disabled={busyBatch}
                      onClick={handleBatchDownloadZip}
                      className="btn-glass-primary h-7 px-2.5 disabled:opacity-50"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>
                        {t.library.downloadSelectedZip.replace(
                          '{count}',
                          String(visibleSelectedIds.length)
                        )}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={busyBatch}
                      onClick={handleBatchSoftDelete}
                      className="btn-glass-danger h-7 px-2.5 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t.library.deleteSelected}</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busyBatch}
                      onClick={handleBatchRestore}
                      className="btn-glass-primary h-7 px-2.5 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{t.library.restoreSelected}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyBatch}
                      onClick={() => setConfirmPurgeSelected(true)}
                      className="btn-glass-danger h-7 px-2.5 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t.common.deleteForever}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="glass-surface rounded-xl flex-1 min-h-0 flex flex-col overflow-hidden">
            {filteredFiles.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                {rootFilter === 'trash' ? t.library.trashEmpty : t.library.folderEmpty}
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-auto max-h-[calc(100dvh-18rem)]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 z-10 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-100/90 dark:bg-slate-900/95 backdrop-blur-sm text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="w-10 px-3 py-3 align-middle">
                        <input
                          type="checkbox"
                          checked={allVisibleSelected}
                          onChange={toggleSelectAll}
                          aria-label={t.library.selectAll}
                          className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700 accent-blue-600 cursor-pointer"
                        />
                      </th>
                      <th className="px-3 py-3 font-medium align-middle">{t.library.colName}</th>
                      <th className="w-44 px-4 py-3 font-medium align-middle whitespace-nowrap">{t.library.colFolder}</th>
                      <th className="w-28 px-4 py-3 font-medium text-right align-middle whitespace-nowrap">{t.library.colSize}</th>
                      <th className="w-36 px-4 py-3 font-medium text-right align-middle whitespace-nowrap">{t.library.colTime}</th>
                      <th className="w-24 px-4 py-3 font-medium text-center align-middle whitespace-nowrap">{t.library.colActions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                    {filteredFiles.map((f) => {
                      const isChecked = visibleSelectedIds.includes(f.id);
                      return (
                        <tr
                          key={f.id}
                          className={`transition-colors ${
                            isChecked
                              ? 'bg-blue-50/60 dark:bg-blue-950/25'
                              : 'hover:bg-slate-100/60 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="w-10 px-3 py-3 align-middle">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSelectOne(f.id)}
                              aria-label={f.name}
                              className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700 accent-blue-600 cursor-pointer"
                            />
                          </td>
                          <td className="px-3 py-3 font-medium text-slate-900 dark:text-slate-100 max-w-xs truncate align-middle">
                            <button
                              type="button"
                              onClick={() => handleOpenPreview(f)}
                              className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors text-left truncate max-w-full"
                            >
                              {f.name}
                            </button>
                          </td>
                          <td className="w-44 px-4 py-3 text-slate-600 dark:text-slate-400 align-middle whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              {f.root === 'input' ? (
                                <FolderInput className="h-3.5 w-3.5 text-slate-400" />
                              ) : (
                                <FolderOutput className="h-3.5 w-3.5 text-blue-500" />
                              )}
                              {f.root} / {f.folder}
                            </span>
                          </td>
                          <td className="w-28 px-4 py-3 text-right font-mono-tabular text-slate-600 dark:text-slate-400 align-middle whitespace-nowrap">
                            {(f.size / 1024).toFixed(1)} KB
                          </td>
                          <td className="w-36 px-4 py-3 text-right font-mono-tabular text-slate-500 dark:text-slate-400 align-middle whitespace-nowrap">
                            {new Date(f.createdAt).toLocaleString(dateLocale, {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="w-24 px-4 py-3 text-center align-middle whitespace-nowrap">
                            <div className="inline-flex items-center justify-center">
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
                                          setSelectedIds((prev) => prev.filter((x) => x !== f.id));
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
                                          setSelectedIds((prev) => prev.filter((x) => x !== f.id));
                                          await onDataChanged();
                                        },
                                      },
                                      {
                                        id: 'purge',
                                        label: t.common.deleteForever,
                                        icon: Trash2,
                                        danger: true,
                                        onClick: () => setPurgeTarget(f),
                                      },
                                    ]
                              }
                            />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="glass-surface rounded-xl flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="shrink-0 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 px-4 py-3">
            <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
              {t.library.execHistory} ({jobs.length} {t.library.tasks})
            </span>
            {jobs.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearJobs(true)}
                className="btn-glass-danger h-7 px-2.5"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t.library.clearLogs}</span>
              </button>
            )}
          </div>
          {jobs.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.library.noJobs}
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto max-h-[calc(100dvh-16rem)] divide-y divide-slate-200/60 dark:divide-slate-800/70">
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
                  <div className="flex items-center gap-2.5 text-xs shrink-0">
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
                    <DropdownActions
                      label={`${t.common.actions} ${job.label}`}
                      items={[
                        ...(job.artifactFileId
                          ? (() => {
                              const linkedFile = files.find((f) => f.id === job.artifactFileId);
                              if (!linkedFile) return [];
                              return [
                                {
                                  id: 'preview-artifact',
                                  label: t.common.preview,
                                  icon: Eye,
                                  onClick: () => handleOpenPreview(linkedFile),
                                },
                                {
                                  id: 'download-artifact',
                                  label: t.common.download,
                                  icon: Download,
                                  onClick: () => handleDownload(linkedFile),
                                },
                              ];
                            })()
                          : []),
                        {
                          id: 'delete-job',
                          label: t.common.delete,
                          icon: Trash2,
                          danger: true,
                          onClick: () => setDeleteJobTarget(job),
                        },
                      ]}
                    />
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
                className="btn-glass h-8 px-3"
              >
                {t.common.close}
              </button>
              <button
                type="button"
                onClick={() => handleDownload(previewFile.record)}
                className="btn-glass-primary h-8 px-3"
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
            {previewFile.html !== undefined && (
              <iframe
                srcDoc={previewFile.html}
                sandbox=""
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

      {/* Confirm Permanent Delete Single File */}
      <ConfirmModal
        open={purgeTarget !== null}
        onClose={() => setPurgeTarget(null)}
        variant="danger"
        title={t.library.purgeConfirmTitle}
        description={t.library.purgeConfirmBody.replace('{name}', purgeTarget?.name || '')}
        confirmLabel={t.common.deleteForever}
        cancelLabel={t.common.cancel}
        onConfirm={async () => {
          if (!purgeTarget) return;
          const id = purgeTarget.id;
          setPurgeTarget(null);
          await purgeLibraryFile(id);
          setSelectedIds((prev) => prev.filter((x) => x !== id));
          await onDataChanged();
        }}
      />

      {/* Confirm Permanent Delete Selected Files */}
      <ConfirmModal
        open={confirmPurgeSelected}
        onClose={() => setConfirmPurgeSelected(false)}
        variant="danger"
        title={t.library.purgeMultiTitle.replace('{count}', String(visibleSelectedIds.length))}
        description={t.library.purgeMultiBody}
        confirmLabel={t.common.deleteForever}
        cancelLabel={t.common.cancel}
        onConfirm={async () => {
          setConfirmPurgeSelected(false);
          for (const id of visibleSelectedIds) {
            await purgeLibraryFile(id);
          }
          setSelectedIds([]);
          await onDataChanged();
        }}
      />

      {/* Confirm Empty Trash */}
      <ConfirmModal
        open={confirmEmptyTrash}
        onClose={() => setConfirmEmptyTrash(false)}
        variant="danger"
        title={t.library.emptyTrashTitle}
        description={t.library.emptyTrashBody.replace('{count}', String(trashFiles.length))}
        confirmLabel={t.library.emptyTrashBtn}
        cancelLabel={t.common.cancel}
        onConfirm={async () => {
          setConfirmEmptyTrash(false);
          for (const f of trashFiles) {
            await purgeLibraryFile(f.id);
          }
          setSelectedIds([]);
          await onDataChanged();
        }}
      />

      {/* Confirm Delete Single Job History Modal */}
      <ConfirmModal
        open={deleteJobTarget !== null}
        onClose={() => setDeleteJobTarget(null)}
        variant="danger"
        title={t.library.clearLogsTitle}
        description={`${deleteJobTarget?.label || ''} — ${deleteJobTarget?.inputSummary || ''}`}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        onConfirm={async () => {
          if (!deleteJobTarget) return;
          const id = deleteJobTarget.id;
          setDeleteJobTarget(null);
          await deleteJob(id);
          await onDataChanged();
        }}
      />

      {/* Confirm Clear Logs Modal */}
      <ConfirmModal
        open={confirmClearJobs}
        onClose={() => setConfirmClearJobs(false)}
        variant="danger"
        title={t.library.clearLogsTitle}
        description={t.library.clearLogsBody}
        confirmLabel={t.common.confirm}
        cancelLabel={t.common.cancel}
        onConfirm={async () => {
          setConfirmClearJobs(false);
          await clearJobs();
          await onDataChanged();
        }}
      />
    </div>
  );
}
