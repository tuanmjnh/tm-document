'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Briefcase,
  Building2,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  FileText,
  Landmark,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useI18n } from '@/lib/i18n/I18nProvider';
import {
  listLibraryFiles,
  saveDoc,
  saveJob,
  saveLibraryFile,
  type LibraryFileRecord,
} from '@/lib/cache/offline-db';
import { listContractParties } from '@/lib/contracts/contract-store';
import {
  loadCapacityProfile,
  resetDemoCapacityProfile,
  saveCapacityProfile,
} from '@/lib/capacity/capacity-store';
import { formatBiddingMoney } from '@/shared/bidding/schema';
import {
  CAPACITY_CONTRACT_ROLE_LABELS,
  CAPACITY_PACKAGE_LABELS,
  buildEhsmtCapacityDocModel,
  buildEhsmtCapacityExportSheets,
  computeCapacitySummary,
  getPersonnelCertExpiryStatus,
  type CapacityPackageCategory,
  type CapacityProfile,
  type ContractRole,
  type FinancialYearRecord,
  type KeyPersonnelRecord,
  type SimilarContractRecord,
} from '@/shared/capacity/schema';
import { exportSheetsToXlsx } from '@/shared/excel/excel-tools';
import { renderDocModel } from '@/shared/engine/renderers';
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

type CapacityTab = 'contracts' | 'personnel' | 'finance';

