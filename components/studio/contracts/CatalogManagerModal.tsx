'use client';

import React, { useMemo, useState } from 'react';
import { Check, Edit3, Package, Plus, Search, Trash2, Upload } from 'lucide-react';
import { CompactButton } from '@/components/ui/BasePage';
import { TextArea, TextInput } from '@/components/ui/FormControls';
import { ConfirmModal, Modal } from '@/components/ui/Overlays';
import {
  formatVnNumber,
  parseContractNumberInput,
  type CatalogItem,
} from '@/shared/contracts/schema';

interface CatalogManagerModalProps {
  open: boolean;
  onClose: () => void;
  catalog: CatalogItem[];
  onSaveItem: (item: CatalogItem) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onBulkImportText: (raw: string) => Promise<number>;
  onAddToContract?: (item: CatalogItem) => void;
  isEn: boolean;
}

function createBlankCatalogItem(): CatalogItem {
  return {
    id: `cat-${Date.now()}`,
    category: 'Chung',
    sku: '',
    name: '',
    spec: '',
    unit: 'Bộ',
    defaultPrice: 0,
    vatRate: 0,
    notes: '',
  };
}

export function CatalogManagerModal({
  open,
  onClose,
  catalog,
  onSaveItem,
  onDeleteItem,
  onBulkImportText,
  onAddToContract,
  isEn,
}: CatalogManagerModalProps) {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<CatalogItem | null>(null);
  const [importMode, setImportMode] = useState(false);
  const [importText, setImportText] = useState('');
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CatalogItem | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.spec || '').toLowerCase().includes(q) ||
        (c.category || '').toLowerCase().includes(q) ||
        (c.sku || '').toLowerCase().includes(q)
    );
  }, [catalog, query]);

  const handleSave = async () => {
    if (!editing || !editing.name.trim()) return;
    await onSaveItem(editing);
    setEditing(null);
  };

  const handleRunImport = async () => {
    if (!importText.trim()) return;
    const added = await onBulkImportText(importText);
    setImportNotice(
      isEn ? `Imported ${added} items into catalog.` : `Đã nhập thành công ${added} mặt hàng vào kho.`
    );
    setImportText('');
    setImportMode(false);
  };

  return (
    <>
      <Modal
        open={open}
        onClose={() => {
          setEditing(null);
          setImportMode(false);
          onClose();
        }}
        title={isEn ? 'Goods & Services Catalog' : 'Kho Hàng hóa, Thiết bị & Hạng mục Dịch vụ'}
        subtitle={
          isEn
            ? 'Reuse technical specifications and unit prices across contracts, or paste rows directly from Excel.'
            : 'Lưu sẵn thông số kỹ thuật, ĐVT và đơn giá để chọn nhanh vào bảng hợp đồng hoặc dán hàng loạt từ Excel.'
        }
        maxWidthClass="max-w-4xl"
      >
        {importMode ? (
          <div className="space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {isEn
                ? 'Paste rows copied from Excel (Tab-separated) or CSV: Name | Technical Spec | Unit | Unit Price | Category'
                : 'Dán các dòng copy từ Excel (cách nhau bằng Tab) hoặc dấu chấm phẩy: Tên hàng hóa | Thông số kỹ thuật | ĐVT | Đơn giá | Danh mục'}
            </p>
            <TextArea
              label={isEn ? 'Paste Excel / CSV rows' : 'Dữ liệu bảng dán từ Excel / CSV'}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              rows={7}
              maxLength={20000}
              placeholder={'Máy in laser đen trắng\tIn 2 mặt tự động, 30 trang/phút\tChiếc\t4500000\tThiết bị văn phòng'}
            />
            <div className="flex items-center justify-end gap-2">
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setImportMode(false)}
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </CompactButton>
              <CompactButton
                type="button"
                variant="primary"
                size="sm"
                disabled={!importText.trim()}
                onClick={handleRunImport}
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{isEn ? 'Import Items' : 'Nhập vào kho'}</span>
              </CompactButton>
            </div>
          </div>
        ) : editing ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextInput
                label={isEn ? 'Item / Service Name *' : 'Tên hàng hóa / hạng mục *'}
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                maxLength={300}
              />
              <TextInput
                label={isEn ? 'Category' : 'Nhóm / Danh mục'}
                value={editing.category || ''}
                onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                maxLength={100}
              />
              <TextInput
                label={isEn ? 'Unit' : 'Đơn vị tính (ĐVT)'}
                value={editing.unit || ''}
                onChange={(e) => setEditing({ ...editing, unit: e.target.value })}
                maxLength={60}
              />
              <TextInput
                label={isEn ? 'Default Unit Price (VND)' : 'Đơn giá mặc định (đ)'}
                value={formatVnNumber(editing.defaultPrice)}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    defaultPrice: parseContractNumberInput(e.target.value),
                  })
                }
                maxLength={24}
              />
            </div>
            <TextArea
              label={isEn ? 'Technical Specifications / Scope' : 'Thông số kỹ thuật / Quy cách chi tiết'}
              value={editing.spec || ''}
              onChange={(e) => setEditing({ ...editing, spec: e.target.value })}
              rows={3}
              maxLength={1000}
            />
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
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
                disabled={!editing.name.trim()}
                onClick={handleSave}
              >
                <Check className="h-3.5 w-3.5" />
                <span>{isEn ? 'Save Item' : 'Lưu mặt hàng'}</span>
              </CompactButton>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {importNotice && (
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                {importNotice}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  maxLength={120}
                  placeholder={
                    isEn ? 'Search items, specs, category...' : 'Tìm tên hàng, thông số kỹ thuật, danh mục...'
                  }
                  className="w-full h-8 pl-8 pr-3 rounded-md border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-slate-900/60 text-xs text-slate-800 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <CompactButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setImportNotice(null);
                    setImportMode(true);
                  }}
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Paste Excel/CSV' : 'Dán từ Excel'}</span>
                </CompactButton>
                <CompactButton
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => setEditing(createBlankCatalogItem())}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Add Item' : 'Thêm mặt hàng'}</span>
                </CompactButton>
              </div>
            </div>

            <div className="max-h-[54vh] overflow-y-auto space-y-2 pr-1">
              {filtered.map((item) => (
                <div
                  key={item.id}
                  className="glass-surface rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Package className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="text-xs font-medium text-slate-900 dark:text-slate-100">
                        {item.name}
                      </span>
                      {item.category && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {item.category}
                        </span>
                      )}
                    </div>
                    {item.spec && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                        {item.spec}
                      </p>
                    )}
                    <div className="text-[11px] font-mono-tabular text-slate-700 dark:text-slate-300">
                      {formatVnNumber(item.defaultPrice)} đ / {item.unit || 'Bộ'}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {onAddToContract && (
                      <CompactButton
                        type="button"
                        variant="primary"
                        size="xs"
                        onClick={() => onAddToContract(item)}
                      >
                        <Plus className="h-3 w-3" />
                        <span>{isEn ? 'Add to Table' : 'Chèn vào HĐ'}</span>
                      </CompactButton>
                    )}
                    <CompactButton
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setEditing({ ...item })}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </CompactButton>
                    <CompactButton
                      type="button"
                      variant="danger"
                      size="xs"
                      onClick={() => setDeleteTarget(item)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </CompactButton>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) await onDeleteItem(deleteTarget.id);
          setDeleteTarget(null);
        }}
        title={isEn ? 'Delete catalog item?' : 'Xóa mặt hàng khỏi kho?'}
        description={deleteTarget ? deleteTarget.name : ''}
        variant="danger"
        confirmLabel={isEn ? 'Delete' : 'Xóa'}
      />
    </>
  );
}
