'use client';

import { useRef, useState } from 'react';
import { FileUp, Loader2, Sparkles, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { Modal } from '@/components/ui/Overlays';
import { CompactButton } from '@/components/ui/BasePage';
import { TextArea } from '@/components/ui/FormControls';
import { executeAiPrompt } from '@/lib/ai/execute-ai-prompt';
import type { UserAiProvider } from '@/shared/providers/catalog';
import {
  parseEtbmtTextFallback,
  type BiddingContractType,
  type BiddingPackageType,
  type BiddingSelectionMethod,
  type ParsedEtbmtFields,
} from '@/shared/bidding/schema';

interface BiddingAiImportModalProps {
  open: boolean;
  onClose: () => void;
  aiProviders: UserAiProvider[];
  selectedProviderId?: string;
  selectedModel?: string;
  isOnline: boolean;
  isEn: boolean;
  onApplyParsedDraft: (draft: ParsedEtbmtFields) => void;
  onDataChanged?: () => Promise<void>;
}

const VALID_PKG_TYPES: BiddingPackageType[] = [
  'GOODS',
  'CONSTRUCTION',
  'CONSULTING',
  'NON_CONSULTING',
  'MIXED',
];
const VALID_METHODS: BiddingSelectionMethod[] = [
  'OPEN_BIDDING',
  'COMPETITIVE_OFFERING',
  'DIRECT_APPOINTMENT',
  'LIMITED_BIDDING',
  'DIRECT_PROCUREMENT',
];
const VALID_CONTRACT_TYPES: BiddingContractType[] = [
  'LUMP_SUM',
  'FIXED_UNIT_PRICE',
  'ADJUSTABLE_UNIT_PRICE',
  'TIME_BASED',
  'OUTPUT_BASED',
];

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function BiddingAiImportModal({
  open,
  onClose,
  aiProviders,
  selectedProviderId,
  selectedModel,
  isOnline,
  isEn,
  onApplyParsedDraft,
  onDataChanged,
}: BiddingAiImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rawText, setRawText] = useState('');
  const [busy, setBusy] = useState(false);

  const hasReadyAi = isOnline && aiProviders.some((p) => p.isActive);

  const handleLoadFile = async (file: File) => {
    try {
      const nameLower = file.name.toLowerCase();
      if (nameLower.endsWith('.docx')) {
        const mammoth = await import('mammoth');
        const buf = await file.arrayBuffer();
        const extracted = await mammoth.extractRawText({ arrayBuffer: buf });
        setRawText(extracted.value.slice(0, 12000));
      } else if (nameLower.endsWith('.txt') || nameLower.endsWith('.md') || nameLower.endsWith('.csv')) {
        const text = await file.text();
        setRawText(text.slice(0, 12000));
      } else if (nameLower.endsWith('.pdf')) {
        const [{ parsePdfBuffer }, { renderDocModel }] = await Promise.all([
          import('@/shared/engine/pdf-parser'),
          import('@/shared/engine/renderers'),
        ]);
        const buf = await file.arrayBuffer();
        const parsed = await parsePdfBuffer(buf, file.name, { maxPages: 12 });
        const txtOut = await renderDocModel(parsed.model, 'txt');
        const combined = (txtOut.previewText || (await txtOut.blob.text())).trim();
        if (!combined || parsed.pdfMeta.isScannedLikely) {
          toast.error(
            isEn
              ? 'Scanned PDF has no selectable text. Paste E-TBMT text instead.'
              : 'PDF ảnh scan không có lớp text chọn được. Vui lòng dán nội dung E-TBMT.'
          );
          return;
        }
        setRawText(combined.slice(0, 12000));
      } else {
        const text = await file.text();
        setRawText(text.slice(0, 12000));
      }
      toast.success(isEn ? `Loaded "${file.name}"` : `Đã nạp nội dung từ "${file.name}"`);
    } catch {
      toast.error(isEn ? 'Could not read selected file.' : 'Không đọc được nội dung tệp.');
    }
  };

  const handleQuickRegexExtract = () => {
    if (!rawText.trim()) return;
    const parsed = parseEtbmtTextFallback(rawText);
    if (!parsed.packageName) {
      parsed.packageName = rawText.trim().split('\n')[0]?.slice(0, 180) || 'Gói thầu mới từ E-TBMT';
    }
    onApplyParsedDraft(parsed);
    onClose();
  };

  const handleAiExtract = async () => {
    if (!rawText.trim()) return;
    if (!hasReadyAi) {
      handleQuickRegexExtract();
      return;
    }

    setBusy(true);
    try {
      const fallback = parseEtbmtTextFallback(rawText);
      const res = await executeAiPrompt({
        aiProviders,
        providerId: selectedProviderId,
        model: selectedModel,
        isOnline,
        outputFormat: 'json',
        jobLabel: 'Bóc tách thông tin E-TBMT (Đấu thầu)',
        inputSummary: `${rawText.slice(0, 120)}...`,
        onDataChanged,
        prompt: [
          'Hãy trích xuất thông tin Thông báo mời thầu (E-TBMT / E-HSMT) Việt Nam thành duy nhất 1 JSON object hợp lệ với các khóa chính xác sau:',
          'packageCode (chuỗi, ví dụ IB2600...), khlcntCode (chuỗi, ví dụ PL2600...), packageName (tên gói thầu),',
          'packageType (1 trong: GOODS, CONSTRUCTION, CONSULTING, NON_CONSULTING, MIXED),',
          'selectionMethod (1 trong: OPEN_BIDDING, COMPETITIVE_OFFERING, DIRECT_APPOINTMENT, LIMITED_BIDDING, DIRECT_PROCUREMENT),',
          'contractType (1 trong: LUMP_SUM, FIXED_UNIT_PRICE, ADJUSTABLE_UNIT_PRICE, TIME_BASED, OUTPUT_BASED),',
          'estimatedPrice (số nguyên VNĐ, không dấu chấm/phẩy), bidClosingDate (YYYY-MM-DD hoặc rỗng), investorName (tên Chủ đầu tư / Bên mời thầu).',
          'Chỉ trả về JSON thuần, không giải thích thêm.',
        ].join(' '),
        text: rawText.slice(0, 12000),
      });

      const obj = extractJsonObject(res.outputText);
      if (!obj) {
        toast.warning(
          isEn
            ? 'AI response was not JSON, used rule-based extraction fallback.'
            : 'AI trả về không đúng JSON, đã tự động tách bằng bộ lọc mẫu.'
        );
        handleQuickRegexExtract();
        return;
      }

      const merged: ParsedEtbmtFields = {
        packageCode:
          typeof obj.packageCode === 'string' && obj.packageCode.trim()
            ? obj.packageCode.trim()
            : fallback.packageCode,
        khlcntCode:
          typeof obj.khlcntCode === 'string' && obj.khlcntCode.trim()
            ? obj.khlcntCode.trim()
            : fallback.khlcntCode,
        packageName:
          typeof obj.packageName === 'string' && obj.packageName.trim()
            ? obj.packageName.trim()
            : fallback.packageName || 'Gói thầu mới từ E-TBMT',
        packageType: VALID_PKG_TYPES.includes(obj.packageType as BiddingPackageType)
          ? (obj.packageType as BiddingPackageType)
          : fallback.packageType,
        selectionMethod: VALID_METHODS.includes(obj.selectionMethod as BiddingSelectionMethod)
          ? (obj.selectionMethod as BiddingSelectionMethod)
          : fallback.selectionMethod,
        contractType: VALID_CONTRACT_TYPES.includes(obj.contractType as BiddingContractType)
          ? (obj.contractType as BiddingContractType)
          : fallback.contractType,
        estimatedPrice:
          typeof obj.estimatedPrice === 'number' && obj.estimatedPrice > 0
            ? Math.round(obj.estimatedPrice)
            : Number(String(obj.estimatedPrice || '').replace(/[^0-9]/g, '')) ||
              fallback.estimatedPrice,
        bidClosingDate:
          typeof obj.bidClosingDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.bidClosingDate.trim())
            ? obj.bidClosingDate.trim()
            : fallback.bidClosingDate,
        investorName:
          typeof obj.investorName === 'string' && obj.investorName.trim()
            ? obj.investorName.trim()
            : fallback.investorName,
      };

      onApplyParsedDraft(merged);
      toast.success(
        isEn
          ? 'Extracted E-TBMT fields. Review and confirm package creation.'
          : 'Đã bóc tách thông tin E-TBMT. Vui lòng kiểm tra lại và nhấn Lưu.'
      );
      onClose();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
          ? 'AI extraction failed.'
          : 'Không thể bóc tách bằng AI — hãy thử nút Tách nhanh offline.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-xl"
      title={isEn ? 'Create Package from E-TBMT / E-HSMT' : 'Tạo nhanh gói thầu từ E-TBMT / E-HSMT'}
      subtitle={
        isEn
          ? 'Paste announcement text or upload a .docx / .pdf / .txt file to auto-fill package metadata.'
          : 'Dán nội dung Thông báo mời thầu (e-GP) hoặc nạp tệp .docx / .pdf để tự động điền thông tin gói thầu.'
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.docx,.pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleLoadFile(file);
              }}
            />
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>{isEn ? 'Load File (.docx/.pdf)' : 'Nạp tệp (.docx/.pdf)'}</span>
            </CompactButton>
          </div>

          <div className="flex items-center gap-2">
            <CompactButton type="button" variant="ghost" size="sm" onClick={onClose}>
              <span>{isEn ? 'Cancel' : 'Hủy'}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={!rawText.trim() || busy}
              onClick={handleQuickRegexExtract}
            >
              <Wand2 className="h-3.5 w-3.5" />
              <span>{isEn ? 'Quick Parse (Offline)' : 'Tách nhanh (Offline)'}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant="primary"
              size="sm"
              disabled={!rawText.trim() || busy}
              onClick={() => void handleAiExtract()}
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>
                {busy
                  ? isEn
                    ? 'Extracting...'
                    : 'Đang bóc tách...'
                  : hasReadyAi
                  ? isEn
                    ? 'Extract with AI'
                    : 'Bóc tách bằng AI'
                  : isEn
                  ? 'Parse Now'
                  : 'Tách thông tin'}
              </span>
            </CompactButton>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        <TextArea
          label={isEn ? 'E-TBMT / Announcement Content' : 'Nội dung Thông báo mời thầu (E-TBMT)'}
          value={rawText}
          maxLength={12000}
          rows={9}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={
            isEn
              ? 'Paste package code (IB...), package name, investor, estimated price, bid closing date...'
              : 'Ví dụ:\nMã TBMT: IB2600084521 | KHLCNT: PL2600019204\nTên gói thầu: Mua sắm thiết bị CNTT...\nBên mời thầu: Phòng Văn hóa...\nGiá gói thầu: 1.850.000.000 VNĐ\nThời điểm đóng thầu: 30/06/2026'
          }
        />
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {hasReadyAi
            ? isEn
              ? 'AI extraction is ready. You can also use Quick Parse offline anytime.'
              : 'Có thể dùng AI để bóc tách ngữ nghĩa sâu hoặc dùng "Tách nhanh (Offline)" ngay cả khi mất mạng.'
            : isEn
            ? 'No active AI provider detected — Quick Rule-based Parser will run locally.'
            : 'Chưa bật AI provider — hệ thống sẽ dùng bộ tách chuẩn E-TBMT cục bộ hoàn toàn miễn phí.'}
        </p>
      </div>
    </Modal>
  );
}
