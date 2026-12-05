'use client';

import React from 'react';
import { Calendar, Coins } from 'lucide-react';
import { TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import {
  CONTRACT_CURRENCY_PRESETS,
  CONTRACT_NUMBER_FORMAT_OPTIONS,
  formatContractCurrencyWords,
  formatContractMoney,
  formatNumberWithSeparators,
  resolveCurrencyConfig,
  splitIsoDate,
  type ContractCurrencyCode,
  type ContractDateFormat,
  type ContractNumberFormat,
} from '@/shared/contracts/schema';

export interface FormatCurrencySettingsValue {
  dateFormat: ContractDateFormat;
  numberFormat: ContractNumberFormat;
  currencyCode: ContractCurrencyCode;
  currencyUnitLabel: string;
  currencyShortSymbol: string;
  currencyWordUnit: string;
}

interface FormatCurrencySettingsFormProps {
  value: FormatCurrencySettingsValue;
  onChange: (next: FormatCurrencySettingsValue) => void;
  isEn: boolean;
  /** Optional layout grid: 'stack' for modal, 'grid' for wide settings page */
  layout?: 'stack' | 'grid';
}

export function FormatCurrencySettingsForm({
  value,
  onChange,
  isEn,
  layout = 'stack',
}: FormatCurrencySettingsFormProps) {
  const handleCurrencyChange = (nextCode: ContractCurrencyCode) => {
    const preset = CONTRACT_CURRENCY_PRESETS[nextCode];
    onChange({
      ...value,
      currencyCode: nextCode,
      currencyUnitLabel: nextCode === 'CUSTOM' ? value.currencyUnitLabel : preset.unitLabel,
      currencyShortSymbol: nextCode === 'CUSTOM' ? value.currencyShortSymbol : preset.shortSymbol,
      currencyWordUnit: nextCode === 'CUSTOM' ? value.currencyWordUnit : preset.wordUnit,
    });
  };

  const sampleFullDate = splitIsoDate('2026-12-05', value.dateFormat).full;
  const samplePartialDate = splitIsoDate('2026-12-...', value.dateFormat).full;
  const sampleBlankDate = splitIsoDate('', value.dateFormat).full;

  const resolvedCfg = resolveCurrencyConfig(value);
  const sampleAmount =
    value.currencyCode === 'USD' || value.currencyCode === 'EUR' ? 2500.5 : 50000000;
  const sampleMoney = formatContractMoney(sampleAmount, value);
  const sampleDecimalPreview = formatNumberWithSeparators(
    1250.75,
    resolvedCfg.thousandsSep,
    resolvedCfg.decimalSep,
    2
  );
  const sampleWords = formatContractCurrencyWords(sampleAmount, value);

  return (
    <div className={layout === 'grid' ? 'grid grid-cols-1 lg:grid-cols-2 gap-4' : 'space-y-4'}>
      {/* Date Format Section */}
      <div className="glass-surface rounded-lg p-3.5 space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100">
          <Calendar className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          <span>{isEn ? 'Date Input & Display Format' : 'Định dạng nhập & hiển thị ngày tháng'}</span>
        </div>

        <AppSelect
          value={value.dateFormat}
          onValueChange={(v) => onChange({ ...value, dateFormat: v as ContractDateFormat })}
          className="w-full h-8"
        >
          <option value="dd/mm/yyyy">dd/mm/yyyy (Chuẩn Việt Nam — VD: 05/12/2026)</option>
          <option value="mm/dd/yyyy">mm/dd/yyyy (Chuẩn Mỹ/Quốc tế — VD: 12/05/2026)</option>
          <option value="yyyy-mm-dd">yyyy-mm-dd (Chuẩn ISO — VD: 2026-12-05)</option>
        </AppSelect>

        <div className="rounded-md bg-slate-100/80 dark:bg-slate-900/60 px-3 py-2 text-[11px] space-y-1 text-slate-600 dark:text-slate-300 font-mono-tabular">
          <div>
            {isEn ? 'Full date:' : 'Đủ ngày tháng năm:'}{' '}
            <span className="text-slate-900 dark:text-slate-100">{sampleFullDate}</span>
          </div>
          <div>
            {isEn ? 'Blank day only:' : 'Để trống ngày (chỉ nhập tháng/năm):'}{' '}
            <span className="text-amber-700 dark:text-amber-300">{samplePartialDate}</span>
          </div>
          <div>
            {isEn ? 'All blank:' : 'Để trống toàn bộ:'}{' '}
            <span className="text-amber-700 dark:text-amber-300">{sampleBlankDate}</span>
          </div>
        </div>
      </div>

      {/* Currency & Number Formatting Section */}
      <div className="glass-surface rounded-lg p-3.5 space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100">
          <Coins className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>{isEn ? 'Currency & Number Separator Format' : 'Loại tiền tệ & Định dạng hiển thị số'}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              {isEn ? 'Currency' : 'Loại tiền tệ'}
            </label>
            <AppSelect
              value={value.currencyCode}
              onValueChange={(v) => handleCurrencyChange(v as ContractCurrencyCode)}
              className="w-full h-8"
            >
              {Object.values(CONTRACT_CURRENCY_PRESETS).map((preset) => (
                <option key={preset.code} value={preset.code}>
                  {isEn ? preset.labelEn : preset.labelVi}
                </option>
              ))}
            </AppSelect>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              {isEn ? 'Thousands & Decimal Format' : 'Dấu ngăn cách 3 số & thập phân'}
            </label>
            <AppSelect
              value={value.numberFormat || 'auto'}
              onValueChange={(v) =>
                onChange({ ...value, numberFormat: v as ContractNumberFormat })
              }
              className="w-full h-8"
            >
              {CONTRACT_NUMBER_FORMAT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {isEn ? opt.labelEn : opt.labelVi}
                </option>
              ))}
            </AppSelect>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <TextInput
            label={isEn ? 'Document Unit' : 'Đơn vị trong văn bản'}
            value={value.currencyUnitLabel}
            onChange={(e) => onChange({ ...value, currencyUnitLabel: e.target.value })}
            maxLength={40}
            placeholder="VD: đồng, VNĐ, USD"
          />
          <TextInput
            label={isEn ? 'Short Symbol' : 'Ký hiệu gọn (bảng/UI)'}
            value={value.currencyShortSymbol}
            onChange={(e) => onChange({ ...value, currencyShortSymbol: e.target.value })}
            maxLength={20}
            placeholder="VD: đ, $, €"
          />
          <TextInput
            label={isEn ? 'Word Suffix' : 'Đơn vị đọc bằng chữ'}
            value={value.currencyWordUnit}
            onChange={(e) => onChange({ ...value, currencyWordUnit: e.target.value })}
            maxLength={60}
            placeholder="VD: đồng, đô la Mỹ"
          />
        </div>

        <div className="rounded-md bg-slate-100/80 dark:bg-slate-900/60 px-3 py-2 text-[11px] space-y-0.5 text-slate-600 dark:text-slate-300">
          <div className="font-mono-tabular">
            {isEn ? 'Amount preview:' : 'Hiển thị tiền:'}{' '}
            <strong className="text-slate-900 dark:text-slate-100">
              {sampleMoney} {value.currencyUnitLabel || 'đồng'}
            </strong>{' '}
            ({value.currencyShortSymbol || 'đ'}) ·{' '}
            <span>
              {isEn ? 'Decimal:' : 'Thập phân:'}{' '}
              <strong className="text-slate-900 dark:text-slate-100">{sampleDecimalPreview}</strong>
            </span>
          </div>
          <div className="italic text-slate-700 dark:text-slate-200">
            {isEn ? 'In words:' : 'Bằng chữ:'} {sampleWords}.
          </div>
        </div>
      </div>
    </div>
  );
}
