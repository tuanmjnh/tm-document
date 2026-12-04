'use client';

import React, { useMemo, useState } from 'react';
import { Copy, FileText, FolderKanban, Plus, Trash2, Upload } from 'lucide-react';
import { CompactButton } from '@/components/ui/BasePage';
import { TextArea, TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { ConfirmModal, Modal } from '@/components/ui/Overlays';
import {
  CONTRACT_INDUSTRY_META,
  SYSTEM_CLAUSE_BLOCKS,
} from '@/shared/contracts/presets';
import type { ContractIndustry, ContractPack } from '@/shared/contracts/schema';

interface ContractLibraryModalProps {
  open: boolean;
  onClose: () => void;
  packs: ContractPack[];
  activePackId: string;
  onCreateCaseFromPack: (pack: ContractPack) => void;
  onSaveCustomPack: (pack: ContractPack) => Promise<void>;
  onDeleteCustomPack: (id: string) => Promise<void>;
  isEn: boolean;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      resolve(res.includes(',') ? res.split(',')[1] : res);
    };
    reader.onerror = () => reject(new Error('Không đọc được tệp .docx'));
    reader.readAsDataURL(file);
  });
}

export function ContractLibraryModal({
  open,
  onClose,
  packs,
  activePackId,
  onCreateCaseFromPack,
  onSaveCustomPack,
  onDeleteCustomPack,
  isEn,
}: ContractLibraryModalProps) {
  const [industryFilter, setIndustryFilter] = useState<ContractIndustry | 'all'>('all');
  const [creatingPack, setCreatingPack] = useState<ContractPack | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ContractPack | null>(null);
  const [uploadingDocId, setUploadingDocId] = useState<string | null>(null);

  const filteredPacks = useMemo(() => {
    if (industryFilter === 'all') return packs;
    return packs.filter((p) => p.industry === industryFilter);
  }, [packs, industryFilter]);

  const handleClonePack = (source: ContractPack) => {
    const uid = crypto.randomUUID().slice(0, 8);
    setCreatingPack({
      ...source,
      id: `custom-pack-${uid}`,
      slug: `${source.slug}-custom-${uid}`,
      name: `${source.name} (Tùy chỉnh)`,
      isSystem: false,
      documents: source.documents.map((d, idx) => ({ ...d, id: `cdoc-${uid}-${idx}` })),
    });
  };

  const handleStartBlankPack = () => {
    const uid = crypto.randomUUID().slice(0, 8);
    setCreatingPack({
      id: `custom-pack-${uid}`,
      slug: `bo-hop-dong-${uid}`,
      name: isEn ? 'Custom Contract Bundle' : 'Bộ Hợp đồng Tùy chỉnh mới',
      industry: 'tuy-chinh',
      description: isEn
        ? 'Custom multi-document bundle using your own .docx templates or structured A4 layout.'
        : 'Bộ hồ sơ tùy chỉnh hỗ trợ tải lên mẫu .docx riêng hoặc sinh văn bản chuẩn NĐ 30/2020.',
      isSystem: false,
      defaultRoleOfSelf: 'partyB',
      defaultTableLayout: '7-col',
      supportsTreasuryFields: false,
      clausePresets: [
        {
          id: 'custom-default',
          name: 'Bộ điều khoản chuẩn',
          description: '',
          clauseIds: SYSTEM_CLAUSE_BLOCKS.slice(0, 7).map((c) => c.id),
        },
      ],
      documents: [
        {
          id: `cdoc-${uid}-1`,
          order: 1,
          code: 'hop-dong',
          shortLabel: '1. Hợp đồng',
          title: 'Hợp đồng kinh tế / dịch vụ',
          fileNamePattern: '01-hop-dong-{{so_hop_dong_slug}}.docx',
          enabledByDefault: true,
          engineMode: 'tiptap-blocks',
          archetype: 'contract',
        },
        {
          id: `cdoc-${uid}-2`,
          order: 2,
          code: 'bbnt',
          shortLabel: '2. BB Nghiệm thu',
          title: 'Biên bản nghiệm thu bàn giao',
          fileNamePattern: '02-bien-ban-nghiem-thu-{{so_hop_dong_slug}}.docx',
          enabledByDefault: true,
          engineMode: 'tiptap-blocks',
          archetype: 'handover',
        },
        {
          id: `cdoc-${uid}-3`,
          order: 3,
          code: 'thanh-ly',
          shortLabel: '3. BB Thanh lý',
          title: 'Biên bản thanh lý hợp đồng',
          fileNamePattern: '03-bien-ban-thanh-ly-{{so_hop_dong_slug}}.docx',
          enabledByDefault: true,
          engineMode: 'tiptap-blocks',
          archetype: 'liquidation',
        },
      ],
    });
  };

  const handleUploadCustomDocx = async (docId: string, file: File) => {
    if (!creatingPack) return;
    setUploadingDocId(docId);
    try {
      const b64 = await fileToBase64(file);
      setCreatingPack({
        ...creatingPack,
        documents: creatingPack.documents.map((d) =>
          d.id === docId
            ? {
                ...d,
                engineMode: 'docx-xml',
                customDocxBase64: b64,
              }
            : d
        ),
      });
    } finally {
      setUploadingDocId(null);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={() => {
          setCreatingPack(null);
          onClose();
        }}
        title={isEn ? 'Multi-Industry Contract Library' : 'Thư viện Bộ Hợp đồng Đa ngành'}
        subtitle={
          isEn
            ? 'Choose a ready-made multi-document pack by industry, clone to customize, or upload your own .docx templates.'
            : 'Chọn nhanh bộ hồ sơ đa chứng từ theo ngành nghề, nhân bản tùy biến hoặc tải lên file mẫu .docx riêng của đơn vị.'
        }
        maxWidthClass="max-w-5xl"
      >
        {creatingPack ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextInput
                label={isEn ? 'Contract Pack Name *' : 'Tên Bộ Hợp đồng *'}
                value={creatingPack.name}
                onChange={(e) => setCreatingPack({ ...creatingPack, name: e.target.value })}
                maxLength={200}
              />
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {isEn ? 'Industry Category' : 'Lĩnh vực / Ngành nghề'}
                </label>
                <AppSelect
                  value={creatingPack.industry}
                  onValueChange={(v) =>
                    setCreatingPack({ ...creatingPack, industry: v as ContractIndustry })
                  }
                  className="w-full h-8"
                >
                  {(Object.keys(CONTRACT_INDUSTRY_META) as ContractIndustry[]).map((ind) => (
                    <option key={ind} value={ind}>
                      {isEn
                        ? CONTRACT_INDUSTRY_META[ind].labelEn
                        : CONTRACT_INDUSTRY_META[ind].labelVi}
                    </option>
                  ))}
                </AppSelect>
              </div>
            </div>

            <TextArea
              label={isEn ? 'Description' : 'Mô tả ngắn'}
              value={creatingPack.description || ''}
              onChange={(e) => setCreatingPack({ ...creatingPack, description: e.target.value })}
              rows={2}
              maxLength={500}
            />

            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                {isEn
                  ? 'Component Documents (optionally upload custom .docx with {{variables}})'
                  : 'Các văn bản thành phần (có thể tải lên mẫu .docx riêng dùng biến {{...}})'}
              </div>
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {creatingPack.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="glass-surface rounded-md px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-800 dark:text-slate-100">
                        {doc.order}. {doc.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {doc.customDocxBase64
                          ? 'Đã gắn mẫu .docx tùy chỉnh (XML-Preserving)'
                          : doc.templateUrl
                          ? 'Dùng mẫu .docx chuẩn hệ thống'
                          : 'Sinh tự động chuẩn A4 NĐ 30/2020'}
                      </div>
                    </div>
                    <label className="btn-glass h-7 px-2.5 text-[11px] cursor-pointer">
                      <Upload className="h-3 w-3" />
                      <span>
                        {uploadingDocId === doc.id
                          ? 'Đang đọc...'
                          : isEn
                          ? 'Attach .docx'
                          : 'Gắn .docx riêng'}
                      </span>
                      <input
                        type="file"
                        accept=".docx"
                        className="sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadCustomDocx(doc.id, f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setCreatingPack(null)}
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </CompactButton>
              <CompactButton
                type="button"
                variant="primary"
                size="sm"
                disabled={!creatingPack.name.trim()}
                onClick={async () => {
                  await onSaveCustomPack(creatingPack);
                  onCreateCaseFromPack(creatingPack);
                  setCreatingPack(null);
                  onClose();
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isEn ? 'Save & Create Contract' : 'Lưu bộ mẫu & Tạo hồ sơ'}</span>
              </CompactButton>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                <CompactButton
                  type="button"
                  variant={industryFilter === 'all' ? 'primary' : 'secondary'}
                  size="xs"
                  onClick={() => setIndustryFilter('all')}
                >
                  {isEn ? `All (${packs.length})` : `Tất cả (${packs.length})`}
                </CompactButton>
                {(Object.keys(CONTRACT_INDUSTRY_META) as ContractIndustry[]).map((ind) => {
                  const cnt = packs.filter((p) => p.industry === ind).length;
                  if (cnt === 0) return null;
                  return (
                    <CompactButton
                      key={ind}
                      type="button"
                      variant={industryFilter === ind ? 'primary' : 'secondary'}
                      size="xs"
                      onClick={() => setIndustryFilter(ind)}
                    >
                      {isEn ? CONTRACT_INDUSTRY_META[ind].labelEn : CONTRACT_INDUSTRY_META[ind].shortVi} ({cnt})
                    </CompactButton>
                  );
                })}
              </div>

              <CompactButton
                type="button"
                variant="primary"
                size="sm"
                onClick={handleStartBlankPack}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isEn ? 'Create Custom Pack' : 'Tạo bộ mẫu riêng'}</span>
              </CompactButton>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[58vh] overflow-y-auto pr-1">
              {filteredPacks.map((pack) => {
                const indMeta = CONTRACT_INDUSTRY_META[pack.industry];
                const isActive = pack.id === activePackId;
                return (
                  <div
                    key={pack.id}
                    className={`glass-surface rounded-xl p-4 flex flex-col justify-between gap-3 ${
                      isActive ? 'ring-1 ring-blue-500/50' : ''
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FolderKanban className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                          <h3 className="text-xs font-medium text-slate-900 dark:text-slate-100 leading-snug">
                            {pack.name}
                          </h3>
                        </div>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-600/10 text-blue-700 dark:text-blue-300 shrink-0">
                          {isEn ? indMeta.labelEn : indMeta.shortVi}
                        </span>
                      </div>

                      <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        {pack.description}
                      </p>

                      <div className="flex flex-wrap gap-1">
                        {pack.documents.map((doc) => (
                          <span
                            key={doc.id}
                            className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border border-slate-200/80 dark:border-white/10 text-slate-600 dark:text-slate-300"
                          >
                            <FileText className="h-2.5 w-2.5 text-slate-400" />
                            {doc.shortLabel}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
                      <div className="flex items-center gap-1">
                        <CompactButton
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => handleClonePack(pack)}
                          title={isEn ? 'Clone & customize' : 'Nhân bản để tùy biến'}
                        >
                          <Copy className="h-3 w-3" />
                          <span>{isEn ? 'Clone' : 'Nhân bản'}</span>
                        </CompactButton>
                        {!pack.isSystem && (
                          <CompactButton
                            type="button"
                            variant="danger"
                            size="xs"
                            onClick={() => setDeleteTarget(pack)}
                          >
                            <Trash2 className="h-3 w-3" />
                          </CompactButton>
                        )}
                      </div>

                      <CompactButton
                        type="button"
                        variant="primary"
                        size="xs"
                        onClick={() => {
                          onCreateCaseFromPack(pack);
                          onClose();
                        }}
                      >
                        <Plus className="h-3 w-3" />
                        <span>{isEn ? 'Create Dossier' : 'Tạo hồ sơ từ mẫu này'}</span>
                      </CompactButton>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) await onDeleteCustomPack(deleteTarget.id);
          setDeleteTarget(null);
        }}
        title={isEn ? 'Delete custom contract pack?' : 'Xóa bộ mẫu hợp đồng tùy chỉnh?'}
        description={deleteTarget ? deleteTarget.name : ''}
        variant="danger"
        confirmLabel={isEn ? 'Delete' : 'Xóa'}
      />
    </>
  );
}
