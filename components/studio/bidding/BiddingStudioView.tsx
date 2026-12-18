'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Archive,
  BellRing,
  BookOpen,
  Building2,
  Calculator,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cloud,
  Download,
  Edit3,
  FilePlus2,
  FileSignature,
  FileSpreadsheet,
  FolderArchive,
  GitBranch,
  History,
  Layers,
  Loader2,
  Paperclip,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Users,
  Wand2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { useFirebaseAuth } from '@/components/auth/FirebaseAuthProvider';
import {
  listDocs,
  listLibraryFiles,
  saveDoc,
  saveJob,
  saveLibraryFile,
  type LibraryFileRecord,
  type StoredDoc,
} from '@/lib/cache/offline-db';
import { listContractParties } from '@/lib/contracts/contract-store';
import type { PartyProfile } from '@/shared/contracts/schema';
import type { UserAiProvider } from '@/shared/providers/catalog';
import {
  BasePage,
  BentoCard,
  CompactButton,
  PageHeader,
} from '@/components/ui/BasePage';
import { TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { ConfirmModal, DropdownActions } from '@/components/ui/Overlays';
import {
  BIDDING_CONTRACT_TYPE_META,
  BIDDING_PACKAGE_TYPE_META,
  BIDDING_ROLE_META,
  BIDDING_SELECTION_METHOD_META,
  BIDDING_TASK_STATUS_META,
  buildBiddingDraftDocModel,
} from '@/shared/bidding/master-data';
import {
  collectUpcomingBiddingDeadlines,
  computeBiddingGuarantees,
  computeBiddingProgress,
  formatBiddingMoney,
  getDaysRemainingUntil,
  getTaskDeliverableForPackage,
  type BiddingAttachment,
  type BiddingProject,
  type BiddingTask,
  type BiddingTaskStatus,
  type BiddingViewRole,
  type ParsedEtbmtFields,
} from '@/shared/bidding/schema';
import {
  exportBiddingBundleZip,
  exportBiddingChecklistToXlsx,
} from '@/shared/bidding/export-engine';
import {
  appendBiddingAuditEntry,
  deleteBiddingProject,
  ensureLinkedContractCaseForBidding,
  listBiddingProjects,
  readBiddingSyncMeta,
  resetBiddingDemoData,
  saveBiddingProject,
  syncBiddingProjectsWithCloud,
} from '@/lib/bidding/bidding-store';
import { stageFileForViewer } from '@/lib/viewer/viewer-handoff';
import { dispatchSmartNotification } from '@/lib/pwa/notifications';
import { BiddingProjectModal } from '@/components/studio/bidding/BiddingProjectModal';
import { BiddingTaskSlideover } from '@/components/studio/bidding/BiddingTaskSlideover';
import { BiddingAiReviewModal } from '@/components/studio/bidding/BiddingAiReviewModal';
import { BiddingAiImportModal } from '@/components/studio/bidding/BiddingAiImportModal';

type BiddingWorkspaceTab = 'swimlane' | 'deliverables' | 'sla' | 'audit';

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

interface BiddingStudioViewProps {
  aiProviders?: UserAiProvider[];
  selectedProviderId?: string;
  selectedModel?: string;
  isOnline?: boolean;
  onNavigate?: (view: string, opts?: { docId?: string; subTab?: string }) => void;
  onDataChanged?: () => Promise<void>;
}

export function BiddingStudioView({
  aiProviders = [],
  selectedProviderId,
  selectedModel,
  isOnline = true,
  onNavigate,
  onDataChanged,
}: BiddingStudioViewProps) {
  const router = useRouter();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const { user: authUser, getIdToken } = useFirebaseAuth();

  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<BiddingProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState('');
  const [parties, setParties] = useState<PartyProfile[]>([]);
  const [libraryFiles, setLibraryFiles] = useState<LibraryFileRecord[]>([]);
  const [docs, setDocs] = useState<StoredDoc[]>([]);

  const [workspaceTab, setWorkspaceTab] = useState<BiddingWorkspaceTab>('swimlane');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | BiddingTaskStatus>('ALL');
  const [collapsedStageIds, setCollapsedStageIds] = useState<number[]>([]);

  // Guarantee calculator inputs (Law 22/2023)
  const [bidSecRatePct, setBidSecRatePct] = useState<number>(1.5);
  const [perfSecRatePct, setPerfSecRatePct] = useState<number>(3);
  const [ehsdtValidityDays, setEhsdtValidityDays] = useState<number>(90);

  // Sync & Export busy states
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(
    () => readBiddingSyncMeta().lastSyncedAt || ''
  );
  const [exportingBusy, setExportingBusy] = useState<'xlsx' | 'zip' | null>(null);

  // Modals & Slideovers
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<BiddingProject | null>(null);
  const [aiImportOpen, setAiImportOpen] = useState(false);
  const [aiImportedDraft, setAiImportedDraft] = useState<ParsedEtbmtFields | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [selectedTaskRef, setSelectedTaskRef] = useState<{
    stageId: number;
    taskId: string;
  } | null>(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiFocusTask, setAiFocusTask] = useState<BiddingTask | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [loadedProjects, loadedParties, loadedFiles, loadedDocs] =
        await Promise.all([
          listBiddingProjects(),
          listContractParties().catch(() => []),
          listLibraryFiles(false).catch(() => []),
          listDocs().catch(() => []),
        ]);
      setProjects(loadedProjects);
      setParties(loadedParties);
      setLibraryFiles(loadedFiles);
      setDocs(loadedDocs);
      setActiveProjectId((prev) => {
        if (prev && loadedProjects.some((p) => p.id === prev)) return prev;
        return loadedProjects[0]?.id || '';
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0] || null,
    [projects, activeProjectId]
  );

  const progress = useMemo(
    () => (activeProject ? computeBiddingProgress(activeProject) : null),
    [activeProject]
  );

  const selectedTaskInfo = useMemo(() => {
    if (!activeProject || !selectedTaskRef) return null;
    const stage = activeProject.stages.find((s) => s.id === selectedTaskRef.stageId);
    const task = stage?.tasks.find((t) => t.id === selectedTaskRef.taskId) || null;
    if (!stage || !task) return null;
    return { stage, task };
  }, [activeProject, selectedTaskRef]);

  const persistProject = useCallback(
    async (nextProject: BiddingProject) => {
      const nextList = await saveBiddingProject(nextProject);
      setProjects(nextList);
      setActiveProjectId(nextProject.id);
      if (onDataChanged) await onDataChanged();
    },
    [onDataChanged]
  );

  const actorName = authUser?.displayName || authUser?.email || (isEn ? 'Local User' : 'Người dùng');

  const handleSaveProjectFromModal = async (saved: BiddingProject) => {
    const withAudit: BiddingProject = editingProject
      ? {
          ...saved,
          auditLog: appendBiddingAuditEntry(saved, {
            action: 'updated',
            actor: actorName,
            detail: `Cập nhật thông tin gói thầu "${saved.packageName}"`,
          }),
        }
      : saved;
    await persistProject(withAudit);
    setAiImportedDraft(null);
    toast.success(
      editingProject
        ? isEn
          ? 'Updated bidding package.'
          : 'Đã cập nhật thông tin gói thầu.'
        : isEn
        ? 'Created bidding package.'
        : 'Đã khởi tạo gói thầu mới.'
    );
  };

  const handleChangeViewRole = async (nextRole: BiddingViewRole) => {
    if (!activeProject || activeProject.currentViewRole === nextRole) return;
    await persistProject({ ...activeProject, currentViewRole: nextRole });
  };

  const handleUpdateTask = async (
    stageId: number,
    taskId: string,
    patch: Partial<BiddingTask>
  ) => {
    if (!activeProject) return;
    const now = new Date().toISOString();
    let prevTask: BiddingTask | undefined;
    const nextStages = activeProject.stages.map((st) => {
      if (st.id !== stageId) return st;
      return {
        ...st,
        tasks: st.tasks.map((t) => {
          if (t.id === taskId) {
            prevTask = t;
            return { ...t, ...patch, updatedAt: now };
          }
          return t;
        }),
      };
    });

    let nextAudit = activeProject.auditLog || [];
    if (patch.status && prevTask && patch.status !== prevTask.status) {
      nextAudit = appendBiddingAuditEntry(
        { ...activeProject, auditLog: nextAudit },
        {
          action: 'task-status',
          taskId,
          actor: actorName,
          detail: `${taskId}: ${BIDDING_TASK_STATUS_META[prevTask.status].labelVi} → ${BIDDING_TASK_STATUS_META[patch.status].labelVi}`,
        }
      );
    }
    if (
      patch.attachments &&
      prevTask &&
      patch.attachments.length > prevTask.attachments.length
    ) {
      const added = patch.attachments[patch.attachments.length - 1];
      nextAudit = appendBiddingAuditEntry(
        { ...activeProject, auditLog: nextAudit },
        {
          action: 'attachment-added',
          taskId,
          actor: actorName,
          detail: `${taskId}: Đính kèm "${added?.name || 'tệp mới'}"`,
        }
      );
    }

    await persistProject({ ...activeProject, stages: nextStages, auditLog: nextAudit });
  };

  const handleDeleteProject = async () => {
    if (!activeProject) return;
    const nextList = await deleteBiddingProject(activeProject.id);
    setProjects(nextList);
    setActiveProjectId(nextList[0]?.id || '');
    setDeleteConfirmOpen(false);
    toast.success(isEn ? 'Deleted bidding package.' : 'Đã xóa hồ sơ gói thầu.');
    if (onDataChanged) await onDataChanged();
  };

  const handleResetDemo = async () => {
    const seeded = await resetBiddingDemoData();
    setProjects(seeded);
    setActiveProjectId(seeded[0]?.id || '');
    setResetConfirmOpen(false);
    toast.success(
      isEn ? 'Restored demo bidding packages.' : 'Đã khôi phục dữ liệu mẫu đấu thầu.'
    );
    if (onDataChanged) await onDataChanged();
  };

  const handleOpenLinkedContracts = async () => {
    if (!activeProject) return;
    try {
      const res = await ensureLinkedContractCaseForBidding(activeProject);
      if (res.createdNew) {
        setProjects((prev) =>
          prev.map((p) => (p.id === res.updatedProject.id ? res.updatedProject : p))
        );
        toast.success(
          isEn
            ? 'Created Contract Dossier from bidding package.'
            : 'Đã khởi tạo bộ Hợp đồng liên kết với gói thầu.'
        );
      } else {
        toast.success(
          isEn ? 'Opening linked Contract Dossier...' : 'Đang mở bộ Hợp đồng liên kết...'
        );
      }
      if (onDataChanged) await onDataChanged();
      onNavigate?.('contracts');
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Không thể liên kết sang Contract Studio.'
      );
    }
  };

  const handleCreateDraftDoc = async (task: BiddingTask) => {
    if (!activeProject) return;
    const presetKey = task.templatePresetKey || 'lam-ro-ehsmt';
    const { title, model } = buildBiddingDraftDocModel(presetKey, activeProject, task);
    const saved = await saveDoc(
      {
        id: `doc-bid-${Date.now()}`,
        title,
        profileId: 'nd30-co-ban',
        model,
        version: 1,
        updatedAt: new Date().toISOString(),
        tags: ['Đấu thầu', task.id],
      },
      `Tạo từ quy trình đấu thầu (${task.id})`
    );
    // Automatically attach the created document to the bidding task
    await handleUpdateTask(task.stageId, task.id, {
      attachments: [
        ...task.attachments,
        {
          id: `att-${Date.now()}`,
          source: 'doc',
          name: saved.title,
          refId: saved.id,
          addedAt: new Date().toISOString(),
        },
      ],
      status: task.status === 'TODO' ? 'IN_PROGRESS' : task.status,
    });
    toast.success(
      isEn
        ? 'Created Decree 30/2020 draft and attached to task.'
        : 'Đã tạo văn bản mẫu NĐ 30/2020 và gắn vào đầu việc.'
    );
    if (onDataChanged) await onDataChanged();
    onNavigate?.('editor', { docId: saved.id });
  };

  // Auto-dispatch 1 SLA reminder per browser session if urgent/overdue deadlines exist
  useEffect(() => {
    if (loading || projects.length === 0 || typeof window === 'undefined') return;
    const sessionKey = 'tm_bidding_sla_notified_session';
    if (window.sessionStorage.getItem(sessionKey)) return;
    const alerts = collectUpcomingBiddingDeadlines(projects, 5).filter(
      (a) => a.daysLeft <= 3
    );
    if (alerts.length === 0) return;
    window.sessionStorage.setItem(sessionKey, '1');
    const first = alerts[0];
    void dispatchSmartNotification({
      title: isEn
        ? `Bidding SLA Alert (${alerts.length} urgent)`
        : `Cảnh báo SLA Đấu thầu (${alerts.length} mốc sắp/quá hạn)`,
      body: `${first.title} — ${first.dueDate}`,
      category: 'job',
      targetView: 'bidding',
    });
  }, [isEn, loading, projects]);

  const handleSendSlaNotification = async () => {
    const alerts = collectUpcomingBiddingDeadlines(projects, 5);
    if (alerts.length === 0) {
      toast.info(
        isEn
          ? 'No upcoming or overdue SLA milestones within 21 days.'
          : 'Hiện không có mốc đóng thầu hoặc SLA nào đến hạn trong 21 ngày tới.'
      );
      return;
    }
    const top = alerts[0];
    await dispatchSmartNotification({
      title: isEn
        ? `Bidding SLA Reminder (${alerts.length} milestones)`
        : `Nhắc việc Đấu thầu (${alerts.length} mốc SLA)`,
      body: `${top.title} (${top.dueDate})`,
      category: 'job',
      targetView: 'bidding',
      forcePush: true,
    });
    toast.success(
      isEn ? 'Sent SLA notification.' : 'Đã gửi thông báo nhắc hạn SLA vào Trung tâm Thông báo.'
    );
  };

  const handleExportXlsx = async () => {
    if (!activeProject || exportingBusy) return;
    setExportingBusy('xlsx');
    try {
      const { blob, filename } = await exportBiddingChecklistToXlsx(activeProject);
      const savedFile = await saveLibraryFile({
        root: 'output',
        folder: 'Bidding Tracker',
        name: filename,
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        size: blob.size,
        format: 'xlsx',
        blob,
      });
      const now = new Date().toISOString();
      await saveJob({
        id: `job-bid-xlsx-${Date.now()}`,
        opId: 'bidding.export-xlsx',
        label: `Xuất Excel Tiến độ Đấu thầu (${activeProject.packageCode || activeProject.packageName})`,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: activeProject.packageName,
        outputSummary: filename,
        artifactFileId: savedFile.id,
        createdAt: now,
        finishedAt: now,
      });
      triggerBlobDownload(blob, filename);
      toast.success(
        isEn ? `Exported ${filename}` : `Đã xuất bảng tiến độ "${filename}"`
      );
      if (onDataChanged) await onDataChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể xuất Excel tiến độ.');
    } finally {
      setExportingBusy(null);
    }
  };

  const handleExportZip = async () => {
    if (!activeProject || exportingBusy) return;
    setExportingBusy('zip');
    try {
      const { zipBlob, filename, fileCount, docCount } = await exportBiddingBundleZip(
        activeProject,
        { docs, libraryFiles }
      );
      const savedFile = await saveLibraryFile({
        root: 'output',
        folder: 'Bidding Tracker',
        name: filename,
        mime: 'application/zip',
        size: zipBlob.size,
        format: 'zip',
        blob: zipBlob,
      });
      const now = new Date().toISOString();
      await saveJob({
        id: `job-bid-zip-${Date.now()}`,
        opId: 'bidding.export-zip',
        label: `Đóng gói Hồ sơ Đấu thầu ZIP (${activeProject.packageCode || activeProject.packageName})`,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: `${fileCount} tệp (${docCount} văn bản NĐ 30/2020)`,
        outputSummary: filename,
        artifactFileId: savedFile.id,
        createdAt: now,
        finishedAt: now,
      });
      triggerBlobDownload(zipBlob, filename);
      toast.success(
        isEn
          ? `Packaged ${fileCount} files into ${filename}`
          : `Đã đóng gói ${fileCount} tệp vào "${filename}"`
      );
      if (onDataChanged) await onDataChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể đóng gói hồ sơ ZIP.');
    } finally {
      setExportingBusy(null);
    }
  };

  const handleSyncCloud = async () => {
    if (syncingCloud) return;
    setSyncingCloud(true);
    try {
      const res = await syncBiddingProjectsWithCloud(getIdToken);
      if (res.ok) {
        if (res.syncedAt) setLastSyncedAt(res.syncedAt);
        await loadData();
        if (onDataChanged) await onDataChanged();
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleOpenAttachmentInViewer = async (att: BiddingAttachment) => {
    try {
      if (att.source === 'library' && att.refId) {
        const fileRec = libraryFiles.find((f) => f.id === att.refId);
        if (!fileRec || !fileRec.blob) {
          toast.error(
            isEn ? 'Library file not found locally.' : 'Không tìm thấy tệp trong Thư viện.'
          );
          return;
        }
        await stageFileForViewer({
          file: fileRec.blob,
          filename: fileRec.name,
          mime: fileRec.mime || 'application/pdf',
          sourceLabel: fileRec.name,
        });
        onNavigate?.('viewer');
        return;
      }

      if (att.source === 'doc' && att.refId) {
        const storedDoc = docs.find((d) => d.id === att.refId);
        if (!storedDoc) {
          toast.error(
            isEn ? 'Editor document not found.' : 'Không tìm thấy văn bản trong Editor.'
          );
          return;
        }
        const { renderDocModel } = await import('@/shared/engine/renderers');
        const out = await renderDocModel(storedDoc.model, 'pdf');
        await stageFileForViewer({
          file: out.blob,
          filename: out.filename,
          mime: 'application/pdf',
          sourceLabel: storedDoc.title,
        });
        onNavigate?.('viewer');
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Không thể mở tài liệu sang trình Ký số.'
      );
    }
  };

  const toggleStageCollapsed = (stageId: number) => {
    setCollapsedStageIds((prev) =>
      prev.includes(stageId) ? prev.filter((id) => id !== stageId) : [...prev, stageId]
    );
  };

  const matchesFilters = useCallback(
    (task: BiddingTask, stageName: string): boolean => {
      if (statusFilter !== 'ALL' && task.status !== statusFilter) return false;
      if (activeProject) {
        if (
          activeProject.currentViewRole === 'INVESTOR' &&
          task.role === 'CONTRACTOR'
        ) {
          return false;
        }
        if (
          activeProject.currentViewRole === 'CONTRACTOR' &&
          task.role === 'INVESTOR'
        ) {
          return false;
        }
      }
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        task.id.toLowerCase().includes(q) ||
        task.title.toLowerCase().includes(q) ||
        task.deliverable.toLowerCase().includes(q) ||
        stageName.toLowerCase().includes(q) ||
        (task.assignee || '').toLowerCase().includes(q)
      );
    },
    [activeProject, searchQuery, statusFilter]
  );

  // Flattened deliverables and SLA milestones for Tabs 2 & 3
  const flattenedTasks = useMemo(() => {
    if (!activeProject) return [];
    const rows: Array<{
      stageId: number;
      stageName: string;
      stageSyncPoint: string;
      task: BiddingTask;
      daysLeft: number | null;
    }> = [];
    for (const st of activeProject.stages) {
      for (const t of st.tasks) {
        if (!matchesFilters(t, st.name)) continue;
        rows.push({
          stageId: st.id,
          stageName: st.name,
          stageSyncPoint: st.syncPoint,
          task: t,
          daysLeft: getDaysRemainingUntil(t.dueDate),
        });
      }
    }
    return rows;
  }, [activeProject, matchesFilters]);

  const slaRows = useMemo(() => {
    return flattenedTasks
      .filter((r) => Boolean(r.task.slaRule || r.task.dueDate))
      .sort((a, b) => {
        if (a.daysLeft !== null && b.daysLeft !== null) return a.daysLeft - b.daysLeft;
        if (a.daysLeft !== null) return -1;
        if (b.daysLeft !== null) return 1;
        return a.stageId - b.stageId;
      });
  }, [flattenedTasks]);

  return (
    <BasePage>
      <PageHeader
        eyebrow={
          isEn
            ? 'Law on Bidding 22/2023/QH15 · Decree 24/2024/ND-CP'
            : 'Luật Đấu thầu 22/2023/QH15 · Nghị định 24/2024/NĐ-CP'
        }
        title={
          isEn
            ? 'Bidding Process & Checklist Studio'
            : 'Quản lý Quy trình Đấu thầu (e-GP)'
        }
        subtitle={
          isEn
            ? 'Parallel Investor & Contractor tracking across 7 bidding stages or 4-step direct appointment, integrated with Contracts & Templates.'
            : 'Theo dõi song song Chủ đầu tư & Nhà thầu theo 7 giai đoạn (hoặc 4 bước rút gọn), kiểm tra chéo hồ sơ đầu ra và liên kết thẳng sang Hợp đồng.'
        }
        actions={
          <>
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={syncingCloud}
              onClick={() => void handleSyncCloud()}
              title={
                lastSyncedAt
                  ? `Đồng bộ lần cuối: ${new Date(lastSyncedAt).toLocaleString('vi-VN')}`
                  : isEn
                  ? 'Sync bidding projects to Cloud'
                  : 'Đồng bộ hồ sơ Đấu thầu lên Đám mây'
              }
            >
              {syncingCloud ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Cloud className="h-3.5 w-3.5" />
              )}
              <span>{isEn ? 'Cloud Sync' : 'Đồng bộ Cloud'}</span>
            </CompactButton>
            {activeProject && (
              <>
                <DropdownActions
                  label={isEn ? 'Export & Tools' : 'Xuất hồ sơ & AI'}
                  trigger={
                    <CompactButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={Boolean(exportingBusy)}
                    >
                      {exportingBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {exportingBusy === 'zip'
                          ? isEn
                            ? 'Packaging ZIP...'
                            : 'Đang đóng gói...'
                          : exportingBusy === 'xlsx'
                          ? isEn
                            ? 'Exporting Excel...'
                            : 'Đang xuất Excel...'
                          : isEn
                          ? 'Export / Tools'
                          : 'Xuất hồ sơ'}
                      </span>
                    </CompactButton>
                  }
                  items={[
                    {
                      id: 'export-xlsx',
                      label: isEn
                        ? 'Export Checklist (.xlsx)'
                        : 'Xuất bảng Tiến độ Excel (.xlsx)',
                      icon: FileSpreadsheet,
                      onClick: () => void handleExportXlsx(),
                    },
                    {
                      id: 'export-zip',
                      label: isEn
                        ? 'Package Full Dossier (.zip)'
                        : 'Đóng gói trọn bộ Hồ sơ (.zip)',
                      icon: Archive,
                      onClick: () => void handleExportZip(),
                    },
                    {
                      id: 'ai-review',
                      label: isEn
                        ? 'AI Legal & Risk Review'
                        : 'AI rà soát E-HSMT / Hợp đồng',
                      icon: Sparkles,
                      onClick: () => {
                        setAiFocusTask(null);
                        setAiModalOpen(true);
                      },
                    },
                    {
                      id: 'bidding-guide',
                      label: isEn
                        ? 'Bidding Workflow Guide'
                        : 'Hướng dẫn Quy trình Đấu thầu',
                      icon: BookOpen,
                      onClick: () => router.push('/guide/07-bidding-tracker'),
                    },
                    {
                      id: 'reset-demo',
                      label: isEn ? 'Restore Demo Data' : 'Khôi phục dữ liệu mẫu',
                      icon: RotateCcw,
                      onClick: () => setResetConfirmOpen(true),
                    },
                  ]}
                />
                <CompactButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleOpenLinkedContracts()}
                >
                  <FileSignature className="h-3.5 w-3.5" />
                  <span>
                    {activeProject.linkedContractCaseId
                      ? isEn
                        ? 'Open Contract'
                        : 'Mở bộ Hợp đồng'
                      : isEn
                      ? 'Create Contract'
                      : 'Tạo bộ Hợp đồng'}
                  </span>
                </CompactButton>
              </>
            )}
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setAiImportOpen(true)}
            >
              <Wand2 className="h-3.5 w-3.5" />
              <span>{isEn ? 'From E-TBMT' : 'Nhập E-TBMT'}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                setEditingProject(null);
                setAiImportedDraft(null);
                setProjectModalOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isEn ? 'New Package' : 'Tạo gói thầu'}</span>
            </CompactButton>
          </>
        }
      />

      {loading ? (
        <BentoCard>
          <div className="space-y-3 py-4">
            <div className="h-5 w-1/3 rounded bg-slate-200/70 dark:bg-slate-800/70" />
            <div className="h-24 w-full rounded bg-slate-100/80 dark:bg-slate-900/50" />
          </div>
        </BentoCard>
      ) : !activeProject || !progress ? (
        <BentoCard>
          <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <Layers className="h-8 w-8 text-slate-400" />
            <div className="space-y-1 max-w-md">
              <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
                {isEn ? 'No bidding packages yet' : 'Chưa có hồ sơ gói thầu nào'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Create a package to track the 7-stage e-GP workflow, deliverables, and SLA deadlines.'
                  : 'Khởi tạo một gói thầu để tự động sinh checklist 7 giai đoạn (hoặc 4 bước chỉ định thầu rút gọn) và liên kết sang Hợp đồng.'}
              </p>
            </div>
            <CompactButton
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                setEditingProject(null);
                setProjectModalOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isEn ? 'Create First Package' : 'Tạo gói thầu đầu tiên'}</span>
            </CompactButton>
          </div>
        </BentoCard>
      ) : (
        <>
          {/* Package Selector, Metadata Strip, KPIs, and Filters */}
          <BentoCard bodyClassName="gap-4">
            {/* Row 1: Project Selector + Quick Actions + Role Toggle */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-[260px] flex-1 max-w-xl">
                    <AppSelect
                      value={activeProject.id}
                      onValueChange={(id) => setActiveProjectId(id)}
                      aria-label={isEn ? 'Select bidding package' : 'Chọn gói thầu'}
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.packageCode ? `[${p.packageCode}] ` : ''}
                          {p.packageName}
                        </option>
                      ))}
                    </AppSelect>
                  </div>
                  <CompactButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setEditingProject(activeProject);
                      setProjectModalOpen(true);
                    }}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Edit' : 'Sửa'}</span>
                  </CompactButton>
                  <CompactButton
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => setDeleteConfirmOpen(true)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Delete' : 'Xóa'}</span>
                  </CompactButton>
                </div>

                {/* Unboxed clean typographic metadata line (Zero-Pill Discipline) */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                  <span className="font-mono-tabular text-slate-800 dark:text-slate-200">
                    {activeProject.packageCode || 'Chưa có mã E-TBMT'}
                  </span>
                  {activeProject.khlcntCode && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        KHLCNT: {activeProject.khlcntCode}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>
                    {isEn
                      ? BIDDING_PACKAGE_TYPE_META[activeProject.packageType].labelEn
                      : BIDDING_PACKAGE_TYPE_META[activeProject.packageType].labelVi}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isEn
                      ? BIDDING_SELECTION_METHOD_META[activeProject.selectionMethod].labelEn
                      : BIDDING_SELECTION_METHOD_META[activeProject.selectionMethod].labelVi}
                    {activeProject.shortenedProcess
                      ? isEn
                        ? ' (4-Step Shortened)'
                        : ' (Rút gọn 4 bước)'
                      : ''}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isEn
                      ? BIDDING_CONTRACT_TYPE_META[activeProject.contractType].labelEn
                      : BIDDING_CONTRACT_TYPE_META[activeProject.contractType].labelVi}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-slate-900 dark:text-slate-100">
                    {formatBiddingMoney(
                      activeProject.estimatedPrice,
                      activeProject.currencyCode
                    )}
                  </span>
                  {activeProject.bidClosingDate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        {isEn ? 'Closing:' : 'Đóng thầu:'} {activeProject.bidClosingDate}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Dual-Role Perspective Switcher */}
              <div className="flex flex-wrap items-center gap-1 rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-100/70 dark:bg-slate-900/60 p-0.5 shrink-0">
                {(
                  [
                    {
                      id: 'BOTH',
                      label: isEn ? 'Dual View' : 'Song song 2 bên',
                      icon: Users,
                    },
                    {
                      id: 'INVESTOR',
                      label: isEn ? 'Investor' : 'Chủ đầu tư',
                      icon: Building2,
                    },
                    {
                      id: 'CONTRACTOR',
                      label: isEn ? 'Contractor' : 'Nhà thầu',
                      icon: Layers,
                    },
                  ] as const
                ).map((roleBtn) => {
                  const Icon = roleBtn.icon;
                  const active = activeProject.currentViewRole === roleBtn.id;
                  return (
                    <button
                      key={roleBtn.id}
                      type="button"
                      onClick={() => void handleChangeViewRole(roleBtn.id)}
                      className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-normal whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{roleBtn.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row 2: 4-Column Hairline KPI Summary */}
            <div className="grid grid-cols-2 gap-3 border-y border-slate-200/70 dark:border-white/[0.06] py-3 lg:grid-cols-4">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{isEn ? 'Overall Progress' : 'Tiến độ tổng thể'}</span>
                  <span className="font-mono-tabular text-slate-900 dark:text-slate-100">
                    {progress.completedTasks}/{progress.totalTasks} ({progress.percent}%)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                  <div
                    className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-200"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
              </div>

              <div className="space-y-0.5">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {isEn ? 'Investor' : 'Chủ đầu tư'}:{' '}
                  <span className="text-slate-800 dark:text-slate-200">
                    {activeProject.investorName || '—'}
                  </span>
                </p>
                <p className="text-xs font-mono-tabular text-slate-900 dark:text-slate-100">
                  {progress.investorDone}/{progress.investorTotal}{' '}
                  {isEn ? 'tasks completed' : 'đầu việc xong'}
                </p>
              </div>

              <div className="space-y-0.5">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {isEn ? 'Contractor' : 'Nhà thầu'}:{' '}
                  <span className="text-slate-800 dark:text-slate-200">
                    {activeProject.contractorName || '—'}
                  </span>
                </p>
                <p className="text-xs font-mono-tabular text-slate-900 dark:text-slate-100">
                  {progress.contractorDone}/{progress.contractorTotal}{' '}
                  {isEn ? 'tasks completed' : 'đầu việc xong'}
                </p>
              </div>

              <div className="space-y-0.5">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn ? 'Deliverables & Alerts' : 'Hồ sơ & Trạng thái'}
                </p>
                <p className="text-xs font-mono-tabular text-slate-900 dark:text-slate-100">
                  {progress.attachedDeliverablesCount}{' '}
                  {isEn ? 'attached' : 'đã đính kèm'} ·{' '}
                  <span
                    className={
                      progress.blockedTasks > 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }
                  >
                    {progress.blockedTasks} {isEn ? 'blocked' : 'tắc nghẽn'}
                  </span>
                </p>
              </div>
            </div>

            {/* Row 3: Workspace Mode Tabs + Search & Status Filter */}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    {
                      id: 'swimlane',
                      label: activeProject.shortenedProcess
                        ? isEn
                          ? '4-Step Swimlane'
                          : 'Quy trình 4 bước'
                        : isEn
                        ? '7-Stage Swimlane'
                        : 'Quy trình 7 giai đoạn',
                      icon: GitBranch,
                    },
                    {
                      id: 'deliverables',
                      label: isEn
                        ? `Deliverables (${flattenedTasks.length})`
                        : `Ma trận Hồ sơ (${flattenedTasks.length})`,
                      icon: FileSpreadsheet,
                    },
                    {
                      id: 'sla',
                      label: isEn
                        ? `Deadlines & Guarantees (${slaRows.length})`
                        : `SLA & Bảo lãnh (${slaRows.length})`,
                      icon: CalendarClock,
                    },
                    {
                      id: 'audit',
                      label: isEn
                        ? `History (${activeProject.auditLog?.length || 0})`
                        : `Lịch sử (${activeProject.auditLog?.length || 0})`,
                      icon: History,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = workspaceTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setWorkspaceTab(tab.id)}
                      className={`${
                        active ? 'btn-glass-primary' : 'btn-glass'
                      } h-7 px-2.5 text-xs`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="w-56">
                  <TextInput
                    value={searchQuery}
                    maxLength={80}
                    showCount={false}
                    leftIcon={<Search className="h-3.5 w-3.5" />}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isEn ? 'Search tasks, deliverables...' : 'Tìm mã việc, hồ sơ, người làm...'
                    }
                  />
                </div>
                <div className="w-44">
                  <AppSelect
                    value={statusFilter}
                    onValueChange={(v) => setStatusFilter(v as 'ALL' | BiddingTaskStatus)}
                    aria-label={isEn ? 'Filter by status' : 'Lọc theo trạng thái'}
                  >
                    <option value="ALL">
                      {isEn ? 'All statuses' : 'Tất cả trạng thái'}
                    </option>
                    {Object.values(BIDDING_TASK_STATUS_META).map((s) => (
                      <option key={s.code} value={s.code}>
                        {isEn ? s.labelEn : s.labelVi}
                      </option>
                    ))}
                  </AppSelect>
                </div>
              </div>
            </div>
          </BentoCard>

          {/* TAB 1: PARALLEL SWIMLANE VIEW */}
          {workspaceTab === 'swimlane' && (
            <div className="space-y-3.5">
              {activeProject.stages.map((stage) => {
                const visibleTasks = stage.tasks.filter((t) =>
                  matchesFilters(t, stage.name)
                );
                if (visibleTasks.length === 0 && (searchQuery || statusFilter !== 'ALL')) {
                  return null;
                }
                const investorTasks = visibleTasks.filter((t) => t.role === 'INVESTOR');
                const contractorTasks = visibleTasks.filter((t) => t.role === 'CONTRACTOR');
                const sharedTasks = visibleTasks.filter((t) => t.role === 'BOTH');

                const stageDone = stage.tasks.filter((t) => t.status === 'COMPLETED').length;
                const isCollapsed = collapsedStageIds.includes(stage.id);

                return (
                  <BentoCard key={stage.id} bodyClassName="gap-3">
                    {/* Stage Header */}
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <button
                        type="button"
                        onClick={() => toggleStageCollapsed(stage.id)}
                        className="flex items-start gap-2 text-left min-w-0 group"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                        )}
                        <div className="min-w-0 space-y-0.5">
                          <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                            {stage.name}
                          </h2>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {stage.goal}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-2.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular shrink-0 pl-6 sm:pl-0">
                        {typeof stage.slaDays === 'number' && (
                          <span>
                            SLA: {stage.slaDays} {isEn ? 'days' : 'ngày'}
                          </span>
                        )}
                        <span className="text-slate-800 dark:text-slate-200">
                          {stageDone}/{stage.tasks.length} {isEn ? 'done' : 'xong'}
                        </span>
                      </div>
                    </div>

                    {/* e-GP Sync Point Strip */}
                    {!isCollapsed && (
                      <>
                        <div className="border-y border-slate-200/70 dark:border-white/[0.06] py-2 text-[11px] text-slate-600 dark:text-slate-300">
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {isEn ? 'e-GP Sync Point: ' : 'Điểm chạm e-GP: '}
                          </span>
                          <span>{stage.syncPoint}</span>
                        </div>

                        {/* Shared / Dual Tasks (e.g. Shortened Process Steps 2 & 4) */}
                        {sharedTasks.length > 0 && (
                          <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                            {sharedTasks.map((task) => (
                              <BiddingTaskRow
                                key={task.id}
                                task={task}
                                project={activeProject}
                                isEn={isEn}
                                onSelect={() =>
                                  setSelectedTaskRef({ stageId: stage.id, taskId: task.id })
                                }
                                onChangeStatus={(next) =>
                                  void handleUpdateTask(stage.id, task.id, { status: next })
                                }
                                onCreateDraft={() => void handleCreateDraftDoc(task)}
                                onOpenContract={() => void handleOpenLinkedContracts()}
                              />
                            ))}
                          </div>
                        )}

                        {/* Dual Swimlanes or Focused Single Column */}
                        {(investorTasks.length > 0 || contractorTasks.length > 0) && (
                          <div
                            className={`grid grid-cols-1 gap-4 ${
                              activeProject.currentViewRole === 'BOTH'
                                ? 'lg:grid-cols-2 lg:divide-x lg:divide-slate-200/70 dark:lg:divide-white/[0.06]'
                                : ''
                            }`}
                          >
                            {activeProject.currentViewRole !== 'CONTRACTOR' &&
                              investorTasks.length > 0 && (
                                <div className="min-w-0 space-y-1.5">
                                  <div className="flex items-center justify-between pb-1 border-b border-slate-200/70 dark:border-white/[0.06]">
                                    <span className="text-[11px] font-medium text-blue-700 dark:text-blue-300">
                                      {isEn ? 'Investor Side' : 'Phía Chủ đầu tư (INVESTOR)'}
                                    </span>
                                    <span className="text-[11px] font-mono-tabular text-slate-500">
                                      {
                                        investorTasks.filter((t) => t.status === 'COMPLETED')
                                          .length
                                      }
                                      /{investorTasks.length}
                                    </span>
                                  </div>
                                  <div className="divide-y divide-slate-200/60 dark:divide-white/[0.05]">
                                    {investorTasks.map((task) => (
                                      <BiddingTaskRow
                                        key={task.id}
                                        task={task}
                                        project={activeProject}
                                        isEn={isEn}
                                        onSelect={() =>
                                          setSelectedTaskRef({
                                            stageId: stage.id,
                                            taskId: task.id,
                                          })
                                        }
                                        onChangeStatus={(next) =>
                                          void handleUpdateTask(stage.id, task.id, {
                                            status: next,
                                          })
                                        }
                                        onCreateDraft={() => void handleCreateDraftDoc(task)}
                                        onOpenContract={() => void handleOpenLinkedContracts()}
                                      />
                                    ))}
                                  </div>
                                </div>
                              )}

                            {activeProject.currentViewRole !== 'INVESTOR' &&
                              contractorTasks.length > 0 && (
                                <div
                                  className={`min-w-0 space-y-1.5 ${
                                    activeProject.currentViewRole === 'BOTH' ? 'lg:pl-4' : ''
                                  }`}
                                >
                                  <div className="flex items-center justify-between pb-1 border-b border-slate-200/70 dark:border-white/[0.06]">
                                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                                      {isEn ? 'Contractor Side' : 'Phía Nhà thầu (CONTRACTOR)'}
                                    </span>
                                    <span className="text-[11px] font-mono-tabular text-slate-500">
                                      {
                                        contractorTasks.filter((t) => t.status === 'COMPLETED')
                                          .length
                                      }
                                      /{contractorTasks.length}
                                    </span>
                                  </div>
                                  <div className="divide-y divide-slate-200/60 dark:divide-white/[0.05]">
                                    {contractorTasks.map((task) => (
                                      <BiddingTaskRow
                                        key={task.id}
                                        task={task}
                                        project={activeProject}
                                        isEn={isEn}
                                        onSelect={() =>
                                          setSelectedTaskRef({
                                            stageId: stage.id,
                                            taskId: task.id,
                                          })
                                        }
                                        onChangeStatus={(next) =>
                                          void handleUpdateTask(stage.id, task.id, {
                                            status: next,
                                          })
                                        }
                                        onCreateDraft={() => void handleCreateDraftDoc(task)}
                                        onOpenContract={() => void handleOpenLinkedContracts()}
                                      />
                                    ))}
                                  </div>
                                </div>
                              )}
                          </div>
                        )}
                      </>
                    )}
                  </BentoCard>
                );
              })}
            </div>
          )}

          {/* TAB 2: DELIVERABLE MATRIX */}
          {workspaceTab === 'deliverables' && (
            <BentoCard
              title={
                isEn
                  ? 'Deliverable Cross-Check Matrix'
                  : 'Ma trận kiểm tra chéo Hồ sơ đầu ra'
              }
              subtitle={`${
                isEn
                  ? BIDDING_PACKAGE_TYPE_META[activeProject.packageType].acceptanceHintEn
                  : BIDDING_PACKAGE_TYPE_META[activeProject.packageType].acceptanceHintVi
              }`}
              noPadding
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 dark:border-white/[0.08] text-[11px] text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4 font-medium whitespace-nowrap">
                        {isEn ? 'Task ID' : 'Mã'}
                      </th>
                      <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                        {isEn ? 'Side' : 'Vai trò'}
                      </th>
                      <th className="py-2.5 px-3 font-medium">
                        {isEn ? 'Deliverable & Requirements' : 'Hồ sơ đầu ra & Đặc thù gói'}
                      </th>
                      <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                        {isEn ? 'Files' : 'Đính kèm'}
                      </th>
                      <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                        {isEn ? 'Status' : 'Trạng thái'}
                      </th>
                      <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">
                        {isEn ? 'Actions' : 'Thao tác'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-white/[0.05]">
                    {flattenedTasks.map(({ stageId, task }) => {
                      const deliv = getTaskDeliverableForPackage(
                        task,
                        activeProject.packageType
                      );
                      return (
                        <tr
                          key={task.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
                        >
                          <td className="py-2.5 px-4 font-mono-tabular text-slate-800 dark:text-slate-200 whitespace-nowrap align-top">
                            {task.id}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap align-top text-[11px] text-slate-600 dark:text-slate-300">
                            {isEn
                              ? BIDDING_ROLE_META[task.role].labelEn
                              : BIDDING_ROLE_META[task.role].labelVi}
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedTaskRef({ stageId, taskId: task.id })
                              }
                              className="text-left hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                            >
                              <div className="font-medium text-slate-900 dark:text-slate-100">
                                {deliv}
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                {task.title}
                              </div>
                            </button>
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap align-top text-slate-600 dark:text-slate-300">
                            {task.attachments.length}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap align-top">
                            <div className="w-40">
                              <AppSelect
                                value={task.status}
                                onValueChange={(v) =>
                                  void handleUpdateTask(stageId, task.id, {
                                    status: v as BiddingTaskStatus,
                                  })
                                }
                              >
                                {Object.values(BIDDING_TASK_STATUS_META).map((s) => (
                                  <option key={s.code} value={s.code}>
                                    {isEn ? s.labelEn : s.labelVi}
                                  </option>
                                ))}
                              </AppSelect>
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap align-top">
                            <div className="inline-flex items-center gap-1">
                              {task.templatePresetKey && (
                                <CompactButton
                                  type="button"
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => void handleCreateDraftDoc(task)}
                                  title={
                                    isEn
                                      ? 'Draft NĐ30 document'
                                      : 'Soạn nhanh văn bản NĐ 30/2020'
                                  }
                                >
                                  <FilePlus2 className="h-3.5 w-3.5" />
                                  <span>{isEn ? 'Draft' : 'Soạn mẫu'}</span>
                                </CompactButton>
                              )}
                              <CompactButton
                                type="button"
                                variant="secondary"
                                size="xs"
                                onClick={() =>
                                  setSelectedTaskRef({ stageId, taskId: task.id })
                                }
                              >
                                <Paperclip className="h-3 w-3" />
                                <span>{isEn ? 'Details' : 'Chi tiết'}</span>
                              </CompactButton>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </BentoCard>
          )}

          {/* TAB 3: STATUTORY DEADLINES, SLA & GUARANTEE CALCULATOR */}
          {workspaceTab === 'sla' && (
            <div className="space-y-4">
              {/* Guarantee & Validity Quick Calculator (Law 22/2023) */}
              {(() => {
                const calc = computeBiddingGuarantees({
                  estimatedPrice: activeProject.estimatedPrice,
                  bidSecurityRatePct: bidSecRatePct,
                  performanceRatePct: perfSecRatePct,
                  ehsdtValidityDays,
                  bidClosingDate: activeProject.bidClosingDate,
                });
                return (
                  <BentoCard
                    title={
                      isEn
                        ? 'Guarantee & Bid Validity Calculator (Law 22/2023)'
                        : 'Tính nhanh Bảo lãnh & Hiệu lực E-HSDT (Luật 22/2023)'
                    }
                    subtitle={
                      isEn
                        ? 'Statutory bounds: Bid security 1%–3%, Performance security 2%–10%, Guarantee validity = E-HSDT validity + 30 days.'
                        : 'Khung pháp lý: Bảo đảm dự thầu 1%–3%, Bảo đảm thực hiện HĐ 2%–10%, Hiệu lực bảo lãnh = Hiệu lực E-HSDT + 30 ngày.'
                    }
                    actions={
                      <CompactButton
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleSendSlaNotification()}
                      >
                        <BellRing className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Send SLA Alert' : 'Gửi nhắc việc SLA'}</span>
                      </CompactButton>
                    }
                    bodyClassName="gap-4"
                  >
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                      <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                            <Calculator className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                            <span>{isEn ? 'Bid Security (1%–3%)' : 'Bảo đảm dự thầu (1%–3%)'}</span>
                          </span>
                          <div className="w-24">
                            <AppSelect
                              value={String(bidSecRatePct)}
                              onValueChange={(v) => setBidSecRatePct(Number(v))}
                              aria-label="Tỷ lệ bảo đảm dự thầu"
                            >
                              <option value="1">1%</option>
                              <option value="1.5">1.5%</option>
                              <option value="2">2%</option>
                              <option value="3">3%</option>
                            </AppSelect>
                          </div>
                        </div>
                        <p className="text-base font-medium font-mono-tabular text-slate-900 dark:text-slate-50">
                          {formatBiddingMoney(calc.bidSecurityAmount, activeProject.currencyCode)}
                        </p>
                        <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                          {isEn ? 'Legal range:' : 'Biên độ:'}{' '}
                          {formatBiddingMoney(calc.bidSecurityMinLegal, activeProject.currencyCode)} –{' '}
                          {formatBiddingMoney(calc.bidSecurityMaxLegal, activeProject.currencyCode)}
                        </p>
                      </div>

                      <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            {isEn ? 'Performance Security (2%–10%)' : 'Bảo đảm thực hiện HĐ (2%–10%)'}
                          </span>
                          <div className="w-24">
                            <AppSelect
                              value={String(perfSecRatePct)}
                              onValueChange={(v) => setPerfSecRatePct(Number(v))}
                              aria-label="Tỷ lệ bảo đảm thực hiện hợp đồng"
                            >
                              <option value="2">2%</option>
                              <option value="3">3%</option>
                              <option value="5">5%</option>
                              <option value="10">10%</option>
                            </AppSelect>
                          </div>
                        </div>
                        <p className="text-base font-medium font-mono-tabular text-slate-900 dark:text-slate-50">
                          {formatBiddingMoney(calc.performanceAmount, activeProject.currencyCode)}
                        </p>
                        <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                          {isEn ? 'Legal range:' : 'Biên độ:'}{' '}
                          {formatBiddingMoney(calc.performanceMinLegal, activeProject.currencyCode)} –{' '}
                          {formatBiddingMoney(calc.performanceMaxLegal, activeProject.currencyCode)}
                        </p>
                      </div>

                      <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            {isEn ? 'E-HSDT Validity' : 'Hiệu lực E-HSDT'}
                          </span>
                          <div className="w-28">
                            <AppSelect
                              value={String(ehsdtValidityDays)}
                              onValueChange={(v) => setEhsdtValidityDays(Number(v))}
                              aria-label="Số ngày hiệu lực E-HSDT"
                            >
                              <option value="60">60 ngày</option>
                              <option value="90">90 ngày</option>
                              <option value="120">120 ngày</option>
                              <option value="180">180 ngày</option>
                            </AppSelect>
                          </div>
                        </div>
                        <p className="text-base font-medium font-mono-tabular text-slate-900 dark:text-slate-50">
                          {calc.requiredGuaranteeValidityDays} {isEn ? 'days' : 'ngày'}
                        </p>
                        <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                          {calc.guaranteeExpiryDate
                            ? `${isEn ? 'Valid at least until:' : 'Bảo lãnh tối thiểu đến:'} ${calc.guaranteeExpiryDate}`
                            : isEn
                            ? 'Set Bid Closing Date to calculate exact expiry.'
                            : 'Nhập Ngày đóng thầu để ra hạn cuối bảo lãnh.'}
                        </p>
                      </div>
                    </div>
                  </BentoCard>
                );
              })()}

              <BentoCard
                title={
                  isEn
                    ? 'Statutory Deadlines & e-GP SLA Tracking'
                    : 'Theo dõi Mốc thời gian & Thời hạn pháp lý (e-GP)'
                }
                subtitle={
                  activeProject.bidClosingDate
                    ? `${
                        isEn ? 'Auto-calculated from Bid Closing Date:' : 'Tự tính từ ngày đóng thầu:'
                      } ${activeProject.bidClosingDate}`
                    : isEn
                    ? 'Set Bid Closing Date in package settings to auto-calculate countdowns.'
                    : 'Hãy nhập "Ngày đóng thầu" trong phần Sửa gói thầu để tự động tính hạn đếm ngược.'
                }
                noPadding
              >
                {slaRows.length === 0 ? (
                  <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
                    {isEn
                      ? 'No statutory SLA milestones match the current filter.'
                      : 'Không có mốc SLA nào khớp với bộ lọc hiện tại.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200/80 dark:border-white/[0.08] text-[11px] text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 px-4 font-medium whitespace-nowrap">
                            {isEn ? 'Task' : 'Mã'}
                          </th>
                          <th className="py-2.5 px-3 font-medium">
                            {isEn ? 'Milestone & Rule' : 'Công việc & Quy định thời hạn'}
                          </th>
                          <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                            {isEn ? 'Due Date' : 'Hạn thực hiện'}
                          </th>
                          <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                            {isEn ? 'Countdown' : 'Cảnh báo'}
                          </th>
                          <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">
                            {isEn ? 'Status' : 'Trạng thái'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/60 dark:divide-white/[0.05]">
                        {slaRows.map(({ stageId, task, daysLeft }) => {
                          const statusMeta = BIDDING_TASK_STATUS_META[task.status];
                          const isOverdue =
                            daysLeft !== null && daysLeft < 0 && task.status !== 'COMPLETED';
                          const isSoon =
                            daysLeft !== null &&
                            daysLeft >= 0 &&
                            daysLeft <= 3 &&
                            task.status !== 'COMPLETED';

                          return (
                            <tr
                              key={task.id}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
                            >
                              <td className="py-2.5 px-4 font-mono-tabular whitespace-nowrap align-top">
                                {task.id}
                              </td>
                              <td className="py-2.5 px-3 align-top">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedTaskRef({ stageId, taskId: task.id })
                                  }
                                  className="text-left hover:text-blue-600 dark:hover:text-blue-400"
                                >
                                  <div className="font-medium text-slate-900 dark:text-slate-100">
                                    {task.title}
                                  </div>
                                  {task.slaRule && (
                                    <div className="mt-0.5 flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                                      <Clock className="h-3 w-3 shrink-0" />
                                      <span>{task.slaRule}</span>
                                    </div>
                                  )}
                                </button>
                              </td>
                              <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap align-top text-slate-700 dark:text-slate-200">
                                {task.dueDate || '—'}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap align-top">
                                {task.status === 'COMPLETED' ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-300">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>{isEn ? 'Completed' : 'Đã xong'}</span>
                                  </span>
                                ) : isOverdue ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-red-600 dark:text-red-400 font-mono-tabular">
                                    <AlertTriangle className="h-3.5 w-3.5" />
                                    <span>
                                      {isEn
                                        ? `Overdue ${Math.abs(daysLeft!)}d`
                                        : `Quá hạn ${Math.abs(daysLeft!)} ngày`}
                                    </span>
                                  </span>
                                ) : isSoon ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400 font-mono-tabular">
                                    <Clock className="h-3.5 w-3.5" />
                                    <span>
                                      {daysLeft === 0
                                        ? isEn
                                          ? 'Today'
                                          : 'Hôm nay'
                                        : isEn
                                        ? `${daysLeft}d left`
                                        : `Còn ${daysLeft} ngày`}
                                    </span>
                                  </span>
                                ) : daysLeft !== null ? (
                                  <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                                    {isEn ? `${daysLeft}d left` : `Còn ${daysLeft} ngày`}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap align-top">
                                <span
                                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] ${statusMeta.badgeClass}`}
                                >
                                  {isEn ? statusMeta.labelEn : statusMeta.labelVi}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </BentoCard>
            </div>
          )}

          {/* TAB 4: AUDIT LOG TIMELINE */}
          {workspaceTab === 'audit' && (
            <BentoCard
              title={
                isEn
                  ? 'Activity History & Cloud Sync Status'
                  : 'Nhật ký thay đổi & Trạng thái đồng bộ Cloud'
              }
              subtitle={
                lastSyncedAt
                  ? `${isEn ? 'Last synced to Cloud:' : 'Đồng bộ Cloud gần nhất:'} ${new Date(
                      lastSyncedAt
                    ).toLocaleString(isEn ? 'en-US' : 'vi-VN')}`
                  : isEn
                  ? 'Changes are saved offline in IndexedDB. Click Cloud Sync to sync across devices.'
                  : 'Mọi thay đổi được lưu ngoại tuyến qua IndexedDB. Nhấn "Đồng bộ Cloud" để đồng bộ đa thiết bị.'
              }
              actions={
                <CompactButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={syncingCloud}
                  onClick={() => void handleSyncCloud()}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${syncingCloud ? 'animate-spin' : ''}`}
                  />
                  <span>{isEn ? 'Sync Now' : 'Đồng bộ ngay'}</span>
                </CompactButton>
              }
              noPadding
            >
              {!activeProject.auditLog || activeProject.auditLog.length === 0 ? (
                <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'No activity recorded for this bidding package yet.'
                    : 'Chưa có nhật ký thay đổi nào được ghi nhận cho gói thầu này.'}
                </div>
              ) : (
                <div className="divide-y divide-slate-200/60 dark:divide-white/[0.06]">
                  {activeProject.auditLog.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-col gap-1 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between text-xs"
                    >
                      <div className="min-w-0">
                        <p className="text-slate-900 dark:text-slate-100">{entry.detail}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {entry.actor || 'Người dùng'}
                          {entry.taskId ? ` · ${entry.taskId}` : ''}
                        </p>
                      </div>
                      <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 shrink-0">
                        {new Date(entry.at).toLocaleString(isEn ? 'en-US' : 'vi-VN')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </BentoCard>
          )}
        </>
      )}

      {/* Modals & Slideovers */}
      {projectModalOpen && (
        <BiddingProjectModal
          open={projectModalOpen}
          onClose={() => {
            setProjectModalOpen(false);
            setAiImportedDraft(null);
          }}
          editingProject={editingProject}
          initialDraft={aiImportedDraft}
          parties={parties}
          isEn={isEn}
          onSave={handleSaveProjectFromModal}
        />
      )}

      {aiImportOpen && (
        <BiddingAiImportModal
          open={aiImportOpen}
          onClose={() => setAiImportOpen(false)}
          aiProviders={aiProviders}
          selectedProviderId={selectedProviderId}
          selectedModel={selectedModel}
          isOnline={isOnline}
          isEn={isEn}
          onApplyParsedDraft={(draft) => {
            setEditingProject(null);
            setAiImportedDraft(draft);
            setProjectModalOpen(true);
          }}
          onDataChanged={onDataChanged}
        />
      )}

      {activeProject && (
        <BiddingTaskSlideover
          open={Boolean(selectedTaskInfo)}
          onClose={() => setSelectedTaskRef(null)}
          project={activeProject}
          task={selectedTaskInfo?.task || null}
          stageName={selectedTaskInfo?.stage.name || ''}
          libraryFiles={libraryFiles}
          docs={docs}
          isEn={isEn}
          onUpdateTask={async (patch) => {
            if (!selectedTaskInfo) return;
            await handleUpdateTask(
              selectedTaskInfo.stage.id,
              selectedTaskInfo.task.id,
              patch
            );
          }}
          onCreateDraftDoc={handleCreateDraftDoc}
          onOpenLinkedContracts={handleOpenLinkedContracts}
          onOpenCompare={() => onNavigate?.('compare')}
          onOpenAiReview={(task) => {
            setAiFocusTask(task);
            setAiModalOpen(true);
          }}
          onOpenDocInEditor={(docId) => onNavigate?.('editor', { docId })}
          onOpenLibrary={() => onNavigate?.('library')}
          onOpenAttachmentInViewer={handleOpenAttachmentInViewer}
          onOpenPdfSigner={() => onNavigate?.('viewer')}
        />
      )}

      {activeProject && aiModalOpen && (
        <BiddingAiReviewModal
          open={aiModalOpen}
          onClose={() => setAiModalOpen(false)}
          project={activeProject}
          focusTask={aiFocusTask}
          aiProviders={aiProviders}
          selectedProviderId={selectedProviderId}
          selectedModel={selectedModel}
          isOnline={isOnline}
          isEn={isEn}
          onSaveNotesToProject={async (notes) => {
            await persistProject({
              ...activeProject,
              aiReviewNotes: notes,
              auditLog: appendBiddingAuditEntry(activeProject, {
                action: 'ai-review',
                actor: actorName,
                taskId: aiFocusTask?.id,
                detail: aiFocusTask
                  ? `Lưu phân tích AI cho đầu việc ${aiFocusTask.id}`
                  : 'Lưu ghi chú rà soát AI cho gói thầu',
              }),
            });
          }}
          onDataChanged={onDataChanged}
        />
      )}

      <ConfirmModal
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        onConfirm={() => void handleDeleteProject()}
        variant="danger"
        title={isEn ? 'Delete Bidding Package' : 'Xóa hồ sơ gói thầu'}
        description={
          isEn
            ? `Delete "${activeProject?.packageName || ''}"? Linked contract dossiers in Contract Studio will remain intact.`
            : `Xóa gói thầu "${activeProject?.packageName || ''}"? Bộ hợp đồng đã liên kết trong Contract Studio vẫn được giữ nguyên.`
        }
        confirmLabel={isEn ? 'Delete' : 'Xóa gói thầu'}
      />

      <ConfirmModal
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={() => void handleResetDemo()}
        variant="warning"
        title={isEn ? 'Restore Demo Packages' : 'Khôi phục dữ liệu mẫu đấu thầu'}
        description={
          isEn
            ? 'Replace current bidding packages with the 2 built-in demo packages (7-stage open bidding & 4-step direct appointment)?'
            : 'Thay thế danh sách gói thầu hiện tại bằng 2 gói thầu mẫu chuẩn (Đấu thầu rộng rãi 7 giai đoạn & Chỉ định thầu rút gọn 4 bước)?'
        }
        confirmLabel={isEn ? 'Restore' : 'Khôi phục'}
      />
    </BasePage>
  );
}

// ============================================================================
// SUB-COMPONENT: COMPACT HIGH-DENSITY TASK ROW
// ============================================================================

function BiddingTaskRow({
  task,
  project,
  isEn,
  onSelect,
  onChangeStatus,
  onCreateDraft,
  onOpenContract,
}: {
  task: BiddingTask;
  project: BiddingProject;
  isEn: boolean;
  onSelect: () => void;
  onChangeStatus: (status: BiddingTaskStatus) => void;
  onCreateDraft: () => void;
  onOpenContract: () => void;
}) {
  const deliverable = getTaskDeliverableForPackage(task, project.packageType);
  const daysLeft = getDaysRemainingUntil(task.dueDate);
  const isOverdue =
    daysLeft !== null && daysLeft < 0 && task.status !== 'COMPLETED';

  return (
    <div className="py-2.5 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
      <button
        type="button"
        onClick={onSelect}
        className="flex-1 min-w-0 text-left space-y-1 group"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
            {task.id}
          </span>
          {task.role === 'BOTH' && (
            <span className="text-[10px] text-blue-600 dark:text-blue-400">
              · {isEn ? 'Dual' : '2 bên'}
            </span>
          )}
          <span
            className={`text-xs font-medium leading-snug group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors ${
              task.status === 'COMPLETED'
                ? 'text-slate-500 dark:text-slate-400 line-through'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {task.title}
          </span>
        </div>

        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
          {deliverable}
        </p>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-slate-500 dark:text-slate-400">
          {task.slaRule && (
            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
              <Clock className="h-3 w-3" />
              <span>{task.slaRule}</span>
            </span>
          )}
          {task.dueDate && (
            <span
              className={`font-mono-tabular ${
                isOverdue ? 'text-red-600 dark:text-red-400' : ''
              }`}
            >
              {isEn ? 'Due' : 'Hạn'}: {task.dueDate}
            </span>
          )}
          {task.assignee && <span>{task.assignee}</span>}
          {task.attachments.length > 0 && (
            <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-300 font-mono-tabular">
              <FolderArchive className="h-3 w-3" />
              <span>{task.attachments.length}</span>
            </span>
          )}
        </div>
      </button>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0 sm:pt-0.5">
        {task.templatePresetKey && (
          <CompactButton
            type="button"
            variant="ghost"
            size="xs"
            onClick={onCreateDraft}
            title={isEn ? 'Draft NĐ30 document' : 'Soạn nhanh văn bản NĐ 30/2020'}
          >
            <FilePlus2 className="h-3 w-3" />
            <span>{isEn ? 'Draft' : 'Soạn'}</span>
          </CompactButton>
        )}
        {task.actionHint === 'contract-studio' && (
          <CompactButton
            type="button"
            variant="ghost"
            size="xs"
            onClick={onOpenContract}
            title={isEn ? 'Open Contract Studio' : 'Mở bộ Hợp đồng'}
          >
            <FileSignature className="h-3 w-3" />
            <span>{isEn ? 'Contract' : 'Hợp đồng'}</span>
          </CompactButton>
        )}
        <div className="w-36">
          <AppSelect
            value={task.status}
            onValueChange={(v) => onChangeStatus(v as BiddingTaskStatus)}
            aria-label={`${task.id} status`}
          >
            {Object.values(BIDDING_TASK_STATUS_META).map((s) => (
              <option key={s.code} value={s.code}>
                {isEn ? s.labelEn : s.labelVi}
              </option>
            ))}
          </AppSelect>
        </div>
      </div>
    </div>
  );
}
