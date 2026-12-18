'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Inbox,
  Paperclip,
  Reply,
  RotateCcw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useI18n } from '@/lib/i18n/I18nProvider';
import {
  listDocs,
  listLibraryFiles,
  saveDoc,
  saveJob,
  saveLibraryFile,
  type LibraryFileRecord,
  type StoredDoc,
} from '@/lib/cache/offline-db';
import { listBiddingProjects } from '@/lib/bidding/bidding-store';
import type { BiddingProject } from '@/shared/bidding/schema';
import {
  deleteDispatchRecord,
  listDispatchRecords,
  resetDemoDispatchRecords,
  saveDispatchRecord,
} from '@/lib/dispatch/dispatch-store';
import {
  DISPATCH_STATUS_LABELS,
  DISPATCH_URGENCY_LABELS,
  buildDispatchBookSheets,
  buildReplyDocModelFromDispatch,
  collectDispatchDeadlines,
  computeDispatchSummary,
  formatNextDispatchNumber,
  getDispatchDaysRemaining,
  type DispatchDirection,
  type DispatchRecord,
  type DispatchStatus,
  type DispatchUrgency,
} from '@/shared/dispatch/schema';
import { exportSheetsToXlsx } from '@/shared/excel/excel-tools';
import { stageFileForViewer } from '@/lib/viewer/viewer-handoff';
import {
  BasePage,
  BentoCard,
  CompactButton,
  PageHeader,
} from '@/components/ui/BasePage';
import { TextArea, TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { ConfirmModal, Modal } from '@/components/ui/Overlays';

interface DispatchStudioViewProps {
  onNavigate?: (view: string, opts?: { docId?: string; subTab?: string }) => void;
  onDataChanged?: () => Promise<void>;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

export function DispatchStudioView({
  onNavigate,
  onDataChanged,
}: DispatchStudioViewProps) {
  const router = useRouter();
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<DispatchRecord[]>([]);
  const [biddingProjects, setBiddingProjects] = useState<BiddingProject[]>([]);
  const [docs, setDocs] = useState<StoredDoc[]>([]);
  const [libraryFiles, setLibraryFiles] = useState<LibraryFileRecord[]>([]);

  const [dirFilter, setDirFilter] = useState<'ALL' | DispatchDirection>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | DispatchStatus | 'OVERDUE'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [exporting, setExporting] = useState(false);

  // Add/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DispatchRecord>({
    id: '',
    direction: 'incoming',
    registerSeq: 1,
    registerCode: '',
    documentSymbol: '',
    docTypeLabel: 'Công văn',
    documentDate: new Date().toISOString().slice(0, 10),
    receivedOrSentDate: new Date().toISOString().slice(0, 10),
    title: '',
    senderOrReceiver: '',
    signer: '',
    assignee: '',
    dueDate: '',
    status: 'pending',
    urgency: 'normal',
    biddingProjectId: '',
    biddingPackageCode: '',
    linkedDocId: '',
    linkedDocTitle: '',
    linkedFileId: '',
    linkedFileName: '',
    notes: '',
  });

  // Confirmations
  const [deleteTarget, setDeleteTarget] = useState<DispatchRecord | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [loadedRecords, loadedBidding, loadedDocs, loadedFiles] =
        await Promise.all([
          listDispatchRecords(),
          listBiddingProjects(),
          listDocs(),
          listLibraryFiles(),
        ]);
      setRecords(loadedRecords);
      setBiddingProjects(loadedBidding);
      setDocs(loadedDocs);
      setLibraryFiles(loadedFiles);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tải Sổ Công văn');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const summary = useMemo(() => computeDispatchSummary(records), [records]);
  const deadlines = useMemo(() => collectDispatchDeadlines(records), [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records
      .filter((r) => {
        if (dirFilter !== 'ALL' && r.direction !== dirFilter) return false;
        if (statusFilter === 'OVERDUE') {
          if (r.status === 'done' || r.status === 'archived') return false;
          const d = getDispatchDaysRemaining(r.dueDate);
          if (d === null || d >= 0) return false;
        } else if (statusFilter !== 'ALL' && r.status !== statusFilter) {
          return false;
        }
        if (!q) return true;
        return (
          r.registerCode.toLowerCase().includes(q) ||
          r.documentSymbol.toLowerCase().includes(q) ||
          r.title.toLowerCase().includes(q) ||
          r.senderOrReceiver.toLowerCase().includes(q) ||
          (r.biddingPackageCode || '').toLowerCase().includes(q) ||
          (r.assignee || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.receivedOrSentDate || '').localeCompare(a.receivedOrSentDate || ''));
  }, [records, dirFilter, statusFilter, searchQuery]);

  const biddingOptions = useMemo(
    () => [
      { value: '', label: '— Không gắn gói thầu —' },
      ...biddingProjects.map((p) => ({
        value: p.id,
        label: `${p.packageCode || 'GÓI THẦU'} — ${p.packageName.slice(0, 52)}`,
      })),
    ],
    [biddingProjects]
  );

  const docOptions = useMemo(
    () => [
      { value: '', label: '— Không gắn văn bản Editor —' },
      ...docs.map((d) => ({
        value: d.id,
        label: d.title.slice(0, 64),
      })),
    ],
    [docs]
  );

  const fileOptions = useMemo(
    () => [
      { value: '', label: '— Không gắn tệp Thư viện —' },
      ...libraryFiles.map((f) => ({
        value: f.id,
        label: `${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB)`,
      })),
    ],
    [libraryFiles]
  );

  const openCreateModal = (direction: DispatchDirection) => {
    const today = new Date().toISOString().slice(0, 10);
    const numbering = formatNextDispatchNumber(records, direction);
    setEditingId(null);
    setDraft({
      id: `disp-${Date.now()}`,
      direction,
      registerSeq: numbering.nextSeq,
      registerCode: numbering.registerCode,
      documentSymbol: direction === 'outgoing' ? numbering.suggestedSymbol : '',
      docTypeLabel: 'Công văn',
      documentDate: today,
      receivedOrSentDate: today,
      title: '',
      senderOrReceiver: '',
      signer: '',
      assignee: '',
      dueDate: '',
      status: direction === 'incoming' ? 'pending' : 'processing',
      urgency: 'normal',
      biddingProjectId: '',
      biddingPackageCode: '',
      linkedDocId: '',
      linkedDocTitle: '',
      linkedFileId: '',
      linkedFileName: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (rec: DispatchRecord) => {
    setEditingId(rec.id);
    setDraft({ ...rec });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!draft.title.trim() || !draft.senderOrReceiver.trim()) {
      toast.error('Vui lòng nhập Trích yếu nội dung và Cơ quan gửi / Nơi nhận.');
      return;
    }
    const matchedPkg = biddingProjects.find((p) => p.id === draft.biddingProjectId);
    const matchedDoc = docs.find((d) => d.id === draft.linkedDocId);
    const matchedFile = libraryFiles.find((f) => f.id === draft.linkedFileId);

    const cleaned: DispatchRecord = {
      ...draft,
      registerCode: draft.registerCode.trim() || `${draft.direction === 'incoming' ? 'ĐẾN' : 'ĐI'}-${draft.registerSeq}`,
      documentSymbol: draft.documentSymbol.trim() || draft.registerCode,
      title: draft.title.trim(),
      senderOrReceiver: draft.senderOrReceiver.trim(),
      biddingProjectId: draft.biddingProjectId || undefined,
      biddingPackageCode: matchedPkg?.packageCode || draft.biddingPackageCode || undefined,
      linkedDocId: draft.linkedDocId || undefined,
      linkedDocTitle: matchedDoc?.title || draft.linkedDocTitle || undefined,
      linkedFileId: draft.linkedFileId || undefined,
      linkedFileName: matchedFile?.name || draft.linkedFileName || undefined,
    };

    const next = await saveDispatchRecord(cleaned);
    setRecords(next);
    setModalOpen(false);
    if (onDataChanged) await onDataChanged();
    toast.success(editingId ? 'Đã cập nhật sổ công văn.' : 'Đã ghi sổ công văn mới.');
  };

  const handleQuickMarkDone = async (rec: DispatchRecord) => {
    const next = await saveDispatchRecord({ ...rec, status: 'done' });
    setRecords(next);
    if (onDataChanged) await onDataChanged();
    toast.success(`Đã đánh dấu hoàn thành "${rec.registerCode}".`);
  };

  const handleReplyInEditor = async (incoming: DispatchRecord) => {
    try {
      const nextOut = formatNextDispatchNumber(records, 'outgoing');
      const { title, model } = buildReplyDocModelFromDispatch(
        incoming,
        nextOut.suggestedSymbol
      );
      const savedDoc = await saveDoc(
        {
          id: `doc-reply-${Date.now()}`,
          title,
          profileId: 'nd30-cong-van',
          model,
          version: 1,
          updatedAt: new Date().toISOString(),
          tags: [
            'Công văn trả lời',
            ...(incoming.biddingPackageCode ? [incoming.biddingPackageCode] : []),
          ],
        },
        `Phúc đáp ${incoming.documentSymbol}`
      );
      if (onDataChanged) await onDataChanged();
      if (onNavigate) onNavigate('editor', { docId: savedDoc.id });
      else router.push(`/editor?docId=${encodeURIComponent(savedDoc.id)}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể khởi tạo văn bản trả lời');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const next = await deleteDispatchRecord(deleteTarget.id);
    setRecords(next);
    setDeleteTarget(null);
    if (onDataChanged) await onDataChanged();
    toast.success('Đã xóa bản ghi công văn.');
  };

  const handleResetDemo = async () => {
    const seeded = await resetDemoDispatchRecords();
    setRecords(seeded);
    setResetConfirmOpen(false);
    if (onDataChanged) await onDataChanged();
    toast.success('Đã khôi phục dữ liệu mẫu Sổ Công văn.');
  };

  const handleExportXlsx = async () => {
    setExporting(true);
    try {
      const sheets = buildDispatchBookSheets(records);
      const blob = await exportSheetsToXlsx(sheets);
      const filename = `So-Cong-Van-Den-Di-${new Date().toISOString().slice(0, 10)}.xlsx`;
      triggerDownload(blob, filename);

      const saved = await saveLibraryFile({
        root: 'output',
        folder: 'Sổ Công văn',
        name: filename,
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        size: blob.size,
        format: 'xlsx',
        blob,
      });
      await saveJob({
        id: `job-disp-${Date.now()}`,
        opId: 'dispatch-export-xlsx',
        label: 'Xuất Sổ Công văn Đến / Đi (NĐ 30)',
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: `${summary.incomingCount} đến · ${summary.outgoingCount} đi`,
        outputSummary: filename,
        artifactFileId: saved.id,
        createdAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      });
      if (onDataChanged) await onDataChanged();
      toast.success(`Đã xuất & lưu "${filename}" vào Thư viện.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi xuất Excel Sổ Công văn');
    } finally {
      setExporting(false);
    }
  };

  const openLibraryFile = (fileId?: string) => {
    if (!fileId) return;
    const found = libraryFiles.find((f) => f.id === fileId);
    if (!found) {
      toast.error('Không tìm thấy tệp trong Thư viện.');
      return;
    }
    stageFileForViewer({
      file: found.blob,
      filename: found.name,
      mime: found.mime,
      sourceLabel: 'Sổ Công văn',
    });
    if (onNavigate) onNavigate('viewer');
    else router.push('/viewer');
  };

  const openLinkedDoc = (docId?: string) => {
    if (!docId) return;
    if (onNavigate) onNavigate('editor', { docId });
    else router.push(`/editor?docId=${encodeURIComponent(docId)}`);
  };

  const openBiddingModule = () => {
    if (onNavigate) onNavigate('bidding');
    else router.push('/bidding');
  };

  if (loading) {
    return (
      <BasePage>
        <div className="py-12 text-center text-xs text-slate-500">
          Đang tải Sổ Công văn Đến / Đi...
        </div>
      </BasePage>
    );
  }

  return (
    <BasePage>
      <PageHeader
        title={isEn ? 'Incoming & Outgoing Dispatch Book' : 'Sổ Công văn Đến / Đi'}
        subtitle={
          isEn
            ? 'Decree 30 numbering, SLA response deadlines, and links to Bidding packages, Editor docs & PDF Archive.'
            : 'Cấp số tự động theo Nghị định 30/2020, theo dõi hạn phản hồi SLA và liên kết Gói thầu — Văn bản — Thư viện.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <CompactButton
              variant="ghost"
              onClick={() => router.push('/guide/08-capacity-and-dispatch')}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Hướng dẫn</span>
            </CompactButton>
            <CompactButton
              variant="ghost"
              onClick={() => setResetConfirmOpen(true)}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Khôi phục mẫu</span>
            </CompactButton>
            <CompactButton
              variant="secondary"
              onClick={handleExportXlsx}
              disabled={exporting}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Xuất Sổ (.xlsx)</span>
            </CompactButton>
            <CompactButton
              variant="secondary"
              onClick={() => openCreateModal('incoming')}
            >
              <Inbox className="w-3.5 h-3.5" />
              <span>Vào sổ Đến</span>
            </CompactButton>
            <CompactButton
              variant="primary"
              onClick={() => openCreateModal('outgoing')}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Phát hành Đi</span>
            </CompactButton>
          </div>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <BentoCard bodyClassName="space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Công văn Đến</span>
            <ArrowDownLeft className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="text-base font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
            {summary.incomingCount} văn bản
          </div>
          <div className="text-[11px] text-slate-500">
            Tiếp nhận & phân công xử lý
          </div>
        </BentoCard>

        <BentoCard bodyClassName="space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Công văn Đi</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-base font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
            {summary.outgoingCount} văn bản
          </div>
          <div className="text-[11px] text-slate-500">
            Cấp số ký hiệu theo năm
          </div>
        </BentoCard>

        <BentoCard bodyClassName="space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Theo dõi Hạn xử lý (SLA)</span>
            <CalendarClock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="text-base font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
            {summary.pendingOrProcessingCount} đang mở
          </div>
          <div
            className={`text-[11px] font-mono-tabular ${
              summary.overdueCount > 0
                ? 'text-red-600 dark:text-red-400'
                : summary.dueSoonCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {summary.overdueCount} quá hạn · {summary.dueSoonCount} sắp đến hạn (≤7d)
          </div>
        </BentoCard>

        <BentoCard bodyClassName="space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Liên kết Gói thầu</span>
            <GitBranch className="w-3.5 h-3.5" />
          </div>
          <div className="text-base font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
            {summary.linkedBiddingCount}/{summary.totalCount} hồ sơ
          </div>
          <div className="text-[11px] text-slate-500">
            Truy vết văn bản theo mã E-TBMT
          </div>
        </BentoCard>
      </div>

      {/* Deadline Alert Strip (if any overdue or due soon) */}
      {deadlines.length > 0 && (
        <BentoCard className="mb-4" bodyClassName="space-y-2">
          <div className="flex items-center gap-2 text-xs font-medium text-amber-700 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Công văn cần ưu tiên xử lý / trả lời ({deadlines.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {deadlines.slice(0, 4).map((item) => (
              <div
                key={item.record.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular font-medium text-slate-900 dark:text-slate-100">
                      {item.record.documentSymbol}
                    </span>
                    <span
                      className={`text-[11px] font-mono-tabular ${
                        item.isOverdue
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {item.isOverdue
                        ? `Quá hạn ${Math.abs(item.daysRemaining)} ngày`
                        : item.daysRemaining === 0
                          ? 'Hết hạn hôm nay'
                          : `Còn ${item.daysRemaining} ngày`}
                    </span>
                  </div>
                  <div className="truncate text-slate-600 dark:text-slate-300">
                    {item.record.title}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {item.record.direction === 'incoming' && (
                    <CompactButton
                      variant="secondary"
                      onClick={() => void handleReplyInEditor(item.record)}
                    >
                      <Reply className="w-3.5 h-3.5" />
                      <span>Trả lời</span>
                    </CompactButton>
                  )}
                  <CompactButton
                    variant="ghost"
                    onClick={() => void handleQuickMarkDone(item.record)}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Xong</span>
                  </CompactButton>
                </div>
              </div>
            ))}
          </div>
        </BentoCard>
      )}

      {/* Filter & Dispatch Register Table */}
      <BentoCard bodyClassName="space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <CompactButton
              variant={dirFilter === 'ALL' ? 'primary' : 'secondary'}
              onClick={() => setDirFilter('ALL')}
            >
              Tất cả ({summary.totalCount})
            </CompactButton>
            <CompactButton
              variant={dirFilter === 'incoming' ? 'primary' : 'secondary'}
              onClick={() => setDirFilter('incoming')}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>Sổ Đến ({summary.incomingCount})</span>
            </CompactButton>
            <CompactButton
              variant={dirFilter === 'outgoing' ? 'primary' : 'secondary'}
              onClick={() => setDirFilter('outgoing')}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Sổ Đi ({summary.outgoingCount})</span>
            </CompactButton>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-60">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <TextInput
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm số hiệu, trích yếu, E-TBMT..."
                maxLength={120}
                className="pl-8"
              />
            </div>

            <div className="w-48">
              <AppSelect
                aria-label="Lọc theo trạng thái"
                value={statusFilter}
                onValueChange={(v) =>
                  setStatusFilter(v as 'ALL' | DispatchStatus | 'OVERDUE')
                }
              >
                <option value="ALL">Mọi trạng thái</option>
                <option value="OVERDUE">Đang quá hạn SLA</option>
                <option value="pending">Chờ tiếp nhận</option>
                <option value="processing">Đang xử lý</option>
                <option value="done">Đã hoàn thành</option>
                <option value="archived">Đã lưu hồ sơ</option>
              </AppSelect>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2 px-3 font-medium">Số sổ / Ký hiệu</th>
                <th className="py-2 px-3 font-medium">Trích yếu & Cơ quan</th>
                <th className="py-2 px-3 font-medium">Liên kết hồ sơ</th>
                <th className="py-2 px-3 font-medium">Hạn xử lý / Trạng thái</th>
                <th className="py-2 px-3 font-medium text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Chưa có văn bản nào khớp bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => {
                  const days = getDispatchDaysRemaining(rec.dueDate);
                  const isOverdue =
                    days !== null &&
                    days < 0 &&
                    rec.status !== 'done' &&
                    rec.status !== 'archived';
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        <div className="flex items-center gap-1 font-mono-tabular font-medium text-slate-900 dark:text-slate-100">
                          {rec.direction === 'incoming' ? (
                            <ArrowDownLeft className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          )}
                          <span>{rec.registerCode}</span>
                        </div>
                        <div className="font-mono-tabular text-[11px] text-slate-600 dark:text-slate-400">
                          {rec.documentSymbol} · {rec.docTypeLabel}
                        </div>
                        <div className="font-mono-tabular text-[11px] text-slate-500">
                          Ngày: {rec.receivedOrSentDate}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top max-w-md">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {rec.title}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {rec.direction === 'incoming' ? 'Từ: ' : 'Gửi: '}
                          <span className="text-slate-700 dark:text-slate-300">
                            {rec.senderOrReceiver}
                          </span>
                          {rec.assignee ? ` · Xử lý: ${rec.assignee}` : ''}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top space-y-1">
                        {rec.biddingPackageCode && (
                          <div>
                            <button
                              type="button"
                              onClick={openBiddingModule}
                              className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              <GitBranch className="w-3 h-3" />
                              {rec.biddingPackageCode}
                            </button>
                          </div>
                        )}
                        {rec.linkedDocId && (
                          <div>
                            <button
                              type="button"
                              onClick={() => openLinkedDoc(rec.linkedDocId)}
                              className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 hover:text-blue-600 hover:underline"
                            >
                              <FileText className="w-3 h-3" />
                              {rec.linkedDocTitle || 'Mở trong Editor'}
                            </button>
                          </div>
                        )}
                        {rec.linkedFileId && (
                          <div>
                            <button
                              type="button"
                              onClick={() => openLibraryFile(rec.linkedFileId)}
                              className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 hover:text-blue-600 hover:underline"
                            >
                              <Paperclip className="w-3 h-3" />
                              {rec.linkedFileName || 'Xem tệp Thư viện'}
                            </button>
                          </div>
                        )}
                        {!rec.biddingPackageCode && !rec.linkedDocId && !rec.linkedFileId && (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        <div
                          className={`text-[11px] ${
                            rec.status === 'done'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : isOverdue
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {DISPATCH_STATUS_LABELS[rec.status]}
                        </div>
                        {rec.dueDate && (
                          <div
                            className={`text-[11px] font-mono-tabular ${
                              isOverdue ? 'text-red-600 dark:text-red-400' : 'text-slate-500'
                            }`}
                          >
                            Hạn: {rec.dueDate}
                          </div>
                        )}
                        {rec.urgency !== 'normal' && (
                          <div className="text-[11px] text-amber-600 dark:text-amber-400">
                            Độ khẩn: {DISPATCH_URGENCY_LABELS[rec.urgency]}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {rec.direction === 'incoming' && (
                            <CompactButton
                              variant="ghost"
                              onClick={() => void handleReplyInEditor(rec)}
                            >
                              <Reply className="w-3.5 h-3.5" />
                              <span>Trả lời</span>
                            </CompactButton>
                          )}
                          <CompactButton
                            variant="ghost"
                            onClick={() => openEditModal(rec)}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Sửa</span>
                          </CompactButton>
                          <CompactButton
                            variant="danger"
                            onClick={() => setDeleteTarget(rec)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Xóa</span>
                          </CompactButton>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </BentoCard>

      {/* Modal: Add / Edit Dispatch */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingId
            ? 'Cập nhật Sổ Công văn'
            : draft.direction === 'incoming'
              ? 'Vào Sổ Công văn Đến'
              : 'Phát hành Công văn Đi'
        }
        maxWidthClass="max-w-2xl"
        footer={
          <div className="flex justify-end gap-2">
            <CompactButton variant="ghost" onClick={() => setModalOpen(false)}>
              Hủy
            </CompactButton>
            <CompactButton variant="primary" onClick={handleSave}>
              Lưu sổ công văn
            </CompactButton>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Số sổ ({draft.direction === 'incoming' ? 'Đến' : 'Đi'})
              </label>
              <TextInput
                value={draft.registerCode}
                onChange={(e) => setDraft((d) => ({ ...d, registerCode: e.target.value }))}
                maxLength={60}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Số, ký hiệu văn bản (NĐ 30)
              </label>
              <TextInput
                value={draft.documentSymbol}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, documentSymbol: e.target.value }))
                }
                placeholder="VD: 18/2026/CV-MK"
                maxLength={80}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Loại văn bản
              </label>
              <AppSelect
                aria-label="Loại văn bản"
                value={draft.docTypeLabel}
                onValueChange={(v) => setDraft((d) => ({ ...d, docTypeLabel: v }))}
              >
                <option value="Công văn">Công văn</option>
                <option value="Tờ trình">Tờ trình</option>
                <option value="Quyết định">Quyết định</option>
                <option value="Thông báo">Thông báo</option>
                <option value="Báo cáo">Báo cáo</option>
                <option value="Biên bản">Biên bản</option>
                <option value="Hồ sơ mời/dự thầu">Hồ sơ mời/dự thầu</option>
              </AppSelect>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
              Trích yếu nội dung *
            </label>
            <TextInput
              value={draft.title}
              onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
              maxLength={400}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                {draft.direction === 'incoming' ? 'Cơ quan gửi đến *' : 'Nơi nhận văn bản *'}
              </label>
              <TextInput
                value={draft.senderOrReceiver}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, senderOrReceiver: e.target.value }))
                }
                maxLength={240}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Người / Bộ phận phụ trách
              </label>
              <TextInput
                value={draft.assignee || ''}
                onChange={(e) => setDraft((d) => ({ ...d, assignee: e.target.value }))}
                maxLength={140}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Ngày ban hành
              </label>
              <TextInput
                type="date"
                value={draft.documentDate}
                onChange={(e) => setDraft((d) => ({ ...d, documentDate: e.target.value }))}
                maxLength={10}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                {draft.direction === 'incoming' ? 'Ngày đến sổ' : 'Ngày phát hành'}
              </label>
              <TextInput
                type="date"
                value={draft.receivedOrSentDate}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, receivedOrSentDate: e.target.value }))
                }
                maxLength={10}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Hạn xử lý / Trả lời (SLA)
              </label>
              <TextInput
                type="date"
                value={draft.dueDate || ''}
                onChange={(e) => setDraft((d) => ({ ...d, dueDate: e.target.value }))}
                maxLength={10}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Trạng thái xử lý
              </label>
              <AppSelect
                aria-label="Trạng thái xử lý"
                value={draft.status}
                onValueChange={(v) => setDraft((d) => ({ ...d, status: v as DispatchStatus }))}
              >
                <option value="pending">Chờ tiếp nhận / Phân công</option>
                <option value="processing">Đang xử lý</option>
                <option value="done">Đã hoàn thành / Trả lời</option>
                <option value="archived">Đã lưu hồ sơ</option>
              </AppSelect>
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Độ khẩn (NĐ 30)
              </label>
              <AppSelect
                aria-label="Độ khẩn"
                value={draft.urgency}
                onValueChange={(v) =>
                  setDraft((d) => ({ ...d, urgency: v as DispatchUrgency }))
                }
              >
                <option value="normal">Thường</option>
                <option value="khan">Khẩn</option>
                <option value="thuong-khan">Thượng khẩn</option>
                <option value="hoa-toc">Hỏa tốc</option>
              </AppSelect>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Liên kết Gói thầu
              </label>
              <AppSelect
                aria-label="Liên kết Gói thầu"
                value={draft.biddingProjectId || ''}
                onValueChange={(v) =>
                  setDraft((d) => ({ ...d, biddingProjectId: v }))
                }
              >
                {biddingOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </AppSelect>
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Văn bản trong Editor
              </label>
              <AppSelect
                aria-label="Văn bản trong Editor"
                value={draft.linkedDocId || ''}
                onValueChange={(v) => setDraft((d) => ({ ...d, linkedDocId: v }))}
              >
                {docOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </AppSelect>
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Tệp scan / PDF trong Thư viện
              </label>
              <AppSelect
                aria-label="Tệp trong Thư viện"
                value={draft.linkedFileId || ''}
                onValueChange={(v) => setDraft((d) => ({ ...d, linkedFileId: v }))}
              >
                {fileOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </AppSelect>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
              Ghi chú chỉ đạo / Xử lý
            </label>
            <TextArea
              value={draft.notes || ''}
              onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
              rows={2}
              maxLength={600}
            />
          </div>
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Xác nhận xóa công văn"
        description={`Bạn có chắc muốn xóa "${deleteTarget?.registerCode || ''}" khỏi Sổ Công văn?`}
        variant="danger"
        confirmLabel="Xóa"
        onConfirm={handleConfirmDelete}
      />

      <ConfirmModal
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        title="Khôi phục dữ liệu mẫu"
        description="Khôi phục lại 5 công văn Đến/Đi mẫu? Các công văn bạn đã nhập sẽ bị thay thế."
        variant="warning"
        confirmLabel="Khôi phục"
        onConfirm={handleResetDemo}
      />
    </BasePage>
  );
}
