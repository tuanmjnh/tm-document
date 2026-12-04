'use client';

import { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Cpu, FileImage, Loader2, Sparkles, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { useI18n } from '@/lib/i18n/I18nProvider';
import {
  executeAiPrompt,
  fileToAiImageInput,
  resolveActiveAiProvider,
  type AiImageInput,
} from '@/lib/ai/execute-ai-prompt';
import {
  chromeExtractStructuredJson,
  getChromeLocalStatus,
} from '@/lib/ai/chrome-ai-service';
import { isChromeLocalProvider, type UserAiProvider } from '@/shared/providers/catalog';
import type { ContractLineItem, PartyProfile } from '@/shared/contracts/schema';
import { Modal } from '@/components/ui/Overlays';
import { CompactButton } from '@/components/ui/BasePage';
import { TextArea } from '@/components/ui/FormControls';

export interface ExtractedContractPayload {
  contractNumber?: string;
  packageName?: string;
  partyA?: Partial<PartyProfile>;
  partyB?: Partial<PartyProfile>;
  items?: Array<{
    name: string;
    unit?: string;
    quantity?: number;
    unitPrice?: number;
    vatRate?: number;
  }>;
}

interface ContractSmartExtractModalProps {
  open: boolean;
  onClose: () => void;
  aiProviders: UserAiProvider[];
  selectedProviderId?: string;
  selectedModel?: string;
  isOnline: boolean;
  onApplyExtracted: (payload: ExtractedContractPayload) => void;
}

const EXTRACT_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    contractNumber: { type: 'string' },
    packageName: { type: 'string' },
    partyA: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        taxCode: { type: 'string' },
        address: { type: 'string' },
        phone: { type: 'string' },
        representativeName: { type: 'string' },
        representativeTitle: { type: 'string' },
        bankAccount: { type: 'string' },
        bankName: { type: 'string' },
      },
    },
    partyB: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        taxCode: { type: 'string' },
        address: { type: 'string' },
        phone: { type: 'string' },
        representativeName: { type: 'string' },
        representativeTitle: { type: 'string' },
        bankAccount: { type: 'string' },
        bankName: { type: 'string' },
      },
    },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          unit: { type: 'string' },
          quantity: { type: 'number' },
          unitPrice: { type: 'number' },
          vatRate: { type: 'number' },
        },
        required: ['name'],
      },
    },
  },
};

function sanitizeExtractedPayload(raw: unknown): ExtractedContractPayload {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const pickStr = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
  const pickParty = (p: unknown): Partial<PartyProfile> | undefined => {
    if (!p || typeof p !== 'object') return undefined;
    const rec = p as Record<string, unknown>;
    const party: Partial<PartyProfile> = {};
    const fields: Array<keyof PartyProfile> = [
      'name',
      'taxCode',
      'address',
      'phone',
      'representativeName',
      'representativeTitle',
      'bankAccount',
      'bankName',
    ];
    for (const f of fields) {
      const val = pickStr(rec[f]);
      if (val) {
        (party as Record<string, string>)[f] = val;
      }
    }
    return Object.keys(party).length > 0 ? party : undefined;
  };

  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items: ExtractedContractPayload['items'] = [];
  for (const row of rawItems) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const name = pickStr(r.name);
    if (!name) continue;
    items.push({
      name,
      unit: pickStr(r.unit) || 'Bộ',
      quantity: typeof r.quantity === 'number' && r.quantity > 0 ? r.quantity : 1,
      unitPrice: typeof r.unitPrice === 'number' && r.unitPrice >= 0 ? r.unitPrice : 0,
      vatRate: typeof r.vatRate === 'number' && r.vatRate >= 0 ? r.vatRate : 8,
    });
  }

  return {
    contractNumber: pickStr(obj.contractNumber),
    packageName: pickStr(obj.packageName),
    partyA: pickParty(obj.partyA),
    partyB: pickParty(obj.partyB),
    items: items.length > 0 ? items : undefined,
  };
}

function parseJsonFromAiText(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  const sliced = start >= 0 && end > start ? candidate.slice(start, end + 1) : candidate;
  return JSON.parse(sliced);
}

