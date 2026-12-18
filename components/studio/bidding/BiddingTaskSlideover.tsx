'use client';

import { useState } from 'react';
import {
  Clock,
  ExternalLink,
  FileDiff,
  FilePlus2,
  FileSignature,
  FileText,
  FolderArchive,
  Link2,
  Paperclip,
  Plus,
  Sparkles,
  Stamp,
  Trash2,
} from 'lucide-react';
import { Slideover } from '@/components/ui/Overlays';
import { CompactButton } from '@/components/ui/BasePage';
import { TextArea, TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import type { LibraryFileRecord, StoredDoc } from '@/lib/cache/offline-db';
import {
  BIDDING_ROLE_META,
  BIDDING_TASK_STATUS_META,
} from '@/shared/bidding/master-data';
import {
  getTaskDeliverableForPackage,
  type BiddingAttachment,
  type BiddingProject,
  type BiddingTask,
  type BiddingTaskStatus,
} from '@/shared/bidding/schema';

interface BiddingTaskSlideoverProps {
  open: boolean;
  onClose: () => void;
  project: BiddingProject;
  task: BiddingTask | null;
  stageName: string;
  libraryFiles: LibraryFileRecord[];
  docs: StoredDoc[];
  isEn: boolean;
  onUpdateTask: (patch: Partial<BiddingTask>) => Promise<void>;
  onCreateDraftDoc: (task: BiddingTask) => Promise<void>;
  onOpenLinkedContracts: () => Promise<void>;
  onOpenCompare: () => void;
  onOpenAiReview: (task: BiddingTask) => void;
  onOpenDocInEditor: (docId: string) => void;
  onOpenLibrary: () => void;
  onOpenAttachmentInViewer?: (att: BiddingAttachment) => Promise<void>;
  onOpenPdfSigner?: () => void;
}

export function BiddingTaskSlideover({
  open,
  onClose,
  project,
  task,
  stageName,
  libraryFiles,
  docs,
  isEn,
  onUpdateTask,
  onCreateDraftDoc,
  onOpenLinkedContracts,
  onOpenCompare,
  onOpenAiReview,
  onOpenDocInEditor,
  onOpenLibrary,
  onOpenAttachmentInViewer,
  onOpenPdfSigner,
}: BiddingTaskSlideoverProps) {
  const [selectedLibraryId, setSelectedLibraryId] = useState('');
  const [selectedDocId, setSelectedDocId] = useState('');
  const [extLinkName, setExtLinkName] = useState('');
  const [extLinkUrl, setExtLinkUrl] = useState('');
  const [creatingDoc, setCreatingDoc] = useState(false);

  if (!task) {
    return (
      <Slideover open={open} onClose={onClose} title="">
        <div />
      </Slideover>
    );
  }

  const deliverableText = getTaskDeliverableForPackage(task, project.packageType);
  const roleLabel = isEn
    ? BIDDING_ROLE_META[task.role].labelEn
    : BIDDING_ROLE_META[task.role].labelVi;

  const handleAttachLibraryFile = async () => {
    const found = libraryFiles.find((f) => f.id === selectedLibraryId);
    if (!found) return;
    const item: BiddingAttachment = {
      id: `att-${Date.now()}`,
      source: 'library',
      name: found.name,
      refId: found.id,
      mime: found.mime,
      addedAt: new Date().toISOString(),
    };
    await onUpdateTask({ attachments: [...task.attachments, item] });
    setSelectedLibraryId('');
  };

  const handleAttachStoredDoc = async () => {
    const found = docs.find((d) => d.id === selectedDocId);
    if (!found) return;
    const item: BiddingAttachment = {
      id: `att-${Date.now()}`,
      source: 'doc',
      name: found.title,
      refId: found.id,
      addedAt: new Date().toISOString(),
    };
    await onUpdateTask({ attachments: [...task.attachments, item] });
    setSelectedDocId('');
  };

  const handleAddExternalRef = async () => {
    const cleanName = extLinkName.trim();
    if (!cleanName) return;
    const item: BiddingAttachment = {
      id: `att-${Date.now()}`,
      source: 'external',
      name: cleanName,
      url: extLinkUrl.trim() || undefined,
      addedAt: new Date().toISOString(),
    };
    await onUpdateTask({ attachments: [...task.attachments, item] });
    setExtLinkName('');
    setExtLinkUrl('');
  };

  const handleRemoveAttachment = async (attId: string) => {
    await onUpdateTask({
      attachments: task.attachments.filter((a) => a.id !== attId),
    });
  };

  return (
    <Slideover
      open={open}
      onClose={onClose}
      widthClass="sm:max-w-xl"
      title={`${task.id} · ${task.title}`}
      subtitle={`${stageName} · ${roleLabel}`}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {task.templatePresetKey && (
              <CompactButton
                type="button"
                variant="primary"
                size="sm"
                disabled={creatingDoc}
                onClick={async () => {
                  setCreatingDoc(true);
                  try {
                    await onCreateDraftDoc(task);
                  } finally {
                    setCreatingDoc(false);
                  }
                }}
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                <span>
                  {creatingDoc
                    ? isEn
                      ? 'Creating...'
                      : 'Đang tạo...'
                    : isEn
                    ? 'Draft Document'
                    : 'Soạn văn bản mẫu'}
                </span>
              </CompactButton>
            )}
            {task.actionHint === 'contract-studio' && (
              <CompactButton
                type="button"
                variant="primary"
                size="sm"
                onClick={() => void onOpenLinkedContracts()}
              >
                <FileSignature className="h-3.5 w-3.5" />
                <span>
                  {project.linkedContractCaseId
                    ? isEn
                      ? 'Open Contract Dossier'
                      : 'Mở bộ Hợp đồng'
                    : isEn
                    ? 'Create Contract Dossier'
                    : 'Tạo bộ Hợp đồng'}
                </span>
              </CompactButton>
            )}
            {task.actionHint === 'compare-diff' && (
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={onOpenCompare}
              >
                <FileDiff className="h-3.5 w-3.5" />
                <span>{isEn ? 'Compare Drafts' : 'So sánh bản thảo'}</span>
              </CompactButton>
            )}
            {task.actionHint === 'pdf-sign' && onOpenPdfSigner && (
              <CompactButton
                type="button"
                variant="primary"
                size="sm"
                onClick={onOpenPdfSigner}
              >
                <Stamp className="h-3.5 w-3.5" />
                <span>{isEn ? 'Sign Guarantee PDF' : 'Mở trình Ký số PDF'}</span>
              </CompactButton>
            )}
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onOpenAiReview(task)}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{isEn ? 'AI Check' : 'AI rà soát'}</span>
            </CompactButton>
          </div>
          <CompactButton type="button" variant="ghost" size="sm" onClick={onClose}>
            <span>{isEn ? 'Close' : 'Đóng'}</span>
          </CompactButton>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Deliverable & Statutory SLA */}
        <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-900/40 p-3 space-y-2">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isEn ? 'Required Deliverable' : 'Hồ sơ đầu ra bắt buộc'}
          </div>
          <p className="text-xs text-slate-900 dark:text-slate-100 leading-relaxed">
            {deliverableText}
          </p>
          {task.description && (
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed border-t border-slate-200/60 dark:border-white/[0.05] pt-2">
              {task.description}
            </p>
          )}
          {task.slaRule && (
            <div className="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-300 pt-1">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>{task.slaRule}</span>
            </div>
          )}
        </div>

        {/* Status, Due Date, Assignee */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
              {isEn ? 'Task Status' : 'Trạng thái công việc'}
            </label>
            <AppSelect
              value={task.status}
              onValueChange={(v) => void onUpdateTask({ status: v as BiddingTaskStatus })}
            >
              {Object.values(BIDDING_TASK_STATUS_META).map((s) => (
                <option key={s.code} value={s.code}>
                  {isEn ? s.labelEn : s.labelVi}
                </option>
              ))}
            </AppSelect>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
              {isEn ? 'Due Date' : 'Hạn hoàn thành'}
            </label>
            <input
              type="date"
              value={task.dueDate || ''}
              onChange={(e) => void onUpdateTask({ dueDate: e.target.value || undefined })}
              className="h-8 w-full rounded-md border border-slate-200/90 dark:border-white/[0.08] bg-white/85 dark:bg-slate-950/75 px-2.5 text-xs font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>

          <TextInput
            label={isEn ? 'Assignee' : 'Người phụ trách'}
            value={task.assignee || ''}
            maxLength={120}
            onChange={(e) => void onUpdateTask({ assignee: e.target.value })}
            placeholder={isEn ? 'Full name / Role' : 'VD: Nguyễn Văn A (Tổ CG)'}
          />
        </div>

        {/* Notes */}
        <TextArea
          label={isEn ? 'Implementation Notes' : 'Ghi chú xử lý / Điểm cần lưu ý'}
          value={task.notes || ''}
          maxLength={2000}
          rows={3}
          onChange={(e) => void onUpdateTask({ notes: e.target.value })}
          placeholder={
            isEn
              ? 'Track clarification dates, e-GP receipt IDs, bank guarantee numbers...'
              : 'Ghi chú mã biên nhận e-GP, số thư bảo lãnh, nội dung cần giải trình...'
          }
        />

        {/* Attachments linked from TM Document Library / Editor / e-GP */}
        <div className="border-t border-slate-200/70 dark:border-white/[0.06] pt-3 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-200">
              <Paperclip className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>
                {isEn
                  ? `Linked Documents (${task.attachments.length})`
                  : `Hồ sơ & Tệp đính kèm (${task.attachments.length})`}
              </span>
            </span>
          </div>

          {task.attachments.length === 0 ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn
                ? 'No documents attached yet. Link a file from Library, an Editor draft, or an e-GP link below.'
                : 'Chưa có tài liệu đính kèm. Bạn có thể gắn file từ Thư viện, văn bản đã soạn hoặc đường dẫn e-GP bên dưới.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06] rounded-lg border border-slate-200/80 dark:border-white/[0.07]">
              {task.attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {att.source === 'doc' ? (
                      <FileText className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    ) : att.source === 'library' ? (
                      <FolderArchive className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                    )}
                    <span className="truncate text-slate-800 dark:text-slate-200">
                      {att.name}
                    </span>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {att.source === 'doc'
                        ? 'Editor'
                        : att.source === 'library'
                        ? isEn
                          ? 'Library'
                          : 'Thư viện'
                        : 'e-GP / URL'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {att.source === 'doc' && att.refId && (
                      <>
                        <CompactButton
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => onOpenDocInEditor(att.refId!)}
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>{isEn ? 'Editor' : 'Sửa'}</span>
                        </CompactButton>
                        {onOpenAttachmentInViewer && (
                          <CompactButton
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => void onOpenAttachmentInViewer(att)}
                            title={
                              isEn
                                ? 'Export PDF & Open in Digital Signer (/viewer)'
                                : 'Xuất PDF & mở trình Ký số (/viewer)'
                            }
                          >
                            <Stamp className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                            <span>{isEn ? 'Sign PDF' : 'Ký số'}</span>
                          </CompactButton>
                        )}
                      </>
                    )}
                    {att.source === 'library' && (
                      <>
                        {onOpenAttachmentInViewer && (
                          <CompactButton
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => void onOpenAttachmentInViewer(att)}
                            title={
                              isEn
                                ? 'Open in Viewer & Digital Signer (/viewer)'
                                : 'Mở trong Xem & Ký số (/viewer)'
                            }
                          >
                            <Stamp className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                            <span>{isEn ? 'View / Sign' : 'Xem / Ký số'}</span>
                          </CompactButton>
                        )}
                        <CompactButton
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={onOpenLibrary}
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>{isEn ? 'Library' : 'Thư viện'}</span>
                        </CompactButton>
                      </>
                    )}
                    {att.source === 'external' && att.url && (
                      <a
                        href={att.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-glass-ghost h-6 px-2 text-[11px]"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>{isEn ? 'Link' : 'Mở link'}</span>
                      </a>
                    )}
                    <CompactButton
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => void handleRemoveAttachment(att.id)}
                      aria-label={isEn ? 'Remove attachment' : 'Gỡ đính kèm'}
                    >
                      <Trash2 className="h-3 w-3 text-red-500" />
                    </CompactButton>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Attach from Library */}
          {libraryFiles.length > 0 && (
            <div className="flex items-end gap-2">
              <div className="flex-1 space-y-1">
                <label className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  {isEn ? 'Attach from File Library' : 'Gắn tệp từ Thư viện (/library)'}
                </label>
                <AppSelect value={selectedLibraryId} onValueChange={setSelectedLibraryId}>
                  <option value="">
                    {isEn ? '-- Select library file --' : '-- Chọn tệp trong Thư viện --'}
                  </option>
                  {libraryFiles.slice(0, 40).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.format.toUpperCase()})
                    </option>
                  ))}
                </AppSelect>
              </div>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!selectedLibraryId}
                onClick={() => void handleAttachLibraryFile()}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isEn ? 'Attach' : 'Gắn'}</span>
              </CompactButton>
            </div>
          )}

          {/* Attach from Editor Docs */}
          {docs.length > 0 && (
            <div className="flex items-end gap-2">
              <div className="flex-1 space-y-1">
                <label className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  {isEn ? 'Attach Editor Document' : 'Gắn văn bản đã soạn (/editor)'}
                </label>
                <AppSelect value={selectedDocId} onValueChange={setSelectedDocId}>
                  <option value="">
                    {isEn ? '-- Select document --' : '-- Chọn văn bản trong Editor --'}
                  </option>
                  {docs.slice(0, 40).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
                </AppSelect>
              </div>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!selectedDocId}
                onClick={() => void handleAttachStoredDoc()}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isEn ? 'Attach' : 'Gắn'}</span>
              </CompactButton>
            </div>
          )}

          {/* External reference / e-GP link */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-5 items-end">
            <div className="sm:col-span-2">
              <TextInput
                label={isEn ? 'Document / e-GP Name' : 'Tên hồ sơ / Biên nhận e-GP'}
                value={extLinkName}
                maxLength={120}
                onChange={(e) => setExtLinkName(e.target.value)}
                placeholder={isEn ? 'e.g. e-GP Receipt #...' : 'VD: Biên nhận nộp E-HSDT'}
              />
            </div>
            <div className="sm:col-span-2">
              <TextInput
                label={isEn ? 'URL (optional)' : 'Đường dẫn (tùy chọn)'}
                value={extLinkUrl}
                maxLength={300}
                onChange={(e) => setExtLinkUrl(e.target.value)}
                placeholder="https://muasamcong.mpi.gov.vn/..."
              />
            </div>
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={!extLinkName.trim()}
              onClick={() => void handleAddExternalRef()}
              className="w-full"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isEn ? 'Add' : 'Thêm'}</span>
            </CompactButton>
          </div>
        </div>
      </div>
    </Slideover>
  );
}
