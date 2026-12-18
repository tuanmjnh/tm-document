'use client';

import { useEffect, useMemo, useState } from 'react';
import { Building2, GitBranch, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { listBiddingProjects } from '@/lib/bidding/bidding-store';
import { listContractParties } from '@/lib/contracts/contract-store';
import {
  BIDDING_CONTRACT_TYPE_META,
  BIDDING_PACKAGE_TYPE_META,
  BIDDING_SELECTION_METHOD_META,
} from '@/shared/bidding/master-data';
import { formatBiddingMoney, type BiddingProject } from '@/shared/bidding/schema';
import type { PartyProfile } from '@/shared/contracts/schema';
import { CompactButton } from '@/components/ui/BasePage';
import { Modal } from '@/components/ui/Overlays';
import { AppSelect } from '@/components/ui/select';

export interface BiddingInsertPayload {
  applyMode: 'insert_body' | 'fill_header' | 'both';
  vnHeaderPatch?: {
    tenCoQuan?: string;
    kinhGui?: string[];
    trichYeu?: string;
  };
  bodyParagraphs: string[];
}

interface EditorBiddingInsertModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: (payload: BiddingInsertPayload) => void;
}

export function EditorBiddingInsertModal({
  open,
  onOpenChange,
  onApply,
}: EditorBiddingInsertModalProps) {
  const [projects, setProjects] = useState<BiddingProject[]>([]);
  const [parties, setParties] = useState<PartyProfile[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [applyMode, setApplyMode] = useState<'insert_body' | 'fill_header' | 'both'>('both');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    Promise.all([
      listBiddingProjects().catch(() => []),
      listContractParties().catch(() => []),
    ]).then(([loadedProjects, loadedParties]) => {
      if (cancelled) return;
      setProjects(loadedProjects);
      setParties(loadedParties);
      if (loadedProjects.length > 0 && !selectedProjectId) {
        setSelectedProjectId(loadedProjects[0].id);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, selectedProjectId]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || null,
    [projects, selectedProjectId]
  );

  const activeParty = useMemo(
    () => parties.find((p) => p.id === selectedPartyId) || null,
    [parties, selectedPartyId]
  );

  const previewLines = useMemo(() => {
    const lines: string[] = [];
    if (activeProject) {
      const pkgLabel =
        BIDDING_PACKAGE_TYPE_META[activeProject.packageType]?.labelVi ||
        activeProject.packageType;
      const methodLabel =
        BIDDING_SELECTION_METHOD_META[activeProject.selectionMethod]?.labelVi ||
        activeProject.selectionMethod;
      const contractLabel =
        BIDDING_CONTRACT_TYPE_META[activeProject.contractType]?.labelVi ||
        activeProject.contractType;

      lines.push(
        `Gói thầu: ${activeProject.packageName} (Mã E-TBMT: ${activeProject.packageCode || 'Đang cập nhật'}${activeProject.khlcntCode ? `, KHLCNT: ${activeProject.khlcntCode}` : ''}).`
      );
      lines.push(
        `Chủ đầu tư / Bên mời thầu: ${activeProject.investorName || '...'} · Nhà thầu: ${activeProject.contractorName || '...'}.`
      );
      lines.push(
        `Lĩnh vực: ${pkgLabel} · Hình thức LCNT: ${methodLabel} · Loại hợp đồng: ${contractLabel} · Giá gói thầu: ${formatBiddingMoney(activeProject.estimatedPrice, activeProject.currencyCode)}${activeProject.bidClosingDate ? ` · Đóng thầu: ${activeProject.bidClosingDate}` : ''}.`
      );
    }
    if (activeParty) {
      lines.push(
        `Thông tin pháp nhân đối tác: ${activeParty.name} — MST: ${activeParty.taxCode || '...'} — Địa chỉ: ${activeParty.address || '...'} — Đại diện: ${activeParty.representativeName || '...'} (${activeParty.representativeTitle || 'Đại diện'})${activeParty.bankAccount ? ` — TK: ${activeParty.bankAccount} tại ${activeParty.bankName || ''}` : ''}.`
      );
    }
    return lines;
  }, [activeProject, activeParty]);

  const handleConfirm = () => {
    if (!activeProject && !activeParty) {
      toast.error('Vui lòng chọn ít nhất một Gói thầu hoặc Đối tác.');
      return;
    }

    const vnHeaderPatch: BiddingInsertPayload['vnHeaderPatch'] = {};
    if (activeProject) {
      if (activeProject.contractorName) {
        vnHeaderPatch.tenCoQuan = activeProject.contractorName.toUpperCase();
      }
      if (activeProject.investorName) {
        vnHeaderPatch.kinhGui = [activeProject.investorName];
      }
      vnHeaderPatch.trichYeu = `V/v thực hiện gói thầu "${activeProject.packageName}"${activeProject.packageCode ? ` (${activeProject.packageCode})` : ''}`;
    } else if (activeParty) {
      vnHeaderPatch.kinhGui = [activeParty.name];
    }

    onApply({
      applyMode,
      vnHeaderPatch,
      bodyParagraphs: previewLines,
    });
    onOpenChange(false);
    toast.success('Đã chèn dữ liệu Đấu thầu & Đối tác vào văn bản.');
  };

  return (
    <Modal
      open={open}
      onClose={() => onOpenChange(false)}
      title="Chèn biến Đấu thầu & Đối tác vào văn bản"
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex justify-end gap-2">
          <CompactButton variant="ghost" onClick={() => onOpenChange(false)}>
            Hủy
          </CompactButton>
          <CompactButton variant="primary" onClick={handleConfirm}>
            <Sparkles className="w-3.5 h-3.5" />
            <span>Áp dụng vào văn bản</span>
          </CompactButton>
        </div>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 mb-1">
            <GitBranch className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Chọn Gói thầu từ module Quản lý Đấu thầu</span>
          </label>
          <AppSelect
            aria-label="Chọn gói thầu"
            value={selectedProjectId}
            onValueChange={setSelectedProjectId}
          >
            <option value="">— Không chọn gói thầu —</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.packageCode || 'GÓI THẦU'} — {p.packageName.slice(0, 62)}
              </option>
            ))}
          </AppSelect>
        </div>

        <div>
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 mb-1">
            <Building2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Chọn thêm Đối tác từ Sổ Hợp đồng (tùy chọn)</span>
          </label>
          <AppSelect
            aria-label="Chọn đối tác"
            value={selectedPartyId}
            onValueChange={setSelectedPartyId}
          >
            <option value="">— Không chèn thêm đối tác —</option>
            {parties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} (MST: {p.taxCode || '—'})
              </option>
            ))}
          </AppSelect>
        </div>

        <div>
          <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
            Chế độ chèn vào văn bản NĐ 30
          </label>
          <AppSelect
            aria-label="Chế độ chèn"
            value={applyMode}
            onValueChange={(v) =>
              setApplyMode(v as 'insert_body' | 'fill_header' | 'both')
            }
          >
            <option value="both">
              Điền Kính gửi / Trích yếu + Chèn khối thông tin vào nội dung
            </option>
            <option value="insert_body">
              Chỉ chèn khối thông tin vào cuối nội dung văn bản
            </option>
            <option value="fill_header">
              Chỉ điền Cơ quan ban hành, Kính gửi & Trích yếu
            </option>
          </AppSelect>
        </div>

        <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 space-y-1.5">
          <div className="text-[11px] font-medium text-slate-500">
            Xem trước đoạn văn sẽ chèn:
          </div>
          {previewLines.length === 0 ? (
            <div className="text-xs text-slate-400">
              Chọn gói thầu hoặc đối tác để xem trước dữ liệu.
            </div>
          ) : (
            previewLines.map((line, i) => (
              <p key={i} className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                {line}
              </p>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}
