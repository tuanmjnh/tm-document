'use client';

import React, { useMemo, useState } from 'react';
import { Building2, Check, Edit3, Plus, Search, Star, Trash2, UserCheck } from 'lucide-react';
import { CompactButton } from '@/components/ui/BasePage';
import { TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { ConfirmModal, Modal } from '@/components/ui/Overlays';
import type { PartyProfile, PartyRole } from '@/shared/contracts/schema';

interface PartyDirectoryModalProps {
  open: boolean;
  onClose: () => void;
  parties: PartyProfile[];
  onSaveParty: (party: PartyProfile) => Promise<void>;
  onDeleteParty: (id: string) => Promise<void>;
  onSelectForPartyA?: (party: PartyProfile) => void;
  onSelectForPartyB?: (party: PartyProfile) => void;
  isEn: boolean;
}

function createBlankParty(): PartyProfile {
  return {
    id: `party-${Date.now()}`,
    role: 'client',
    name: '',
    shortName: '',
    address: '',
    taxCode: '',
    phone: '',
    email: '',
    representativeName: '',
    representativeTitle: 'Giám đốc',
    bankAccount: '',
    bankName: '',
    treasuryUnitCode: '',
    budgetSourceCode: '',
    programCode: '',
    businessLicense: '',
    additionalAttendees: '',
    isDefaultSelf: false,
  };
}

export function PartyDirectoryModal({
  open,
  onClose,
  parties,
  onSaveParty,
  onDeleteParty,
  onSelectForPartyA,
  onSelectForPartyB,
  isEn,
}: PartyDirectoryModalProps) {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<PartyProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PartyProfile | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return parties;
    return parties.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.shortName || '').toLowerCase().includes(q) ||
        (p.taxCode || '').toLowerCase().includes(q) ||
        (p.representativeName || '').toLowerCase().includes(q)
    );
  }, [parties, query]);

  const handleSubmit = async () => {
    if (!editing || !editing.name.trim()) return;
    setSaving(true);
    try {
      await onSaveParty(editing);
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={() => {
          setEditing(null);
          onClose();
        }}
        title={isEn ? 'Counterparty & Organization Directory' : 'Danh bạ Đối tác & Đơn vị của tôi'}
        subtitle={
          isEn
            ? 'Save your organization (Self) and recurring clients/contractors once to reuse across all contract packs.'
            : 'Nhập 1 lần đơn vị của bạn (Mặc định) và các đối tác thường xuyên để chọn 1 chạm cho mọi bộ hợp đồng.'
        }
        maxWidthClass="max-w-4xl"
      >
        {editing ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextInput
                label={isEn ? 'Full Legal Name *' : 'Tên đầy đủ cơ quan / doanh nghiệp *'}
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                maxLength={260}
                placeholder="VD: Công ty TNHH Giải pháp Thiết bị Demo"
              />
              <TextInput
                label={isEn ? 'Short Display Name' : 'Tên viết tắt hiển thị'}
                value={editing.shortName || ''}
                onChange={(e) => setEditing({ ...editing, shortName: e.target.value })}
                maxLength={120}
              />
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {isEn ? 'Directory Role' : 'Phân loại vai trò'}
                </label>
                <AppSelect
                  value={editing.role}
                  onValueChange={(v) =>
                    setEditing({
                      ...editing,
                      role: v as PartyRole,
                      isDefaultSelf: v === 'self' ? true : editing.isDefaultSelf,
                    })
                  }
                  className="w-full h-8"
                >
                  <option value="self">{isEn ? 'My Organization (Default)' : 'Đơn vị của tôi (Mặc định)'}</option>
                  <option value="client">{isEn ? 'Client / Buyer (Party A)' : 'Khách hàng / Chủ đầu tư (Bên A)'}</option>
                  <option value="contractor">{isEn ? 'Vendor / Contractor (Party B)' : 'Nhà cung cấp / Nhà thầu (Bên B)'}</option>
                </AppSelect>
              </div>
              <TextInput
                label={isEn ? 'Tax Code / Org ID' : 'Mã số thuế'}
                value={editing.taxCode || ''}
                onChange={(e) => setEditing({ ...editing, taxCode: e.target.value })}
                maxLength={64}
              />
              <TextInput
                label={isEn ? 'Address' : 'Địa chỉ trụ sở'}
                value={editing.address || ''}
                onChange={(e) => setEditing({ ...editing, address: e.target.value })}
                maxLength={320}
              />
              <TextInput
                label={isEn ? 'Phone' : 'Điện thoại liên hệ'}
                value={editing.phone || ''}
                onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                maxLength={64}
              />
              <TextInput
                label={isEn ? 'Representative Name' : 'Người đại diện ký kết'}
                value={editing.representativeName || ''}
                onChange={(e) => setEditing({ ...editing, representativeName: e.target.value })}
                maxLength={160}
                placeholder="VD: Ông Nguyễn Văn A"
              />
              <TextInput
                label={isEn ? 'Representative Title' : 'Chức vụ người đại diện'}
                value={editing.representativeTitle || ''}
                onChange={(e) => setEditing({ ...editing, representativeTitle: e.target.value })}
                maxLength={160}
                placeholder="VD: Giám đốc / Trưởng phòng"
              />
              <TextInput
                label={isEn ? 'Bank / Treasury Account' : 'Số tài khoản ngân hàng / KBNN'}
                value={editing.bankAccount || ''}
                onChange={(e) => setEditing({ ...editing, bankAccount: e.target.value })}
                maxLength={100}
              />
              <TextInput
                label={isEn ? 'Bank / Treasury Branch' : 'Tại Ngân hàng / Kho bạc'}
                value={editing.bankName || ''}
                onChange={(e) => setEditing({ ...editing, bankName: e.target.value })}
                maxLength={240}
              />
              <TextInput
                label={isEn ? 'Business License (Optional)' : 'Giấy phép ĐKKD (nếu có)'}
                value={editing.businessLicense || ''}
                onChange={(e) => setEditing({ ...editing, businessLicense: e.target.value })}
                maxLength={320}
              />
              <TextInput
                label={isEn ? 'Default Handover Attendees' : 'Thành phần giao nhận mặc định (BBNT)'}
                value={editing.additionalAttendees || ''}
                onChange={(e) => setEditing({ ...editing, additionalAttendees: e.target.value })}
                maxLength={320}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-200/70 dark:border-white/[0.08] pt-3">
              <TextInput
                label="Mã ĐVQHNS (KBNN)"
                value={editing.treasuryUnitCode || ''}
                onChange={(e) => setEditing({ ...editing, treasuryUnitCode: e.target.value })}
                maxLength={64}
              />
              <TextInput
                label="Mã nguồn ngân sách"
                value={editing.budgetSourceCode || ''}
                onChange={(e) => setEditing({ ...editing, budgetSourceCode: e.target.value })}
                maxLength={64}
              />
              <TextInput
                label="Mã CTMTQG / Dự án"
                value={editing.programCode || ''}
                onChange={(e) => setEditing({ ...editing, programCode: e.target.value })}
                maxLength={64}
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editing.isDefaultSelf)}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      isDefaultSelf: e.target.checked,
                      role: e.target.checked ? 'self' : editing.role,
                    })
                  }
                  className="rounded border-slate-300"
                />
                <span>
                  {isEn
                    ? 'Set as my default organization when creating new contracts'
                    : 'Đặt làm Đơn vị mặc định của tôi khi tạo hợp đồng mới'}
                </span>
              </label>

              <div className="flex items-center gap-2">
                <CompactButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setEditing(null)}
                >
                  {isEn ? 'Cancel' : 'Hủy'}
                </CompactButton>
                <CompactButton
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={saving || !editing.name.trim()}
                  onClick={handleSubmit}
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Save Profile' : 'Lưu hồ sơ'}</span>
                </CompactButton>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  maxLength={120}
                  placeholder={
                    isEn ? 'Search by name, tax code, signatory...' : 'Tìm theo tên đơn vị, MST, người đại diện...'
                  }
                  className="w-full h-8 pl-8 pr-3 rounded-md border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-slate-900/60 text-xs text-slate-800 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <CompactButton
                type="button"
                variant="primary"
                size="sm"
                onClick={() => setEditing(createBlankParty())}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isEn ? 'Add Organization' : 'Thêm đối tác / đơn vị'}</span>
              </CompactButton>
            </div>

            <div className="max-h-[56vh] overflow-y-auto space-y-2 pr-1">
              {filtered.map((party) => (
                <div
                  key={party.id}
                  className="glass-surface rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {party.name}
                      </span>
                      {party.isDefaultSelf && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-blue-600/15 text-blue-700 dark:text-blue-300">
                          <Star className="h-2.5 w-2.5" />
                          {isEn ? 'My Org' : 'Đơn vị của tôi'}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5">
                      {party.taxCode && (
                        <span className="font-mono-tabular">MST: {party.taxCode}</span>
                      )}
                      {party.representativeName && (
                        <span>
                          {party.representativeName} ({party.representativeTitle})
                        </span>
                      )}
                      {party.bankAccount && (
                        <span className="font-mono-tabular">STK: {party.bankAccount}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {onSelectForPartyA && (
                      <CompactButton
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() => {
                          onSelectForPartyA(party);
                          onClose();
                        }}
                      >
                        <UserCheck className="h-3 w-3" />
                        <span>{isEn ? 'Use as A' : 'Chọn Bên A'}</span>
                      </CompactButton>
                    )}
                    {onSelectForPartyB && (
                      <CompactButton
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() => {
                          onSelectForPartyB(party);
                          onClose();
                        }}
                      >
                        <UserCheck className="h-3 w-3" />
                        <span>{isEn ? 'Use as B' : 'Chọn Bên B'}</span>
                      </CompactButton>
                    )}
                    <CompactButton
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setEditing({ ...party })}
                      title={isEn ? 'Edit' : 'Chỉnh sửa'}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </CompactButton>
                    <CompactButton
                      type="button"
                      variant="danger"
                      size="xs"
                      onClick={() => setDeleteTarget(party)}
                      title={isEn ? 'Delete' : 'Xóa'}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </CompactButton>
                  </div>
                </div>
              ))}
              {filtered.length === 0 && (
                <div className="text-center py-8 text-xs text-slate-400">
                  {isEn ? 'No matching organizations found.' : 'Chưa có đơn vị nào khớp từ khóa tìm kiếm.'}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteParty(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
        title={isEn ? 'Delete organization profile?' : 'Xóa hồ sơ đối tác?'}
        description={
          deleteTarget
            ? isEn
              ? `Remove "${deleteTarget.name}" from your directory? Existing contracts keep their snapshot.`
              : `Xóa "${deleteTarget.name}" khỏi danh bạ? Các hợp đồng đã lập trước đó không bị ảnh hưởng.`
            : ''
        }
        variant="danger"
        confirmLabel={isEn ? 'Delete' : 'Xóa'}
      />
    </>
  );
}
