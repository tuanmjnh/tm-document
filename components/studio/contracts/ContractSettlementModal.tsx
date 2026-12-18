'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CalendarClock,
  CheckCircle2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Modal } from '@/components/ui/Overlays';
import { CompactButton } from '@/components/ui/BasePage';
import { TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import {
  addDaysToIsoDate,
  buildDefaultContractMilestones,
  computeContractSettlementSummary,
  formatContractMoney,
  parseContractNumberInput,
  type ContractCase,
  type ContractPaymentMilestone,
} from '@/shared/contracts/schema';

interface ContractSettlementModalProps {
  open: boolean;
  onClose: () => void;
  activeCase: ContractCase;
  onUpdateCase: (updater: (prev: ContractCase) => ContractCase) => void;
  isEn: boolean;
}

export function ContractSettlementModal({
  open,
  onClose,
  activeCase,
  onUpdateCase,
  isEn,
}: ContractSettlementModalProps) {
  const [newTitle, setNewTitle] = useState('');
  const [newPercent, setNewPercent] = useState('20');
  const [newDueDate, setNewDueDate] = useState('');

  const summary = computeContractSettlementSummary(activeCase);
  const milestones = activeCase.paymentMilestones || [];

  const syncPaidAmount = (nextList: ContractPaymentMilestone[]) => {
    const totalPaid = nextList
      .filter((m) => m.status === 'paid')
      .reduce((s, m) => s + Math.max(0, m.amount || 0), 0);
    onUpdateCase((prev) => ({
      ...prev,
      paymentMilestones: nextList,
      meta: {
        ...prev.meta,
        paidAmount: totalPaid,
      },
    }));
  };

  const handleSeedSchedule = () => {
    const seeded = buildDefaultContractMilestones(summary.totalValue, {
      startDate: activeCase.dates.startDate,
      handoverDate: activeCase.dates.handoverDate,
      liquidationDate: activeCase.dates.liquidationDate,
    });
    syncPaidAmount(seeded);
  };

  const handleAddMilestone = () => {
    const pct = Math.min(100, Math.max(0, Number(newPercent) || 0));
    const amt = Math.round((summary.totalValue * pct) / 100);
    const nextItem: ContractPaymentMilestone = {
      id: `ms-${Date.now()}`,
      title: newTitle.trim() || `Đợt thanh toán #${milestones.length + 1}`,
      stageType: 'installment',
      percent: pct,
      amount: amt,
      dueDate: newDueDate,
      paidDate: '',
      status: 'planned',
      note: '',
    };
    syncPaidAmount([...milestones, nextItem]);
    setNewTitle('');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-3xl"
      title={
        isEn
          ? 'Disbursement Schedule, Warranty & Addendum Delta'
          : 'Theo dõi Giải ngân, Bảo hành & Chênh lệch Phụ lục'
      }
      subtitle={
        isEn
          ? `${activeCase.meta.contractNumber} — Automatically syncs paid total into Treasury Form 08a.`
          : `${activeCase.meta.contractNumber} — Tự động cập nhật số tiền đã thanh toán vào Bảng 08a & Thanh lý.`
      }
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <CompactButton type="button" variant="primary" size="sm" onClick={onClose}>
            <span>{isEn ? 'Done' : 'Hoàn tất'}</span>
          </CompactButton>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Addendum Comparison Banner if cloned as Addendum */}
        {summary.adjustmentDelta !== null && (
          <div className="rounded-lg border border-blue-200/80 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-950/30 p-3 text-xs space-y-1">
            <p className="font-medium text-blue-900 dark:text-blue-200">
              {isEn ? 'Addendum Value Comparison' : 'Đối chiếu giá trị trước & sau Phụ lục điều chỉnh'}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-tabular text-[11px] text-slate-700 dark:text-slate-300">
              <span>
                HĐ gốc: {formatContractMoney(activeCase.adjustmentOriginalTotal || 0, activeCase.meta)}{' '}
                {activeCase.meta.currencyShortSymbol}
              </span>
              <span>
                Sau điều chỉnh: {formatContractMoney(summary.totalValue, activeCase.meta)}{' '}
                {activeCase.meta.currencyShortSymbol}
              </span>
              <span
                className={
                  summary.adjustmentDelta >= 0
                    ? 'text-amber-700 dark:text-amber-300 font-medium'
                    : 'text-emerald-700 dark:text-emerald-300 font-medium'
                }
              >
                Chênh lệch: {summary.adjustmentDelta > 0 ? '+' : ''}
                {formatContractMoney(summary.adjustmentDelta, activeCase.meta)}{' '}
                {activeCase.meta.currencyShortSymbol} ({summary.adjustmentDeltaPct}%)
              </span>
            </div>
          </div>
        )}

        {/* KPI Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded-lg border border-slate-200/80 dark:border-white/[0.08] p-3">
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn ? 'Contract Value' : 'Giá trị Hợp đồng'}
            </p>
            <p className="mt-1 text-xs sm:text-sm font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
              {formatContractMoney(summary.totalValue, activeCase.meta)}{' '}
              {activeCase.meta.currencyShortSymbol}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn ? 'Disbursed' : 'Đã giải ngân'}
            </p>
            <p className="mt-1 text-xs sm:text-sm font-medium font-mono-tabular text-emerald-700 dark:text-emerald-300">
              {formatContractMoney(summary.paidAmount, activeCase.meta)}{' '}
              {activeCase.meta.currencyShortSymbol} ({summary.paidPercent}%)
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn ? 'Remaining Balance' : 'Còn phải thanh toán'}
            </p>
            <p className="mt-1 text-xs sm:text-sm font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
              {formatContractMoney(summary.remainingAmount, activeCase.meta)}{' '}
              {activeCase.meta.currencyShortSymbol}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn ? 'Warranty Expiry' : 'Hạn hết bảo hành'}
            </p>
            <p className="mt-1 text-xs sm:text-sm font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
              {summary.warrantyEndDate || 'Chưa thiết lập'}
            </p>
          </div>
        </div>

        {/* Warranty Settings */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
              {isEn ? 'Warranty Period (Months)' : 'Thời gian bảo hành hợp đồng'}
            </label>
            <AppSelect
              aria-label={isEn ? 'Warranty Period (Months)' : 'Thời gian bảo hành hợp đồng'}
              value={String(activeCase.warrantyMonths ?? 12)}
            onValueChange={(v) => {
              const months = Number(v);
              const baseDate = activeCase.dates.handoverDate || activeCase.dates.signDate;
              const autoEnd = baseDate ? addDaysToIsoDate(baseDate, months * 30) : '';
              onUpdateCase((prev) => ({
                ...prev,
                warrantyMonths: months,
                warrantyEndDate: autoEnd || prev.warrantyEndDate,
              }));
            }}
          >
            <option value="0">Không yêu cầu bảo hành</option>
            <option value="6">06 tháng</option>
            <option value="12">12 tháng (Phổ biến)</option>
            <option value="24">24 tháng</option>
            <option value="36">36 tháng</option>
          </AppSelect>
          </div>

          <TextInput
            label={isEn ? 'Warranty End Date (YYYY-MM-DD)' : 'Ngày hết hạn bảo hành (YYYY-MM-DD)'}
            value={activeCase.warrantyEndDate || ''}
            maxLength={32}
            placeholder="2027-06-30"
            onChange={(e) =>
              onUpdateCase((prev) => ({ ...prev, warrantyEndDate: e.target.value }))
            }
          />
        </div>

        {/* Milestones Header + Seed */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <Banknote className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-xs font-medium text-slate-900 dark:text-slate-100">
              {isEn ? 'Payment Installments' : 'Lộ trình các đợt Tạm ứng / Thanh toán'}
            </h3>
            {summary.overdueCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] text-red-600 dark:text-red-400 font-mono-tabular">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{summary.overdueCount} đợt quá hạn</span>
              </span>
            )}
          </div>
          <CompactButton type="button" variant="secondary" size="xs" onClick={handleSeedSchedule}>
            <Sparkles className="h-3.5 w-3.5" />
            <span>{isEn ? 'Auto 30% / 50% / 20%' : 'Tạo mẫu 30% / 50% / 20%'}</span>
          </CompactButton>
        </div>

        {/* Milestone List */}
        {milestones.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {isEn
              ? 'No payment milestones yet. Click "Auto 30% / 50% / 20%" or add one below.'
              : 'Chưa có đợt thanh toán nào. Nhấn "Tạo mẫu 30% / 50% / 20%" hoặc thêm đợt mới bên dưới.'}
          </div>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {milestones.map((ms) => (
              <div
                key={ms.id}
                className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] p-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
              >
                <div className="sm:col-span-4">
                  <TextInput
                    label="Tên đợt"
                    value={ms.title}
                    maxLength={200}
                    onChange={(e) => {
                      const val = e.target.value;
                      syncPaidAmount(
                        milestones.map((x) => (x.id === ms.id ? { ...x, title: val } : x))
                      );
                    }}
                  />
                </div>
                <div className="sm:col-span-3">
                  <TextInput
                    label={`Số tiền (${activeCase.meta.currencyShortSymbol})`}
                    value={formatContractMoney(ms.amount, activeCase.meta)}
                    maxLength={32}
                    onChange={(e) => {
                      const parsed = parseContractNumberInput(
                        e.target.value,
                        false,
                        activeCase.meta.numberFormat
                      );
                      syncPaidAmount(
                        milestones.map((x) => (x.id === ms.id ? { ...x, amount: parsed } : x))
                      );
                    }}
                  />
                </div>
                <div className="sm:col-span-2">
                  <TextInput
                    label="Hạn (ISO)"
                    value={ms.dueDate}
                    maxLength={32}
                    placeholder="2026-07-15"
                    onChange={(e) => {
                      const val = e.target.value;
                      syncPaidAmount(
                        milestones.map((x) => (x.id === ms.id ? { ...x, dueDate: val } : x))
                      );
                    }}
                  />
                </div>
                <div className="sm:col-span-2">
                  <AppSelect
                    aria-label="Trạng thái đợt giải ngân"
                    value={ms.status}
                    onValueChange={(v) => {
                      const st = v as ContractPaymentMilestone['status'];
                      const today = new Date().toISOString().slice(0, 10);
                      syncPaidAmount(
                        milestones.map((x) =>
                          x.id === ms.id
                            ? {
                                ...x,
                                status: st,
                                paidDate: st === 'paid' && !x.paidDate ? today : x.paidDate,
                              }
                            : x
                        )
                      );
                    }}
                  >
                    <option value="planned">Kế hoạch</option>
                    <option value="invoiced">Đã đề nghị</option>
                    <option value="paid">Đã giải ngân</option>
                  </AppSelect>
                </div>
                <div className="sm:col-span-1 flex justify-end pb-1">
                  <CompactButton
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => syncPaidAmount(milestones.filter((x) => x.id !== ms.id))}
                    title="Xóa đợt"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-500" />
                  </CompactButton>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Quick Add Milestone */}
        <div className="rounded-lg border border-slate-200/70 dark:border-white/[0.06] bg-slate-50/60 dark:bg-slate-900/40 p-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
          <div className="sm:col-span-5">
            <TextInput
              label="Thêm đợt thanh toán mới"
              value={newTitle}
              maxLength={200}
              placeholder="VD: Đợt bổ sung nghiệm thu đợt 2"
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <TextInput
              label="Tỷ lệ (%)"
              value={newPercent}
              maxLength={6}
              onChange={(e) => setNewPercent(e.target.value)}
            />
          </div>
          <div className="sm:col-span-3">
            <TextInput
              label="Ngày dự kiến"
              value={newDueDate}
              maxLength={32}
              placeholder="YYYY-MM-DD"
              onChange={(e) => setNewDueDate(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleAddMilestone}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm</span>
            </CompactButton>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          {summary.paidPercent === 100 ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          ) : (
            <CalendarClock className="h-3.5 w-3.5 text-blue-600" />
          )}
          <span>
            {isEn
              ? 'Paid installments automatically update the Paid Amount field used in Form 08a and Liquidation documents.'
              : 'Tổng các đợt có trạng thái "Đã giải ngân" tự động cập nhật vào trường "Đã thanh toán" của Bảng 08a và Biên bản thanh lý.'}
          </span>
        </div>
      </div>
    </Modal>
  );
}
