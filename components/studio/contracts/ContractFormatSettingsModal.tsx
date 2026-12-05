'use client';

import React, { useState } from 'react';
import { Download, RotateCcw, Save, Settings2 } from 'lucide-react';
import { CompactButton } from '@/components/ui/BasePage';
import { Modal } from '@/components/ui/Overlays';
import {
  FormatCurrencySettingsForm,
  type FormatCurrencySettingsValue,
} from '@/components/settings/FormatCurrencySettingsForm';
import {
  DEFAULT_APP_FORMAT_SETTINGS,
  readAppFormatSettings,
} from '@/lib/storage/app-format-settings';

export type ContractFormatSettingsValue = FormatCurrencySettingsValue;

interface ContractFormatSettingsModalProps {
  open: boolean;
  onClose: () => void;
  value: ContractFormatSettingsValue;
  onApply: (next: ContractFormatSettingsValue, saveAsSystemDefault: boolean) => void;
  onOpenSystemSettings?: () => void;
  isEn: boolean;
}

export function ContractFormatSettingsModal({
  open,
  onClose,
  value,
  onApply,
  onOpenSystemSettings,
  isEn,
}: ContractFormatSettingsModalProps) {
  const [draft, setDraft] = useState<ContractFormatSettingsValue>(value);
  const [saveAsSystemDefault, setSaveAsSystemDefault] = useState(true);

  const prevOpenRef = React.useRef(false);
  React.useEffect(() => {
    if (open && !prevOpenRef.current) {
      setDraft(value);
    }
    prevOpenRef.current = open;
  }, [open, value]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEn ? 'Date Format & Currency Settings' : 'Cài đặt Loại tiền tệ & Định dạng ngày tháng'}
      subtitle={
        isEn
          ? 'Shared configuration with System General Settings (/settings?tab=general). Apply to this dossier or update app-wide defaults.'
          : 'Dùng chung cấu hình với Cài đặt chung toàn hệ thống (/settings?tab=general). Áp dụng riêng cho hợp đồng này hoặc lưu chung cho toàn app.'
      }
      maxWidthClass="max-w-xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="flex flex-wrap items-center gap-1.5">
            <CompactButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                setDraft({
                  dateFormat: DEFAULT_APP_FORMAT_SETTINGS.dateFormat,
                  numberFormat: DEFAULT_APP_FORMAT_SETTINGS.numberFormat,
                  currencyCode: DEFAULT_APP_FORMAT_SETTINGS.currencyCode,
                  currencyUnitLabel: DEFAULT_APP_FORMAT_SETTINGS.currencyUnitLabel,
                  currencyShortSymbol: DEFAULT_APP_FORMAT_SETTINGS.currencyShortSymbol,
                  currencyWordUnit: DEFAULT_APP_FORMAT_SETTINGS.currencyWordUnit,
                })
              }
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isEn ? 'VN Defaults' : 'Mặc định VN'}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                const sys = readAppFormatSettings();
                setDraft({
                  dateFormat: sys.dateFormat,
                  numberFormat: sys.numberFormat,
                  currencyCode: sys.currencyCode,
                  currencyUnitLabel: sys.currencyUnitLabel,
                  currencyShortSymbol: sys.currencyShortSymbol,
                  currencyWordUnit: sys.currencyWordUnit,
                });
              }}
              title={
                isEn
                  ? 'Load current System General Settings'
                  : 'Nạp cấu hình đang lưu ở Cài đặt chung toàn app'
              }
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isEn ? 'Load System' : 'Nạp từ Hệ thống'}</span>
            </CompactButton>
            {onOpenSystemSettings && (
              <CompactButton
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  onClose();
                  onOpenSystemSettings();
                }}
              >
                <Settings2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>{isEn ? 'App Settings' : 'Mở Cài đặt chung'}</span>
              </CompactButton>
            )}
          </div>

          <div className="flex items-center gap-2">
            <CompactButton type="button" variant="secondary" size="sm" onClick={onClose}>
              {isEn ? 'Cancel' : 'Hủy'}
            </CompactButton>
            <CompactButton
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                onApply(draft, saveAsSystemDefault);
                onClose();
              }}
            >
              <Save className="h-3.5 w-3.5" />
              <span>{isEn ? 'Apply Settings' : 'Áp dụng cài đặt'}</span>
            </CompactButton>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <FormatCurrencySettingsForm
          value={draft}
          onChange={setDraft}
          isEn={isEn}
          layout="stack"
        />

        <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={saveAsSystemDefault}
            onChange={(e) => setSaveAsSystemDefault(e.target.checked)}
            className="rounded border-slate-300"
          />
          <span>
            {isEn
              ? 'Also update System General Settings for all modules (localStorage + Cloud Backup)'
              : 'Đồng thời lưu làm Cài đặt chung toàn hệ thống (dùng cho mọi phân hệ & sao lưu Cloud)'}
          </span>
        </label>
      </div>
    </Modal>
  );
}
