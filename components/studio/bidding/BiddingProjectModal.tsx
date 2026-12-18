'use client';

import { useState } from 'react';
import { Building2, Sparkles } from 'lucide-react';
import { Modal } from '@/components/ui/Overlays';
import { CompactButton } from '@/components/ui/BasePage';
import { TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import type { PartyProfile } from '@/shared/contracts/schema';
import {
  BIDDING_CONTRACT_TYPE_META,
  BIDDING_PACKAGE_TYPE_META,
  BIDDING_SELECTION_METHOD_META,
  applyBidClosingDateToStages,
  buildStagesForProject,
  createNewBiddingProject,
} from '@/shared/bidding/master-data';
import type {
  BiddingContractType,
  BiddingPackageType,
  BiddingProject,
  BiddingSelectionMethod,
  BiddingViewRole,
  ParsedEtbmtFields,
} from '@/shared/bidding/schema';

interface BiddingProjectModalProps {
  open: boolean;
  onClose: () => void;
  editingProject: BiddingProject | null;
  initialDraft?: ParsedEtbmtFields | null;
  parties: PartyProfile[];
  isEn: boolean;
  onSave: (project: BiddingProject) => Promise<void>;
}

export function BiddingProjectModal({
  open,
  onClose,
  editingProject,
  initialDraft,
  parties,
  isEn,
  onSave,
}: BiddingProjectModalProps) {
  const [packageName, setPackageName] = useState(
    () => editingProject?.packageName || initialDraft?.packageName || ''
  );
  const [packageCode, setPackageCode] = useState(
    () => editingProject?.packageCode || initialDraft?.packageCode || ''
  );
  const [khlcntCode, setKhlcntCode] = useState(
    () => editingProject?.khlcntCode || initialDraft?.khlcntCode || ''
  );
  const [packageType, setPackageType] = useState<BiddingPackageType>(
    () => editingProject?.packageType || initialDraft?.packageType || 'GOODS'
  );
  const [selectionMethod, setSelectionMethod] = useState<BiddingSelectionMethod>(
    () => editingProject?.selectionMethod || initialDraft?.selectionMethod || 'OPEN_BIDDING'
  );
  const [shortenedProcess, setShortenedProcess] = useState<boolean>(
    () =>
      editingProject?.shortenedProcess ??
      (initialDraft?.selectionMethod === 'DIRECT_APPOINTMENT')
  );
  const [contractType, setContractType] = useState<BiddingContractType>(
    () => editingProject?.contractType || initialDraft?.contractType || 'LUMP_SUM'
  );
  const [estimatedPriceStr, setEstimatedPriceStr] = useState(() => {
    const val = editingProject?.estimatedPrice ?? initialDraft?.estimatedPrice ?? 0;
    return val > 0 ? String(val) : '';
  });
  const [currencyCode, setCurrencyCode] = useState<'VND' | 'USD'>(
    () => editingProject?.currencyCode || 'VND'
  );
  const [bidClosingDate, setBidClosingDate] = useState(
    () => editingProject?.bidClosingDate || initialDraft?.bidClosingDate || ''
  );
  const [investorPartyId, setInvestorPartyId] = useState(
    () => editingProject?.investorPartyId || ''
  );
  const [investorName, setInvestorName] = useState(
    () => editingProject?.investorName || initialDraft?.investorName || ''
  );
  const [contractorPartyId, setContractorPartyId] = useState(
    () => editingProject?.contractorPartyId || ''
  );
  const [contractorName, setContractorName] = useState(
    () => editingProject?.contractorName || ''
  );
  const [currentViewRole, setCurrentViewRole] = useState<BiddingViewRole>(
    () => editingProject?.currentViewRole || 'BOTH'
  );
  const [saving, setSaving] = useState(false);

  const handleMethodChange = (nextMethod: BiddingSelectionMethod) => {
    setSelectionMethod(nextMethod);
    if (nextMethod === 'DIRECT_APPOINTMENT') {
      setShortenedProcess(true);
    } else {
      setShortenedProcess(false);
    }
  };

  const handleSelectInvestorParty = (partyId: string) => {
    setInvestorPartyId(partyId);
    const matched = parties.find((p) => p.id === partyId);
    if (matched) setInvestorName(matched.name);
  };

  const handleSelectContractorParty = (partyId: string) => {
    setContractorPartyId(partyId);
    const matched = parties.find((p) => p.id === partyId);
    if (matched) setContractorName(matched.name);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!packageName.trim()) return;
    setSaving(true);
    try {
      const parsedPrice = Number(estimatedPriceStr.replace(/[^\d.]/g, '')) || 0;
      const effectiveShortened =
        selectionMethod === 'DIRECT_APPOINTMENT' ? shortenedProcess : false;

      if (editingProject) {
        const structureChanged =
          editingProject.shortenedProcess !== effectiveShortened;
        const nextStages = structureChanged
          ? buildStagesForProject(
              selectionMethod,
              effectiveShortened,
              bidClosingDate.trim() || undefined
            )
          : applyBidClosingDateToStages(
              editingProject.stages,
              bidClosingDate.trim() || undefined
            );

        await onSave({
          ...editingProject,
          packageName: packageName.trim(),
          packageCode: packageCode.trim(),
          khlcntCode: khlcntCode.trim() || undefined,
          packageType,
          selectionMethod,
          shortenedProcess: effectiveShortened,
          contractType,
          estimatedPrice: parsedPrice,
          currencyCode,
          bidClosingDate: bidClosingDate.trim() || undefined,
          investorName: investorName.trim(),
          contractorName: contractorName.trim(),
          investorPartyId: investorPartyId || undefined,
          contractorPartyId: contractorPartyId || undefined,
          currentViewRole,
          stages: nextStages,
        });
      } else {
        const created = createNewBiddingProject({
          packageName,
          packageCode,
          khlcntCode,
          packageType,
          selectionMethod,
          shortenedProcess: effectiveShortened,
          contractType,
          estimatedPrice: parsedPrice,
          currencyCode,
          bidClosingDate: bidClosingDate.trim() || undefined,
          investorName,
          contractorName,
          investorPartyId: investorPartyId || undefined,
          contractorPartyId: contractorPartyId || undefined,
          currentViewRole,
        });
        await onSave(created);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      title={
        editingProject
          ? isEn
            ? 'Edit Bidding Package'
            : 'Cập nhật thông tin gói thầu'
          : isEn
          ? 'Create New Bidding Package'
          : 'Khởi tạo hồ sơ gói thầu mới'
      }
      subtitle={
        isEn
          ? 'Law on Bidding 22/2023/QH15 & Decree 24/2024/ND-CP'
          : 'Tự động sinh quy trình 7 giai đoạn hoặc 4 bước rút gọn theo Luật Đấu thầu 22/2023/QH15'
      }
      footer={
        <>
          <CompactButton type="button" variant="ghost" size="sm" onClick={onClose}>
            <span>{isEn ? 'Cancel' : 'Hủy'}</span>
          </CompactButton>
          <CompactButton
            type="submit"
            form="bidding-project-form"
            variant="primary"
            size="sm"
            disabled={saving || !packageName.trim()}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {saving
                ? isEn
                  ? 'Saving...'
                  : 'Đang lưu...'
                : editingProject
                ? isEn
                  ? 'Save Changes'
                  : 'Lưu thay đổi'
                : isEn
                ? 'Create Package'
                : 'Tạo gói thầu'}
            </span>
          </CompactButton>
        </>
      }
    >
      <form id="bidding-project-form" onSubmit={handleSubmit} className="space-y-4">
        <TextInput
          label={isEn ? 'Package Name *' : 'Tên gói thầu *'}
          value={packageName}
          maxLength={240}
          required
          onChange={(e) => setPackageName(e.target.value)}
          placeholder={
            isEn
              ? 'e.g. Procurement of IT Equipment & Software 2026'
              : 'VD: Mua sắm thiết bị CNTT & phần mềm số hóa hồ sơ năm 2026'
          }
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <TextInput
            label={isEn ? 'E-TBMT / Package Code' : 'Mã E-TBMT / Mã gói thầu'}
            value={packageCode}
            maxLength={60}
            onChange={(e) => setPackageCode(e.target.value)}
            placeholder="IB2600084521"
          />
          <TextInput
            label={isEn ? 'KHLCNT Code' : 'Mã KHLCNT'}
            value={khlcntCode}
            maxLength={60}
            onChange={(e) => setKhlcntCode(e.target.value)}
            placeholder="PL2600019204"
          />
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
              {isEn ? 'Bid Closing Date (SLA)' : 'Ngày đóng thầu (tính SLA)'}
            </label>
            <input
              type="date"
              value={bidClosingDate}
              onChange={(e) => setBidClosingDate(e.target.value)}
              className="h-8 w-full rounded-md border border-slate-200/90 dark:border-white/[0.08] bg-white/85 dark:bg-slate-950/75 px-2.5 text-xs font-mono-tabular text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
              {isEn ? 'Package Type' : 'Loại gói thầu'}
            </label>
            <AppSelect
              value={packageType}
              onValueChange={(v) => setPackageType(v as BiddingPackageType)}
            >
              {Object.values(BIDDING_PACKAGE_TYPE_META).map((m) => (
                <option key={m.code} value={m.code}>
                  {isEn ? m.labelEn : m.labelVi}
                </option>
              ))}
            </AppSelect>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
              {isEn ? 'Selection Method' : 'Hình thức LCNT'}
            </label>
            <AppSelect
              value={selectionMethod}
              onValueChange={(v) => handleMethodChange(v as BiddingSelectionMethod)}
            >
              {Object.values(BIDDING_SELECTION_METHOD_META).map((m) => (
                <option key={m.code} value={m.code}>
                  {isEn ? m.labelEn : m.labelVi}
                </option>
              ))}
            </AppSelect>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
              {isEn ? 'Contract Type' : 'Loại hợp đồng'}
            </label>
            <AppSelect
              value={contractType}
              onValueChange={(v) => setContractType(v as BiddingContractType)}
            >
              {Object.values(BIDDING_CONTRACT_TYPE_META).map((m) => (
                <option key={m.code} value={m.code}>
                  {isEn ? m.labelEn : m.labelVi}
                </option>
              ))}
            </AppSelect>
          </div>
        </div>

        {selectionMethod === 'DIRECT_APPOINTMENT' && (
          <label className="flex items-start gap-2.5 rounded-lg border border-blue-500/25 bg-blue-500/5 px-3 py-2.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={shortenedProcess}
              onChange={(e) => setShortenedProcess(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-600 shrink-0"
            />
            <div className="space-y-0.5">
              <span className="font-medium text-slate-800 dark:text-slate-200 block">
                {isEn
                  ? 'Use 4-step shortened direct appointment workflow'
                  : 'Áp dụng quy trình Chỉ định thầu rút gọn (4 bước)'}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                {isEn
                  ? 'Uncheck to use the full 7-stage standard direct appointment flow.'
                  : 'Bỏ chọn nếu gói thầu áp dụng quy trình chỉ định thầu thông thường 7 giai đoạn.'}
              </span>
            </div>
          </label>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <TextInput
              label={isEn ? 'Estimated Package Price' : 'Giá gói thầu (dự toán)'}
              value={estimatedPriceStr}
              maxLength={24}
              onChange={(e) => setEstimatedPriceStr(e.target.value)}
              placeholder="1850000000"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
              {isEn ? 'Currency' : 'Tiền tệ'}
            </label>
            <AppSelect
              value={currencyCode}
              onValueChange={(v) => setCurrencyCode(v === 'USD' ? 'USD' : 'VND')}
            >
              <option value="VND">VNĐ</option>
              <option value="USD">USD</option>
            </AppSelect>
          </div>
        </div>

        {/* Party Directory Integration */}
        <div className="border-t border-slate-200/70 dark:border-white/[0.06] pt-3 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
            <Building2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>
              {isEn
                ? 'Investor & Contractor (Auto-linked with Contract Directory)'
                : 'Chủ đầu tư & Nhà thầu (Liên kết Danh bạ Đối tác)'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              {parties.length > 0 && (
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    {isEn ? 'Pick Investor from Directory' : 'Chọn nhanh Chủ đầu tư từ Danh bạ'}
                  </label>
                  <AppSelect
                    value={investorPartyId}
                    onValueChange={handleSelectInvestorParty}
                  >
                    <option value="">
                      {isEn ? '-- Custom / Manual --' : '-- Nhập thủ công --'}
                    </option>
                    {parties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.shortName || p.name}
                      </option>
                    ))}
                  </AppSelect>
                </div>
              )}
              <TextInput
                label={isEn ? 'Investor / Procuring Entity' : 'Tên Chủ đầu tư / Bên mời thầu'}
                value={investorName}
                maxLength={200}
                onChange={(e) => setInvestorName(e.target.value)}
                placeholder={isEn ? 'Investor organization name' : 'Tên cơ quan / chủ đầu tư'}
              />
            </div>

            <div className="space-y-2">
              {parties.length > 0 && (
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    {isEn ? 'Pick Contractor from Directory' : 'Chọn nhanh Nhà thầu từ Danh bạ'}
                  </label>
                  <AppSelect
                    value={contractorPartyId}
                    onValueChange={handleSelectContractorParty}
                  >
                    <option value="">
                      {isEn ? '-- Custom / Manual --' : '-- Nhập thủ công --'}
                    </option>
                    {parties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.shortName || p.name}
                      </option>
                    ))}
                  </AppSelect>
                </div>
              )}
              <TextInput
                label={isEn ? 'Contractor / Bidder' : 'Tên Nhà thầu tham dự'}
                value={contractorName}
                maxLength={200}
                onChange={(e) => setContractorName(e.target.value)}
                placeholder={isEn ? 'Contractor company name' : 'Tên đơn vị / nhà thầu'}
              />
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
            {isEn ? 'Default Workspace View Role' : 'Góc nhìn vai trò mặc định'}
          </label>
          <AppSelect
            value={currentViewRole}
            onValueChange={(v) => setCurrentViewRole(v as BiddingViewRole)}
          >
            <option value="BOTH">
              {isEn
                ? 'Dual View (Investor + Contractor Parallel)'
                : 'Song song 2 bên (Chủ đầu tư & Nhà thầu)'}
            </option>
            <option value="INVESTOR">
              {isEn ? 'Investor Focus Only' : 'Chỉ theo dõi phía Chủ đầu tư'}
            </option>
            <option value="CONTRACTOR">
              {isEn ? 'Contractor Focus Only' : 'Chỉ theo dõi phía Nhà thầu'}
            </option>
          </AppSelect>
        </div>
      </form>
    </Modal>
  );
}