interface CapacityStudioViewProps {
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

export function CapacityStudioView({
  onNavigate,
  onDataChanged,
}: CapacityStudioViewProps) {
  const router = useRouter();
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<CapacityProfile | null>(null);
  const [libraryFiles, setLibraryFiles] = useState<LibraryFileRecord[]>([]);
  const [activeTab, setActiveTab] = useState<CapacityTab>('contracts');
  const [searchQuery, setSearchQuery] = useState('');
  const [pkgFilter, setPkgFilter] = useState<'ALL' | CapacityPackageCategory>('ALL');
  const [certFilter, setCertFilter] = useState<'ALL' | 'ALERT'>('ALL');
  const [busyExport, setBusyExport] = useState<'xlsx' | 'docx' | 'editor' | null>(null);

  // Company profile modal
  const [companyModalOpen, setCompanyModalOpen] = useState(false);
  const [companyDraft, setCompanyDraft] = useState({
    companyName: '',
    taxCode: '',
    egpCode: '',
    address: '',
    representativeName: '',
    representativeTitle: '',
  });

  // Contract modal
  const [contractModalOpen, setContractModalOpen] = useState(false);
  const [editingContractId, setEditingContractId] = useState<string | null>(null);
  const [contractDraft, setContractDraft] = useState<SimilarContractRecord>({
    id: '',
    contractNumber: '',
    projectName: '',
    investorName: '',
    packageType: 'GOODS',
    contractValue: 0,
    currencyCode: 'VND',
    participationPct: 100,
    role: 'independent',
    signedDate: '',
    completionDate: '',
    status: 'completed',
    linkedFileId: '',
    linkedFileName: '',
    notes: '',
  });

  // Personnel modal
  const [personModalOpen, setPersonModalOpen] = useState(false);
  const [editingPersonId, setEditingPersonId] = useState<string | null>(null);
  const [personDraft, setPersonDraft] = useState<KeyPersonnelRecord>({
    id: '',
    fullName: '',
    positionRole: '',
    degree: '',
    yearsExperience: 5,
    certificateName: '',
    certificateCode: '',
    issuedBy: '',
    expiryDate: '',
    linkedFileId: '',
    linkedFileName: '',
    notes: '',
  });

  // Finance modal
  const [financeModalOpen, setFinanceModalOpen] = useState(false);
  const [editingFinanceId, setEditingFinanceId] = useState<string | null>(null);
  const [financeDraft, setFinanceDraft] = useState<FinancialYearRecord>({
    id: '',
    year: new Date().getFullYear() - 1,
    revenueTotal: 0,
    revenueCoreBusiness: 0,
    netWorth: 0,
    profitAfterTax: 0,
    liquidAssets: 0,
    shortTermDebt: 0,
    creditFacilityLimit: 0,
    bankName: '',
    taxCleared: true,
    notes: '',
  });

  // Confirmations
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'contract' | 'person' | 'finance';
    id: string;
    label: string;
  } | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [loaded, files] = await Promise.all([
        loadCapacityProfile(),
        listLibraryFiles(),
      ]);
      setProfile(loaded);
      setLibraryFiles(files);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tải hồ sơ năng lực');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const summary = useMemo(() => {
    if (!profile) return null;
    return computeCapacitySummary(profile);
  }, [profile]);

  const filteredContracts = useMemo(() => {
    if (!profile) return [];
    const q = searchQuery.trim().toLowerCase();
    return profile.similarContracts.filter((c) => {
      if (pkgFilter !== 'ALL' && c.packageType !== pkgFilter) return false;
      if (!q) return true;
      return (
        c.contractNumber.toLowerCase().includes(q) ||
        c.projectName.toLowerCase().includes(q) ||
        c.investorName.toLowerCase().includes(q)
      );
    });
  }, [profile, pkgFilter, searchQuery]);

  const filteredPersonnel = useMemo(() => {
    if (!profile) return [];
    const q = searchQuery.trim().toLowerCase();
    return profile.personnel.filter((p) => {
      if (certFilter === 'ALERT') {
        const st = getPersonnelCertExpiryStatus(p).status;
        if (st !== 'expiring_soon' && st !== 'expired') return false;
      }
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.positionRole.toLowerCase().includes(q) ||
        (p.certificateName || '').toLowerCase().includes(q)
      );
    });
  }, [profile, certFilter, searchQuery]);

  const sortedFinancialYears = useMemo(() => {
    if (!profile) return [];
    return [...profile.financialYears].sort((a, b) => b.year - a.year);
  }, [profile]);

  const libraryFileOptions = useMemo(
    () => [
      { value: '', label: isEn ? '— No attached file —' : '— Chưa gắn tệp minh chứng —' },
      ...libraryFiles.map((f) => ({
        value: f.id,
        label: `${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB)`,
      })),
    ],
    [libraryFiles, isEn]
  );

  const persistProfile = async (next: CapacityProfile) => {
    const saved = await saveCapacityProfile(next);
    setProfile(saved);
    if (onDataChanged) await onDataChanged();
  };

  const handleSyncSelfParty = async () => {
    if (!profile) return;
    try {
      const parties = await listContractParties();
      const selfParty = parties.find((p) => p.isDefaultSelf) || parties[0];
      if (!selfParty) {
        toast.info('Chưa có đối tác mặc định trong Sổ đối tác Hợp đồng.');
        return;
      }
      await persistProfile({
        ...profile,
        companyName: selfParty.name || profile.companyName,
        taxCode: selfParty.taxCode || profile.taxCode,
        address: selfParty.address || profile.address,
        representativeName: selfParty.representativeName || profile.representativeName,
        representativeTitle: selfParty.representativeTitle || profile.representativeTitle,
      });
      toast.success(`Đã đồng bộ thông tin từ "${selfParty.name}"`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi đồng bộ đối tác');
    }
  };

  const handleOpenCompanyModal = () => {
    if (!profile) return;
    setCompanyDraft({
      companyName: profile.companyName || '',
      taxCode: profile.taxCode || '',
      egpCode: profile.egpCode || '',
      address: profile.address || '',
      representativeName: profile.representativeName || '',
      representativeTitle: profile.representativeTitle || '',
    });
    setCompanyModalOpen(true);
  };

  const handleSaveCompany = async () => {
    if (!profile) return;
    if (!companyDraft.companyName.trim()) {
      toast.error('Vui lòng nhập tên nhà thầu.');
      return;
    }
    await persistProfile({
      ...profile,
      companyName: companyDraft.companyName.trim(),
      taxCode: companyDraft.taxCode.trim(),
      egpCode: companyDraft.egpCode.trim(),
      address: companyDraft.address.trim(),
      representativeName: companyDraft.representativeName.trim(),
      representativeTitle: companyDraft.representativeTitle.trim(),
    });
    setCompanyModalOpen(false);
    toast.success('Đã cập nhật thông tin pháp nhân nhà thầu.');
  };

  // --- Contract CRUD ---
  const openAddContract = () => {
    setEditingContractId(null);
    setContractDraft({
      id: `cap-hd-${Date.now()}`,
      contractNumber: '',
      projectName: '',
      investorName: '',
      packageType: 'GOODS',
      contractValue: 0,
      currencyCode: 'VND',
      participationPct: 100,
      role: 'independent',
      signedDate: new Date().toISOString().slice(0, 10),
      completionDate: '',
      status: 'completed',
      linkedFileId: '',
      linkedFileName: '',
      notes: '',
    });
    setContractModalOpen(true);
  };

  const openEditContract = (item: SimilarContractRecord) => {
    setEditingContractId(item.id);
    setContractDraft({ ...item });
    setContractModalOpen(true);
  };

  const handleSaveContract = async () => {
    if (!profile) return;
    if (!contractDraft.contractNumber.trim() || !contractDraft.projectName.trim()) {
      toast.error('Vui lòng nhập Số hợp đồng và Tên gói thầu tương tự.');
      return;
    }
    const matchedFile = libraryFiles.find((f) => f.id === contractDraft.linkedFileId);
    const cleaned: SimilarContractRecord = {
      ...contractDraft,
      contractNumber: contractDraft.contractNumber.trim(),
      projectName: contractDraft.projectName.trim(),
      investorName: contractDraft.investorName.trim() || 'Chủ đầu tư',
      linkedFileId: contractDraft.linkedFileId || undefined,
      linkedFileName: matchedFile?.name || contractDraft.linkedFileName || undefined,
    };
    const nextList = editingContractId
      ? profile.similarContracts.map((c) => (c.id === editingContractId ? cleaned : c))
      : [cleaned, ...profile.similarContracts];
    await persistProfile({ ...profile, similarContracts: nextList });
    setContractModalOpen(false);
    toast.success(editingContractId ? 'Đã cập nhật hợp đồng tương tự.' : 'Đã thêm hợp đồng tương tự.');
  };

  // --- Personnel CRUD ---
  const openAddPerson = () => {
    setEditingPersonId(null);
    setPersonDraft({
      id: `cap-ns-${Date.now()}`,
      fullName: '',
      positionRole: '',
      degree: '',
      yearsExperience: 5,
      certificateName: '',
      certificateCode: '',
      issuedBy: '',
      expiryDate: '',
      linkedFileId: '',
      linkedFileName: '',
      notes: '',
    });
    setPersonModalOpen(true);
  };

  const openEditPerson = (item: KeyPersonnelRecord) => {
    setEditingPersonId(item.id);
    setPersonDraft({ ...item });
    setPersonModalOpen(true);
  };

  const handleSavePerson = async () => {
    if (!profile) return;
    if (!personDraft.fullName.trim() || !personDraft.positionRole.trim()) {
      toast.error('Vui lòng nhập Họ tên và Vị trí đề xuất.');
      return;
    }
    const matchedFile = libraryFiles.find((f) => f.id === personDraft.linkedFileId);
    const cleaned: KeyPersonnelRecord = {
      ...personDraft,
      fullName: personDraft.fullName.trim(),
      positionRole: personDraft.positionRole.trim(),
      linkedFileId: personDraft.linkedFileId || undefined,
      linkedFileName: matchedFile?.name || personDraft.linkedFileName || undefined,
    };
    const nextList = editingPersonId
      ? profile.personnel.map((p) => (p.id === editingPersonId ? cleaned : p))
      : [cleaned, ...profile.personnel];
    await persistProfile({ ...profile, personnel: nextList });
    setPersonModalOpen(false);
    toast.success(editingPersonId ? 'Đã cập nhật nhân sự chủ chốt.' : 'Đã thêm nhân sự chủ chốt.');
  };

  // --- Finance CRUD ---
  const openAddFinance = () => {
    setEditingFinanceId(null);
    setFinanceDraft({
      id: `cap-fy-${Date.now()}`,
      year: new Date().getFullYear() - 1,
      revenueTotal: 0,
      revenueCoreBusiness: 0,
      netWorth: 0,
      profitAfterTax: 0,
      liquidAssets: 0,
      shortTermDebt: 0,
      creditFacilityLimit: 0,
      bankName: '',
      taxCleared: true,
      notes: '',
    });
    setFinanceModalOpen(true);
  };

  const openEditFinance = (item: FinancialYearRecord) => {
    setEditingFinanceId(item.id);
    setFinanceDraft({ ...item });
    setFinanceModalOpen(true);
  };

  const handleSaveFinance = async () => {
    if (!profile) return;
    const nextList = editingFinanceId
      ? profile.financialYears.map((f) => (f.id === editingFinanceId ? financeDraft : f))
      : [financeDraft, ...profile.financialYears];
    await persistProfile({ ...profile, financialYears: nextList });
    setFinanceModalOpen(false);
    toast.success(editingFinanceId ? 'Đã cập nhật số liệu tài chính.' : 'Đã thêm năm tài chính.');
  };

  const handleConfirmDelete = async () => {
    if (!profile || !deleteTarget) return;
    if (deleteTarget.kind === 'contract') {
      await persistProfile({
        ...profile,
        similarContracts: profile.similarContracts.filter((c) => c.id !== deleteTarget.id),
      });
    } else if (deleteTarget.kind === 'person') {
      await persistProfile({
        ...profile,
        personnel: profile.personnel.filter((p) => p.id !== deleteTarget.id),
      });
    } else {
      await persistProfile({
        ...profile,
        financialYears: profile.financialYears.filter((f) => f.id !== deleteTarget.id),
      });
    }
    setDeleteTarget(null);
    toast.success('Đã xóa bản ghi.');
  };

  const handleOpenProofFile = async (fileId?: string) => {
    if (!fileId) return;
    const found = libraryFiles.find((f) => f.id === fileId);
    if (!found) {
      toast.error('Không tìm thấy tệp minh chứng trong Thư viện.');
      return;
    }
    stageFileForViewer({
      file: found.blob,
      filename: found.name,
      mime: found.mime,
      sourceLabel: 'Hồ sơ năng lực',
    });
    if (onNavigate) onNavigate('viewer');
    else router.push('/viewer');
  };

  // --- Exports ---
  const handleExportXlsx = async () => {
    if (!profile) return;
    setBusyExport('xlsx');
    try {
      const sheets = buildEhsmtCapacityExportSheets(profile);
      const blob = await exportSheetsToXlsx(sheets);
      const filename = `Ho-So-Nang-Luc-EHSDT-${new Date().toISOString().slice(0, 10)}.xlsx`;
      triggerDownload(blob, filename);

      const saved = await saveLibraryFile({
        root: 'output',
        folder: 'Hồ sơ năng lực',
        name: filename,
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        size: blob.size,
        format: 'xlsx',
        blob,
      });
      await saveJob({
        id: `job-cap-xlsx-${Date.now()}`,
        opId: 'capacity-export-xlsx',
        label: `Xuất bảng kê E-HSDT (${profile.companyName})`,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: `${profile.similarContracts.length} HĐ · ${profile.personnel.length} nhân sự`,
        outputSummary: filename,
        artifactFileId: saved.id,
        createdAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      });
      if (onDataChanged) await onDataChanged();
      toast.success(`Đã xuất & lưu "${filename}" vào Thư viện.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi xuất file Excel');
    } finally {
      setBusyExport(null);
    }
  };

  const handleExportDocx = async () => {
    if (!profile) return;
    setBusyExport('docx');
    try {
      const model = buildEhsmtCapacityDocModel(profile);
      const rendered = await renderDocModel(model, 'docx');
      const filename = `Bang-Ke-Nang-Luc-${new Date().toISOString().slice(0, 10)}.docx`;
      triggerDownload(rendered.blob, filename);

      const saved = await saveLibraryFile({
        root: 'output',
        folder: 'Hồ sơ năng lực',
        name: filename,
        mime: rendered.mime,
        size: rendered.blob.size,
        format: 'docx',
        blob: rendered.blob,
      });
      await saveJob({
        id: `job-cap-docx-${Date.now()}`,
        opId: 'capacity-export-docx',
        label: `Xuất hồ sơ năng lực Word (${profile.companyName})`,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: `${profile.similarContracts.length} HĐ tương tự`,
        outputSummary: filename,
        artifactFileId: saved.id,
        createdAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      });
      if (onDataChanged) await onDataChanged();
      toast.success(`Đã xuất & lưu "${filename}" vào Thư viện.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi xuất file Word');
    } finally {
      setBusyExport(null);
    }
  };

  const handleOpenInEditor = async () => {
    if (!profile) return;
    setBusyExport('editor');
    try {
      const model = buildEhsmtCapacityDocModel(profile);
      const saved = await saveDoc(
        {
          id: `doc-capacity-${Date.now()}`,
          title: model.meta.title || 'Bảng kê năng lực nhà thầu',
          profileId: 'nd30-cong-van',
          model,
          version: 1,
          updatedAt: new Date().toISOString(),
          tags: ['Năng lực nhà thầu', 'E-HSDT'],
        },
        'Khởi tạo từ Hồ sơ Năng lực Nhà thầu'
      );
      if (onDataChanged) await onDataChanged();
      if (onNavigate) onNavigate('editor', { docId: saved.id });
      else router.push(`/editor?docId=${encodeURIComponent(saved.id)}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể mở trong Editor');
    } finally {
      setBusyExport(null);
    }
  };

  const handleResetDemo = async () => {
    const demo = await resetDemoCapacityProfile();
    setProfile(demo);
    setResetConfirmOpen(false);
    if (onDataChanged) await onDataChanged();
    toast.success('Đã khôi phục dữ liệu mẫu Hồ sơ năng lực.');
  };

  if (loading || !profile || !summary) {
    return (
      <BasePage>
        <div className="py-12 text-center text-xs text-slate-500">
          Đang tải Hồ sơ Năng lực Nhà thầu...
        </div>
      </BasePage>
    );
  }

  return (
    <BasePage>
      <PageHeader
        title={isEn ? 'Contractor Capacity Dossier' : 'Hồ sơ Năng lực Nhà thầu'}
        subtitle={
          isEn
            ? 'Manage similar contracts, key personnel certificates, and 3-year financial metrics for E-HSDT bids.'
            : 'Quản lý hợp đồng tương tự, chứng chỉ nhân sự chủ chốt và năng lực tài chính phục vụ dự thầu E-HSDT.'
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
              disabled={busyExport !== null}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Xuất bảng E-HSDT (.xlsx)</span>
            </CompactButton>
            <CompactButton
              variant="secondary"
              onClick={handleExportDocx}
              disabled={busyExport !== null}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Xuất Word (.docx)</span>
            </CompactButton>
            <CompactButton
              variant="primary"
              onClick={handleOpenInEditor}
              disabled={busyExport !== null}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Mở trong Editor</span>
            </CompactButton>
          </div>
        }
      />

      {/* Company Legal Header */}
      <BentoCard
        className="mb-4"
        bodyClassName="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {profile.companyName}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            MST: <span className="font-mono-tabular text-slate-700 dark:text-slate-200">{profile.taxCode || 'Chưa nhập'}</span>
            {' · '}Mã e-GP:{' '}
            <span className="font-mono-tabular text-slate-700 dark:text-slate-200">{profile.egpCode || 'Chưa nhập'}</span>
            {profile.representativeName ? ` · Đại diện: ${profile.representativeName} (${profile.representativeTitle || 'Giám đốc'})` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <CompactButton variant="ghost" onClick={handleSyncSelfParty}>
            Đồng bộ từ Sổ đối tác
          </CompactButton>
          <CompactButton variant="secondary" onClick={handleOpenCompanyModal}>
            <Edit3 className="w-3.5 h-3.5" />
            <span>Sửa thông tin pháp nhân</span>
          </CompactButton>
        </div>
      </BentoCard>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <BentoCard bodyClassName="space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Hợp đồng tương tự</span>
            <Briefcase className="w-3.5 h-3.5" />
          </div>
          <div className="text-base font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
            {summary.completedContracts}/{summary.totalContracts} hoàn thành
          </div>
          <div className="text-[11px] text-slate-500 font-mono-tabular">
            Lớn nhất: {formatBiddingMoney(summary.maxSingleContractVnd, 'VND')}
          </div>
        </BentoCard>

        <BentoCard bodyClassName="space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Nhân sự & Chứng chỉ</span>
            <Users className="w-3.5 h-3.5" />
          </div>
          <div className="text-base font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
            {summary.totalPersonnel} nhân sự chủ chốt
          </div>
          <div
            className={`text-[11px] font-mono-tabular ${
              summary.expiredCertCount > 0 || summary.expiringCertCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {summary.expiredCertCount + summary.expiringCertCount > 0
              ? `${summary.expiredCertCount} hết hạn · ${summary.expiringCertCount} sắp hết hạn (≤30d)`
              : 'Tất cả chứng chỉ còn hiệu lực'}
          </div>
        </BentoCard>

        <BentoCard bodyClassName="space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Doanh thu BQ ({summary.fiscalYearsCount} năm)</span>
            <Award className="w-3.5 h-3.5" />
          </div>
          <div className="text-base font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
            {formatBiddingMoney(summary.avgAnnualRevenueVnd, 'VND')}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-tabular">
            Tài sản ròng: {formatBiddingMoney(summary.latestNetWorthVnd, 'VND')}
          </div>
        </BentoCard>

        <BentoCard bodyClassName="space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Hạn mức tín dụng tối đa</span>
            <Landmark className="w-3.5 h-3.5" />
          </div>
          <div className="text-base font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
            {formatBiddingMoney(summary.maxCreditFacilityVnd, 'VND')}
          </div>
          <div className="text-[11px] text-slate-500">
            {summary.taxClearedAllYears
              ? 'Nghĩa vụ thuế: Đã hoàn thành'
              : 'Nghĩa vụ thuế: Cần kiểm tra lại'}
          </div>
        </BentoCard>
      </div>

      {/* Tab Navigation + Filter Bar */}
      <BentoCard className="mb-4" bodyClassName="space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <CompactButton
              variant={activeTab === 'contracts' ? 'primary' : 'secondary'}
              onClick={() => setActiveTab('contracts')}
            >
              <Briefcase className="w-3.5 h-3.5" />
              <span>Hợp đồng tương tự ({profile.similarContracts.length})</span>
            </CompactButton>
            <CompactButton
              variant={activeTab === 'personnel' ? 'primary' : 'secondary'}
              onClick={() => setActiveTab('personnel')}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Nhân sự & Chứng chỉ ({profile.personnel.length})</span>
            </CompactButton>
            <CompactButton
              variant={activeTab === 'finance' ? 'primary' : 'secondary'}
              onClick={() => setActiveTab('finance')}
            >
              <Landmark className="w-3.5 h-3.5" />
              <span>Tài chính & Tín dụng ({profile.financialYears.length})</span>
            </CompactButton>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab !== 'finance' && (
              <div className="relative w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <TextInput
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm số HĐ, nhân sự..."
                  maxLength={120}
                  className="pl-8"
                />
              </div>
            )}

            {activeTab === 'contracts' && (
              <div className="w-44">
                <AppSelect
                  aria-label="Lọc theo lĩnh vực"
                  value={pkgFilter}
                  onValueChange={(v) => setPkgFilter(v as 'ALL' | CapacityPackageCategory)}
                >
                  <option value="ALL">Tất cả lĩnh vực</option>
                  <option value="GOODS">Mua sắm hàng hóa</option>
                  <option value="CONSTRUCTION">Xây lắp</option>
                  <option value="CONSULTING">Tư vấn</option>
                  <option value="NON_CONSULTING">Phi tư vấn</option>
                  <option value="MIXED">Hỗn hợp</option>
                </AppSelect>
              </div>
            )}

            {activeTab === 'personnel' && (
              <div className="w-48">
                <AppSelect
                  aria-label="Lọc nhân sự"
                  value={certFilter}
                  onValueChange={(v) => setCertFilter(v as 'ALL' | 'ALERT')}
                >
                  <option value="ALL">Tất cả nhân sự</option>
                  <option value="ALERT">Chứng chỉ sắp/đã hết hạn</option>
                </AppSelect>
              </div>
            )}

            {activeTab === 'contracts' && (
              <CompactButton variant="primary" onClick={openAddContract}>
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm HĐ tương tự</span>
              </CompactButton>
            )}
            {activeTab === 'personnel' && (
              <CompactButton variant="primary" onClick={openAddPerson}>
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm nhân sự</span>
              </CompactButton>
            )}
            {activeTab === 'finance' && (
              <CompactButton variant="primary" onClick={openAddFinance}>
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm năm tài chính</span>
              </CompactButton>
            )}
          </div>
        </div>

        {/* Tab 1: Similar Contracts */}
        {activeTab === 'contracts' && (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 px-3 font-medium">Số HĐ & Tên dự án</th>
                  <th className="py-2 px-3 font-medium">Chủ đầu tư</th>
                  <th className="py-2 px-3 font-medium">Lĩnh vực & Vai trò</th>
                  <th className="py-2 px-3 font-medium text-right">Giá trị HĐ</th>
                  <th className="py-2 px-3 font-medium">Trạng thái</th>
                  <th className="py-2 px-3 font-medium text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredContracts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Không có hợp đồng tương tự phù hợp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  filteredContracts.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-mono-tabular text-[11px] text-blue-600 dark:text-blue-400">
                          {item.contractNumber}
                        </div>
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {item.projectName}
                        </div>
                        {item.linkedFileName && (
                          <button
                            type="button"
                            onClick={() => void handleOpenProofFile(item.linkedFileId)}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-blue-600 underline-offset-2 hover:underline"
                          >
                            <Paperclip className="w-3 h-3" />
                            {item.linkedFileName}
                          </button>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-top text-slate-700 dark:text-slate-300">
                        {item.investorName}
                      </td>
                      <td className="py-2.5 px-3 align-top text-slate-600 dark:text-slate-400">
                        <div>{CAPACITY_PACKAGE_LABELS[item.packageType]}</div>
                        <div className="text-[11px]">
                          {CAPACITY_CONTRACT_ROLE_LABELS[item.role]} ({item.participationPct}%)
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono-tabular text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatBiddingMoney(item.contractValue, item.currencyCode)}
                      </td>
                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        <span
                          className={`text-[11px] ${
                            item.status === 'completed'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {item.status === 'completed' ? 'Đã nghiệm thu' : 'Đang thực hiện'}
                        </span>
                        {item.completionDate && (
                          <div className="text-[11px] text-slate-500 font-mono-tabular">
                            {item.completionDate}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <CompactButton
                            variant="ghost"
                            onClick={() => openEditContract(item)}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Sửa</span>
                          </CompactButton>
                          <CompactButton
                            variant="danger"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'contract',
                                id: item.id,
                                label: item.contractNumber,
                              })
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Xóa</span>
                          </CompactButton>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: Key Personnel */}
        {activeTab === 'personnel' && (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 px-3 font-medium">Nhân sự & Vị trí E-HSDT</th>
                  <th className="py-2 px-3 font-medium">Trình độ & Kinh nghiệm</th>
                  <th className="py-2 px-3 font-medium">Chứng chỉ hành nghề</th>
                  <th className="py-2 px-3 font-medium">Hiệu lực</th>
                  <th className="py-2 px-3 font-medium text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredPersonnel.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Không có nhân sự phù hợp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  filteredPersonnel.map((person) => {
                    const expiry = getPersonnelCertExpiryStatus(person);
                    return (
                      <tr key={person.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                        <td className="py-2.5 px-3 align-top">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {person.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500">{person.positionRole}</div>
                          {person.linkedFileName && (
                            <button
                              type="button"
                              onClick={() => void handleOpenProofFile(person.linkedFileId)}
                              className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-blue-600 underline-offset-2 hover:underline"
                            >
                              <Paperclip className="w-3 h-3" />
                              {person.linkedFileName}
                            </button>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-top text-slate-700 dark:text-slate-300">
                          <div>{person.degree || 'Chưa cập nhật'}</div>
                          <div className="text-[11px] font-mono-tabular text-slate-500">
                            {person.yearsExperience} năm kinh nghiệm
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-top text-slate-700 dark:text-slate-300">
                          <div>{person.certificateName || '—'}</div>
                          {person.certificateCode && (
                            <div className="text-[11px] font-mono-tabular text-slate-500">
                              Số: {person.certificateCode}
                              {person.issuedBy ? ` · ${person.issuedBy}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-top whitespace-nowrap">
                          {expiry.status === 'expired' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-red-600 dark:text-red-400">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Đã hết hạn ({person.expiryDate})
                            </span>
                          ) : expiry.status === 'expiring_soon' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Còn {expiry.daysRemaining} ngày ({person.expiryDate})
                            </span>
                          ) : expiry.status === 'valid' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Đến {person.expiryDate}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-500">Không thời hạn</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <CompactButton
                              variant="ghost"
                              onClick={() => openEditPerson(person)}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Sửa</span>
                            </CompactButton>
                            <CompactButton
                              variant="danger"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: 'person',
                                  id: person.id,
                                  label: person.fullName,
                                })
                              }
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
        )}

        {/* Tab 3: Financial Capacity */}
        {activeTab === 'finance' && (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 px-3 font-medium">Năm</th>
                  <th className="py-2 px-3 font-medium text-right">Tổng doanh thu</th>
                  <th className="py-2 px-3 font-medium text-right">Tài sản ròng</th>
                  <th className="py-2 px-3 font-medium text-right">LN sau thuế</th>
                  <th className="py-2 px-3 font-medium text-right">Cam kết tín dụng</th>
                  <th className="py-2 px-3 font-medium">Thuế</th>
                  <th className="py-2 px-3 font-medium text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {sortedFinancialYears.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Chưa có số liệu năm tài chính. Hãy thêm 3 năm gần nhất để đối chiếu E-HSMT.
                    </td>
                  </tr>
                ) : (
                  sortedFinancialYears.map((fy) => (
                    <tr key={fy.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                      <td className="py-2.5 px-3 font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
                        {fy.year}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-900 dark:text-slate-100">
                        {formatBiddingMoney(fy.revenueTotal, 'VND')}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono-tabular ${
                          fy.netWorth >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {formatBiddingMoney(fy.netWorth, 'VND')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                        {formatBiddingMoney(fy.profitAfterTax, 'VND')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                        <div>{formatBiddingMoney(fy.creditFacilityLimit || 0, 'VND')}</div>
                        {fy.bankName && (
                          <div className="text-[11px] font-sans text-slate-500">{fy.bankName}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`text-[11px] ${
                            fy.taxCleared
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {fy.taxCleared ? 'Hoàn thành' : 'Chưa xác nhận'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <CompactButton
                            variant="ghost"
                            onClick={() => openEditFinance(fy)}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Sửa</span>
                          </CompactButton>
                          <CompactButton
                            variant="danger"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'finance',
                                id: fy.id,
                                label: `Năm tài chính ${fy.year}`,
                              })
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Xóa</span>
                          </CompactButton>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </BentoCard>

      {/* Modal: Company Legal Info */}
      <Modal
        open={companyModalOpen}
        onClose={() => setCompanyModalOpen(false)}
        title="Thông tin pháp nhân Nhà thầu"
        maxWidthClass="max-w-lg"
        footer={
          <div className="flex justify-end gap-2">
            <CompactButton variant="ghost" onClick={() => setCompanyModalOpen(false)}>
              Hủy
            </CompactButton>
            <CompactButton variant="primary" onClick={handleSaveCompany}>
              Lưu thông tin
            </CompactButton>
          </div>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
              Tên nhà thầu *
            </label>
            <TextInput
              value={companyDraft.companyName}
              onChange={(e) => setCompanyDraft((d) => ({ ...d, companyName: e.target.value }))}
              maxLength={240}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Mã số thuế
              </label>
              <TextInput
                value={companyDraft.taxCode}
                onChange={(e) => setCompanyDraft((d) => ({ ...d, taxCode: e.target.value }))}
                maxLength={40}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Mã định danh trên e-GP
              </label>
              <TextInput
                value={companyDraft.egpCode}
                onChange={(e) => setCompanyDraft((d) => ({ ...d, egpCode: e.target.value }))}
                maxLength={40}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
              Địa chỉ trụ sở
            </label>
            <TextInput
              value={companyDraft.address}
              onChange={(e) => setCompanyDraft((d) => ({ ...d, address: e.target.value }))}
              maxLength={300}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Người đại diện hợp pháp
              </label>
              <TextInput
                value={companyDraft.representativeName}
                onChange={(e) =>
                  setCompanyDraft((d) => ({ ...d, representativeName: e.target.value }))
                }
                maxLength={160}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Chức vụ
              </label>
              <TextInput
                value={companyDraft.representativeTitle}
                onChange={(e) =>
                  setCompanyDraft((d) => ({ ...d, representativeTitle: e.target.value }))
                }
                maxLength={160}
              />
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal: Similar Contract */}
      <Modal
        open={contractModalOpen}
        onClose={() => setContractModalOpen(false)}
        title={editingContractId ? 'Cập nhật Hợp đồng tương tự' : 'Thêm Hợp đồng tương tự'}
        maxWidthClass="max-w-2xl"
        footer={
          <div className="flex justify-end gap-2">
            <CompactButton variant="ghost" onClick={() => setContractModalOpen(false)}>
              Hủy
            </CompactButton>
            <CompactButton variant="primary" onClick={handleSaveContract}>
              Lưu hợp đồng
            </CompactButton>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Số hợp đồng *
              </label>
              <TextInput
                value={contractDraft.contractNumber}
                onChange={(e) =>
                  setContractDraft((d) => ({ ...d, contractNumber: e.target.value }))
                }
                placeholder="VD: 112/2025/HĐ-CNTT"
                maxLength={120}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Lĩnh vực gói thầu
              </label>
              <AppSelect
                aria-label="Lĩnh vực gói thầu"
                value={contractDraft.packageType}
                onValueChange={(v) =>
                  setContractDraft((d) => ({ ...d, packageType: v as CapacityPackageCategory }))
                }
              >
                <option value="GOODS">Mua sắm hàng hóa</option>
                <option value="CONSTRUCTION">Xây lắp</option>
                <option value="CONSULTING">Tư vấn</option>
                <option value="NON_CONSULTING">Phi tư vấn</option>
                <option value="MIXED">Hỗn hợp (EPC/EC/PC)</option>
              </AppSelect>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
              Tên dự án / Gói thầu tương tự *
            </label>
            <TextInput
              value={contractDraft.projectName}
              onChange={(e) =>
                setContractDraft((d) => ({ ...d, projectName: e.target.value }))
              }
              maxLength={300}
            />
          </div>

          <div>
            <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
              Chủ đầu tư / Bên mời thầu
            </label>
            <TextInput
              value={contractDraft.investorName}
              onChange={(e) =>
                setContractDraft((d) => ({ ...d, investorName: e.target.value }))
              }
              maxLength={240}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Giá trị hợp đồng
              </label>
              <TextInput
                type="number"
                value={String(contractDraft.contractValue)}
                onChange={(e) =>
                  setContractDraft((d) => ({
                    ...d,
                    contractValue: Number(e.target.value) || 0,
                  }))
                }
                maxLength={20}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Loại tiền
              </label>
              <AppSelect
                aria-label="Loại tiền"
                value={contractDraft.currencyCode}
                onValueChange={(v) =>
                  setContractDraft((d) => ({ ...d, currencyCode: v as 'VND' | 'USD' }))
                }
              >
                <option value="VND">VND</option>
                <option value="USD">USD</option>
              </AppSelect>
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Tỷ lệ đảm nhận (%)
              </label>
              <TextInput
                type="number"
                value={String(contractDraft.participationPct)}
                onChange={(e) =>
                  setContractDraft((d) => ({
                    ...d,
                    participationPct: Math.min(100, Math.max(1, Number(e.target.value) || 100)),
                  }))
                }
                maxLength={3}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Vai trò tham gia
              </label>
              <AppSelect
                aria-label="Vai trò tham gia"
                value={contractDraft.role}
                onValueChange={(v) =>
                  setContractDraft((d) => ({ ...d, role: v as ContractRole }))
                }
              >
                <option value="independent">Nhà thầu độc lập</option>
                <option value="lead_member">Đứng đầu liên danh</option>
                <option value="joint_member">Thành viên liên danh</option>
                <option value="subcontractor">Nhà thầu phụ</option>
              </AppSelect>
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Ngày ký (YYYY-MM-DD)
              </label>
              <TextInput
                type="date"
                value={contractDraft.signedDate || ''}
                onChange={(e) =>
                  setContractDraft((d) => ({ ...d, signedDate: e.target.value }))
                }
                maxLength={10}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Trạng thái nghiệm thu
              </label>
              <AppSelect
                aria-label="Trạng thái nghiệm thu"
                value={contractDraft.status}
                onValueChange={(v) =>
                  setContractDraft((d) => ({ ...d, status: v as 'completed' | 'ongoing' }))
                }
              >
                <option value="completed">Đã nghiệm thu</option>
                <option value="ongoing">Đang thực hiện</option>
              </AppSelect>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Ngày nghiệm thu / Hoàn thành
              </label>
              <TextInput
                type="date"
                value={contractDraft.completionDate || ''}
                onChange={(e) =>
                  setContractDraft((d) => ({ ...d, completionDate: e.target.value }))
                }
                maxLength={10}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Đính kèm bản scan từ Thư viện
              </label>
              <AppSelect
                aria-label="Đính kèm bản scan từ Thư viện"
                value={contractDraft.linkedFileId || ''}
                onValueChange={(v) =>
                  setContractDraft((d) => ({ ...d, linkedFileId: v }))
                }
              >
                {libraryFileOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </AppSelect>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
              Ghi chú minh chứng E-HSDT
            </label>
            <TextArea
              value={contractDraft.notes || ''}
              onChange={(e) =>
                setContractDraft((d) => ({ ...d, notes: e.target.value }))
              }
              rows={2}
              maxLength={500}
            />
          </div>
        </div>
      </Modal>

      {/* Modal: Key Personnel */}
      <Modal
        open={personModalOpen}
        onClose={() => setPersonModalOpen(false)}
        title={editingPersonId ? 'Cập nhật Nhân sự chủ chốt' : 'Thêm Nhân sự chủ chốt'}
        maxWidthClass="max-w-2xl"
        footer={
          <div className="flex justify-end gap-2">
            <CompactButton variant="ghost" onClick={() => setPersonModalOpen(false)}>
              Hủy
            </CompactButton>
            <CompactButton variant="primary" onClick={handleSavePerson}>
              Lưu nhân sự
            </CompactButton>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Họ và tên *
              </label>
              <TextInput
                value={personDraft.fullName}
                onChange={(e) => setPersonDraft((d) => ({ ...d, fullName: e.target.value }))}
                maxLength={160}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Vị trí đề xuất E-HSDT *
              </label>
              <TextInput
                value={personDraft.positionRole}
                onChange={(e) =>
                  setPersonDraft((d) => ({ ...d, positionRole: e.target.value }))
                }
                placeholder="VD: Chỉ huy trưởng / Kỹ sư trưởng"
                maxLength={180}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Trình độ / Bằng cấp
              </label>
              <TextInput
                value={personDraft.degree || ''}
                onChange={(e) => setPersonDraft((d) => ({ ...d, degree: e.target.value }))}
                maxLength={180}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Số năm kinh nghiệm
              </label>
              <TextInput
                type="number"
                value={String(personDraft.yearsExperience)}
                onChange={(e) =>
                  setPersonDraft((d) => ({
                    ...d,
                    yearsExperience: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                maxLength={2}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Tên chứng chỉ hành nghề
              </label>
              <TextInput
                value={personDraft.certificateName || ''}
                onChange={(e) =>
                  setPersonDraft((d) => ({ ...d, certificateName: e.target.value }))
                }
                maxLength={240}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Số chứng chỉ
              </label>
              <TextInput
                value={personDraft.certificateCode || ''}
                onChange={(e) =>
                  setPersonDraft((d) => ({ ...d, certificateCode: e.target.value }))
                }
                maxLength={120}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Đơn vị cấp
              </label>
              <TextInput
                value={personDraft.issuedBy || ''}
                onChange={(e) => setPersonDraft((d) => ({ ...d, issuedBy: e.target.value }))}
                maxLength={200}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Ngày hết hạn
              </label>
              <TextInput
                type="date"
                value={personDraft.expiryDate || ''}
                onChange={(e) =>
                  setPersonDraft((d) => ({ ...d, expiryDate: e.target.value }))
                }
                maxLength={10}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                File scan chứng chỉ (Thư viện)
              </label>
              <AppSelect
                aria-label="File scan chứng chỉ"
                value={personDraft.linkedFileId || ''}
                onValueChange={(v) => setPersonDraft((d) => ({ ...d, linkedFileId: v }))}
              >
                {libraryFileOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </AppSelect>
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal: Financial Year */}
      <Modal
        open={financeModalOpen}
        onClose={() => setFinanceModalOpen(false)}
        title={editingFinanceId ? 'Cập nhật Năm tài chính' : 'Thêm Năm tài chính'}
        maxWidthClass="max-w-2xl"
        footer={
          <div className="flex justify-end gap-2">
            <CompactButton variant="ghost" onClick={() => setFinanceModalOpen(false)}>
              Hủy
            </CompactButton>
            <CompactButton variant="primary" onClick={handleSaveFinance}>
              Lưu số liệu
            </CompactButton>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Năm tài chính
              </label>
              <TextInput
                type="number"
                value={String(financeDraft.year)}
                onChange={(e) =>
                  setFinanceDraft((d) => ({
                    ...d,
                    year: Number(e.target.value) || new Date().getFullYear(),
                  }))
                }
                maxLength={4}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Tổng doanh thu (VND)
              </label>
              <TextInput
                type="number"
                value={String(financeDraft.revenueTotal)}
                onChange={(e) =>
                  setFinanceDraft((d) => ({ ...d, revenueTotal: Number(e.target.value) || 0 }))
                }
                maxLength={20}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Giá trị tài sản ròng (VND)
              </label>
              <TextInput
                type="number"
                value={String(financeDraft.netWorth)}
                onChange={(e) =>
                  setFinanceDraft((d) => ({ ...d, netWorth: Number(e.target.value) || 0 }))
                }
                maxLength={20}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Lợi nhuận sau thuế (VND)
              </label>
              <TextInput
                type="number"
                value={String(financeDraft.profitAfterTax)}
                onChange={(e) =>
                  setFinanceDraft((d) => ({ ...d, profitAfterTax: Number(e.target.value) || 0 }))
                }
                maxLength={20}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Cam kết cấp tín dụng (VND)
              </label>
              <TextInput
                type="number"
                value={String(financeDraft.creditFacilityLimit)}
                onChange={(e) =>
                  setFinanceDraft((d) => ({
                    ...d,
                    creditFacilityLimit: Number(e.target.value) || 0,
                  }))
                }
                maxLength={20}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                Nghĩa vụ thuế
              </label>
              <AppSelect
                aria-label="Nghĩa vụ thuế"
                value={financeDraft.taxCleared ? 'yes' : 'no'}
                onValueChange={(v) =>
                  setFinanceDraft((d) => ({ ...d, taxCleared: v === 'yes' }))
                }
              >
                <option value="yes">Đã hoàn thành nghĩa vụ thuế</option>
                <option value="no">Đang rà soát / Nợ thuế</option>
              </AppSelect>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
              Ngân hàng phát hành cam kết tín dụng
            </label>
            <TextInput
              value={financeDraft.bankName || ''}
              onChange={(e) => setFinanceDraft((d) => ({ ...d, bankName: e.target.value }))}
              maxLength={180}
            />
          </div>
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Xác nhận xóa bản ghi"
        description={`Bạn có chắc muốn xóa "${deleteTarget?.label || ''}" khỏi Hồ sơ Năng lực?`}
        variant="danger"
        confirmLabel="Xóa bản ghi"
        onConfirm={handleConfirmDelete}
      />

      <ConfirmModal
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        title="Khôi phục dữ liệu mẫu"
        description="Khôi phục lại 3 hợp đồng tương tự, 3 nhân sự chủ chốt và 3 năm tài chính mẫu? Dữ liệu chỉnh sửa hiện tại sẽ bị thay thế."
        variant="warning"
        confirmLabel="Khôi phục"
        onConfirm={handleResetDemo}
      />
    </BasePage>
  );
}