export function ContractSmartExtractModal({
  open,
  onClose,
  aiProviders,
  selectedProviderId,
  selectedModel,
  isOnline,
  onApplyExtracted,
}: ContractSmartExtractModalProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [rawText, setRawText] = useState('');
  const [attachedImages, setAttachedImages] = useState<AiImageInput[]>([]);
  const [attachedFileName, setAttachedFileName] = useState('');
  const [readingFile, setReadingFile] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [engineLabel, setEngineLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [extracted, setExtracted] = useState<ExtractedContractPayload | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadSourceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setReadingFile(true);
    setErrorMsg('');
    try {
      const lower = file.name.toLowerCase();
      if (file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(lower)) {
        const img = await fileToAiImageInput(file, file.name);
        setAttachedImages([img]);
        setAttachedFileName(file.name);
        toast.success(
          isEn
            ? `Attached ${file.name} for Vision OCR extraction.`
            : `Đã đính kèm ảnh ${file.name} (ĐKKD / Báo giá) sẵn sàng nhận diện AI.`
        );
      } else if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
        const [{ parseFileToDocModel }, { docModelToPlainText }] = await Promise.all([
          import('@/shared/engine/parsers'),
          import('@/shared/docmodel/schema'),
        ]);
        const docModel = await parseFileToDocModel(file);
        const extractedText = docModelToPlainText(docModel).trim();
        if (extractedText.length >= 40) {
          setRawText((prev) => (prev ? `${prev}\n\n${extractedText}` : extractedText).slice(0, 8000));
          setAttachedImages([]);
          setAttachedFileName(file.name);
          toast.success(
            isEn
              ? `Read text from ${file.name} (${extractedText.length} chars).`
              : `Đã đọc nội dung từ ${file.name} (${extractedText.length} ký tự).`
          );
        } else {
          // Scanned PDF with no selectable text -> render first 2 pages as images for Vision OCR
          const { pdfToImages } = await import('@/shared/engine/pdf-tools');
          const renderedPages = await pdfToImages(file, {
            format: 'jpeg',
            scale: 1.5,
            quality: 0.85,
            rangeStr: '1-2',
          });
          const imgs: AiImageInput[] = [];
          for (const page of renderedPages.images.slice(0, 2)) {
            imgs.push(await fileToAiImageInput(page.blob, `${file.name} - Trang ${page.pageNum}`));
          }
          setAttachedImages(imgs);
          setAttachedFileName(`${file.name} (${imgs.length} trang scan)`);
          toast.success(
            isEn
              ? `Converted scanned PDF (${imgs.length} page(s)) for Vision OCR.`
              : `Đã chuyển PDF scan (${imgs.length} trang) sang ảnh để nhận diện AI Vision.`
          );
        }
      } else {
        const txt = await file.text();
        setRawText(txt.slice(0, 8000));
        setAttachedImages([]);
        setAttachedFileName(file.name);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Could not read the uploaded file.'
          : 'Không đọc được tệp đã tải lên.'
      );
    } finally {
      setReadingFile(false);
      e.target.value = '';
    }
  };

  const handleExtract = async () => {
    if (!rawText.trim() && attachedImages.length === 0) {
      setErrorMsg(
        isEn
          ? 'Please paste text or upload a business license (ĐKKD) image / PDF.'
          : 'Vui lòng dán nội dung email/báo giá hoặc tải ảnh/PDF Giấy phép ĐKKD.'
      );
      return;
    }

    setExtracting(true);
    setErrorMsg('');
    setExtracted(null);

    const schemaDescription = `Trả về JSON duy nhất với các trường tùy chọn:
{
  "contractNumber": "Số hợp đồng nếu có",
  "packageName": "Tên gói thầu / hợp đồng",
  "partyA": { "name": "", "taxCode": "", "address": "", "phone": "", "representativeName": "", "representativeTitle": "", "bankAccount": "", "bankName": "" },
  "partyB": { "name": "", "taxCode": "", "address": "", "phone": "", "representativeName": "", "representativeTitle": "", "bankAccount": "", "bankName": "" },
  "items": [{ "name": "Tên hàng hóa/dịch vụ", "unit": "Bộ/Chiếc/Gói", "quantity": 1, "unitPrice": 1000000, "vatRate": 8 }]
}
Chỉ trích xuất thông tin có thực trong văn bản/ảnh ĐKKD. Nếu chỉ có 1 doanh nghiệp trên Giấy phép ĐKKD, điền vào partyA.`;

    try {
      const activeProvider = resolveActiveAiProvider(aiProviders, selectedProviderId);
      const useChrome =
        attachedImages.length === 0 &&
        (Boolean(activeProvider && isChromeLocalProvider(activeProvider)) || !isOnline);

      if (useChrome) {
        try {
          const status = await getChromeLocalStatus(true);
          if (status.overallStatus === 'READY') {
            const rawObj = await chromeExtractStructuredJson<Record<string, unknown>>(
              rawText,
              schemaDescription,
              EXTRACT_RESPONSE_SCHEMA
            );
            const cleaned = sanitizeExtractedPayload(rawObj);
            setExtracted(cleaned);
            setEngineLabel('Chrome Built-in AI · extractJSON (100% Offline)');
            return;
          }
        } catch (chromeErr) {
          if (activeProvider && isChromeLocalProvider(activeProvider)) {
            throw chromeErr;
          }
        }
      }

      const res = await executeAiPrompt({
        aiProviders,
        providerId: selectedProviderId,
        model: selectedModel,
        prompt: `Trích xuất thông tin doanh nghiệp / hợp đồng từ ${
          attachedImages.length > 0 ? 'ảnh Giấy phép ĐKKD / báo giá đính kèm' : 'đoạn văn bản'
        } dưới đây. ${schemaDescription}`,
        text: rawText.trim() ? rawText.slice(0, 12_000) : undefined,
        images: attachedImages.length > 0 ? attachedImages : undefined,
        outputFormat: 'json',
        isOnline,
        jobLabel:
          attachedImages.length > 0
            ? 'OCR ĐKKD / Báo giá Hợp đồng (Vision AI)'
            : 'Trích xuất thông tin Hợp đồng bằng AI',
        inputSummary: attachedFileName || `${rawText.trim().slice(0, 60)}...`,
      });

      const parsed = parseJsonFromAiText(res.outputText);
      const cleaned = sanitizeExtractedPayload(parsed);
      setExtracted(cleaned);
      setEngineLabel(`${res.providerName} · ${res.modelUsed}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Could not extract structured fields from the input.'
          : 'Không thể trích xuất dữ liệu hợp đồng từ nội dung đã cung cấp.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleApply = () => {
    if (!extracted) return;
    onApplyExtracted(extracted);
    toast.success(
      isEn
        ? 'Auto-filled extracted contract details!'
        : 'Đã tự động điền thông tin trích xuất vào hồ sơ hợp đồng!'
    );
    onClose();
  };

  const hasAnyData =
    Boolean(extracted?.contractNumber) ||
    Boolean(extracted?.packageName) ||
    Boolean(extracted?.partyA) ||
    Boolean(extracted?.partyB) ||
    Boolean(extracted?.items?.length);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEn ? 'Smart Extract from Email / Brief' : 'Điền nhanh từ Email / Tin nhắn / Báo giá (AI)'}
      subtitle={
        isEn
          ? 'Paste raw text to auto-fill Party A, Party B, Tax Codes & Line Items — supports 100% offline Chrome Built-in AI extractJSON.'
          : 'Dán thông tin thô từ khách hàng để tự điền Bên A, Bên B, MST, Đại diện & Hạng mục — ưu tiên Chrome Built-in AI chạy cục bộ khi bật hoặc ngoại tuyến.'
      }
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-3.5">
        {/* Upload ĐKKD Image / PDF bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 px-3 py-2">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 min-w-0">
            <FileImage className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="truncate">
              {attachedFileName
                ? attachedFileName
                : isEn
                ? 'Upload business license photo (ĐKKD), invoice, or PDF quotation'
                : 'Tải ảnh chụp Giấy phép ĐKKD, hóa đơn hoặc PDF báo giá (Vision OCR)'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {attachedFileName && (
              <CompactButton
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => {
                  setAttachedImages([]);
                  setAttachedFileName('');
                }}
              >
                <X className="h-3.5 w-3.5" />
              </CompactButton>
            )}
            <CompactButton
              type="button"
              variant="secondary"
              size="xs"
              disabled={readingFile || extracting}
              onClick={() => fileInputRef.current?.click()}
            >
              {readingFile ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>{isEn ? 'Upload Image / PDF' : 'Tải ảnh ĐKKD / PDF'}</span>
            </CompactButton>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf,.txt,.csv"
              className="hidden"
              onChange={(e) => void handleUploadSourceFile(e)}
            />
          </div>
        </div>

        <TextArea
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          maxLength={8000}
          rows={5}
          placeholder={
            isEn
              ? 'Or paste text: Party A: ABC Trading Co., Ltd - Tax ID: 0101234567 - Rep: Nguyen Van A (Director)...'
              : 'Hoặc dán văn bản: Bên A: Công ty TNHH Thương mại ABC, MST 0101234567, Đ/c: 123 Nguyễn Trãi, Hà Nội, Đại diện: Ông Nguyễn Văn A - Giám đốc, STK: 1900123456 tại Vietcombank.\nHàng hóa: 02 Máy chủ Dell PowerEdge giá 45.000.000 đ/bộ (VAT 8%)...'
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <Cpu className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              {isEn
                ? 'Preserves existing fields that are not found in text'
                : 'Chỉ cập nhật các trường trích xuất được, giữ nguyên phần đã nhập khác'}
            </span>
          </span>
          <CompactButton
            type="button"
            variant="primary"
            disabled={extracting}
            onClick={() => void handleExtract()}
          >
            {extracting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>
              {extracting
                ? isEn
                  ? 'Extracting...'
                  : 'Đang trích xuất...'
                : isEn
                ? 'Extract Contract Info'
                : 'Phân tích & Trích xuất'}
            </span>
          </CompactButton>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/8 p-2.5 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {extracted && (
          <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-900/60 p-3 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{isEn ? 'Extracted Preview' : 'Kết quả trích xuất'}</span>
              </span>
              {engineLabel && (
                <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                  {engineLabel}
                </span>
              )}
            </div>

            {!hasAnyData ? (
              <p className="text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'No recognizable Party A/B or item fields found. Try adding clearer labels.'
                  : 'Không nhận diện được trường thông tin Bên A/Bên B hoặc hàng hóa rõ ràng.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {extracted.partyA && (
                  <div className="rounded-md border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-950/50 p-2.5 space-y-1">
                    <p className="font-medium text-blue-700 dark:text-blue-300">Bên A</p>
                    {extracted.partyA.name && <p>{extracted.partyA.name}</p>}
                    {extracted.partyA.taxCode && (
                      <p className="font-mono-tabular text-[11px] text-slate-500">
                        MST: {extracted.partyA.taxCode}
                      </p>
                    )}
                    {extracted.partyA.representativeName && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        Đại diện: {extracted.partyA.representativeName}
                        {extracted.partyA.representativeTitle
                          ? ` (${extracted.partyA.representativeTitle})`
                          : ''}
                      </p>
                    )}
                    {extracted.partyA.address && (
                      <p className="text-[11px] text-slate-500">{extracted.partyA.address}</p>
                    )}
                  </div>
                )}

                {extracted.partyB && (
                  <div className="rounded-md border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-950/50 p-2.5 space-y-1">
                    <p className="font-medium text-emerald-700 dark:text-emerald-300">Bên B</p>
                    {extracted.partyB.name && <p>{extracted.partyB.name}</p>}
                    {extracted.partyB.taxCode && (
                      <p className="font-mono-tabular text-[11px] text-slate-500">
                        MST: {extracted.partyB.taxCode}
                      </p>
                    )}
                    {extracted.partyB.representativeName && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        Đại diện: {extracted.partyB.representativeName}
                        {extracted.partyB.representativeTitle
                          ? ` (${extracted.partyB.representativeTitle})`
                          : ''}
                      </p>
                    )}
                    {extracted.partyB.address && (
                      <p className="text-[11px] text-slate-500">{extracted.partyB.address}</p>
                    )}
                  </div>
                )}

                {(extracted.contractNumber || extracted.packageName) && (
                  <div className="sm:col-span-2 rounded-md border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-950/50 p-2.5 space-y-0.5">
                    {extracted.contractNumber && (
                      <p>
                        <span className="text-slate-500">Số HĐ:</span>{' '}
                        <span className="font-mono-tabular">{extracted.contractNumber}</span>
                      </p>
                    )}
                    {extracted.packageName && (
                      <p>
                        <span className="text-slate-500">Tên gói:</span> {extracted.packageName}
                      </p>
                    )}
                  </div>
                )}

                {extracted.items && extracted.items.length > 0 && (
                  <div className="sm:col-span-2 rounded-md border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-950/50 p-2.5 space-y-1">
                    <p className="font-medium text-slate-700 dark:text-slate-200">
                      Hạng mục ({extracted.items.length})
                    </p>
                    {extracted.items.map((it, idx) => (
                      <p key={idx} className="text-[11px] text-slate-600 dark:text-slate-300">
                        • {it.name} — {it.quantity} {it.unit} ×{' '}
                        <span className="font-mono-tabular">
                          {(it.unitPrice || 0).toLocaleString('vi-VN')} đ
                        </span>
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end pt-1">
              <CompactButton
                type="button"
                variant="primary"
                disabled={!hasAnyData}
                onClick={handleApply}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>
                  {isEn ? 'Apply to Contract Dossier' : 'Áp dụng vào hồ sơ hợp đồng'}
                </span>
              </CompactButton>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function mapExtractedItemsToLineItems(
  items: NonNullable<ExtractedContractPayload['items']>
): ContractLineItem[] {
  return items.map((it, idx) => ({
    id: `item-ai-${Date.now()}-${idx}`,
    stt: idx + 1,
    name: it.name,
    spec: it.vatRate ? `VAT ${it.vatRate}%` : '',
    unit: it.unit || 'Bộ',
    quantity: it.quantity && it.quantity > 0 ? it.quantity : 1,
    unitPrice: it.unitPrice && it.unitPrice >= 0 ? it.unitPrice : 0,
  }));
}
