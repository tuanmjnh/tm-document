'use client';

import { useState } from 'react';
import { CheckCircle2, Copy, Loader2, Save, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Modal } from '@/components/ui/Overlays';
import { CompactButton } from '@/components/ui/BasePage';
import { TextArea } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { executeAiPrompt } from '@/lib/ai/execute-ai-prompt';
import type { UserAiProvider } from '@/shared/providers/catalog';
import {
  BIDDING_CONTRACT_TYPE_META,
  BIDDING_PACKAGE_TYPE_META,
  BIDDING_SELECTION_METHOD_META,
} from '@/shared/bidding/master-data';
import {
  formatBiddingMoney,
  type BiddingProject,
  type BiddingTask,
} from '@/shared/bidding/schema';

type AiReviewMode =
  | 'ehsmt-checklist'
  | 'clarification-draft'
  | 'contract-risk';

interface BiddingAiReviewModalProps {
  open: boolean;
  onClose: () => void;
  project: BiddingProject;
  focusTask: BiddingTask | null;
  aiProviders: UserAiProvider[];
  selectedProviderId?: string;
  selectedModel?: string;
  isOnline: boolean;
  isEn: boolean;
  onSaveNotesToProject: (notes: string) => Promise<void>;
  onDataChanged?: () => Promise<void>;
}

export function BiddingAiReviewModal({
  open,
  onClose,
  project,
  focusTask,
  aiProviders,
  selectedProviderId,
  selectedModel,
  isOnline,
  isEn,
  onSaveNotesToProject,
  onDataChanged,
}: BiddingAiReviewModalProps) {
  const [mode, setMode] = useState<AiReviewMode>('ehsmt-checklist');
  const [inputContext, setInputContext] = useState('');
  const [resultText, setResultText] = useState('');
  const [running, setRunning] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);

  const handleRunAi = async () => {
    setRunning(true);
    try {
      const pkgMeta = BIDDING_PACKAGE_TYPE_META[project.packageType];
      const methodMeta = BIDDING_SELECTION_METHOD_META[project.selectionMethod];
      const contractMeta = BIDDING_CONTRACT_TYPE_META[project.contractType];

      const modeInstruction =
        mode === 'ehsmt-checklist'
          ? 'Hãy lập Checklist kiểm tra chéo E-HSMT / E-HSDT chi tiết, chỉ ra các tiêu chí dễ bị sót (hợp lệ, năng lực tài chính, hợp đồng tương tự, nhân sự chủ chốt, bảo đảm dự thầu, CO/CQ hoặc hoàn công theo loại gói thầu).'
          : mode === 'clarification-draft'
          ? 'Hãy rà soát các điểm có nguy cơ mâu thuẫn hoặc hạn chế cạnh tranh và soạn sẵn các câu hỏi/đề nghị làm rõ E-HSMT (hoặc văn bản giải trình E-HSDT) chuẩn văn phong hành chính Việt Nam để gửi lên hệ thống e-GP trước hạn 03 ngày làm việc.'
          : 'Hãy phân tích rủi ro điều khoản hợp đồng, lịch thanh toán, mức bảo đảm thực hiện hợp đồng (2%–10%), tạm ứng, phạt vi phạm, bảo hành và các điểm cần lưu ý khi thương thảo hợp đồng.';

      const contextBlock = [
        `Gói thầu: ${project.packageName}`,
        `Mã E-TBMT: ${project.packageCode || 'Chưa có'} | KHLCNT: ${project.khlcntCode || 'Chưa có'}`,
        `Loại gói thầu: ${pkgMeta.labelVi} (${pkgMeta.acceptanceHintVi})`,
        `Hình thức LCNT: ${methodMeta.labelVi}${project.shortenedProcess ? ' (Rút gọn 4 bước)' : ' (7 giai đoạn)'}`,
        `Loại hợp đồng: ${contractMeta.labelVi} | Giá gói thầu: ${formatBiddingMoney(project.estimatedPrice, project.currencyCode)}`,
        `Chủ đầu tư: ${project.investorName || 'Chưa nhập'} | Nhà thầu: ${project.contractorName || 'Chưa nhập'}`,
        focusTask
          ? `Đầu việc đang tập trung: [${focusTask.id}] ${focusTask.title} — Đầu ra: ${focusTask.deliverable}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const res = await executeAiPrompt({
        aiProviders,
        providerId: selectedProviderId,
        model: selectedModel,
        isOnline,
        outputFormat: 'markdown',
        jobLabel: `AI Đấu thầu (${project.packageCode || project.packageName})`,
        inputSummary: focusTask?.id || mode,
        onDataChanged,
        prompt: [
          'Bạn là chuyên gia tư vấn đấu thầu và pháp chế theo Luật Đấu thầu số 22/2023/QH15 và Nghị định 24/2024/NĐ-CP.',
          modeInstruction,
          'Trả lời ngắn gọn, chia mục rõ ràng bằng tiếng Việt.',
        ].join(' '),
        text: `${contextBlock}${inputContext.trim() ? `\n\n--- TÀI LIỆU / NGỮ CẢNH BỔ SUNG ---\n${inputContext.trim()}` : ''}`,
      });

      setResultText(res.outputText);
      toast.success(
        isEn
          ? `Analyzed with ${res.providerName}`
          : `Đã phân tích xong bằng ${res.providerName} (${res.modelUsed})`
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
          ? 'AI analysis failed.'
          : 'Không thể chạy phân tích AI.'
      );
    } finally {
      setRunning(false);
    }
  };

  const handleCopy = async () => {
    if (!resultText.trim()) return;
    try {
      await navigator.clipboard.writeText(resultText);
      toast.success(isEn ? 'Copied result' : 'Đã sao chép kết quả AI.');
    } catch {
      toast.error(isEn ? 'Copy failed' : 'Không thể sao chép.');
    }
  };

  const handleSaveToProject = async () => {
    if (!resultText.trim()) return;
    setSavingNotes(true);
    try {
      await onSaveNotesToProject(resultText.trim());
      toast.success(
        isEn
          ? 'Saved AI notes to package'
          : 'Đã lưu kết quả phân tích vào Ghi chú gói thầu.'
      );
    } finally {
      setSavingNotes(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      title={
        isEn
          ? 'AI Bidding & Compliance Assistant'
          : 'Trợ lý AI Rà soát Hồ sơ Đấu thầu'
      }
      subtitle={
        focusTask
          ? `${focusTask.id} · ${focusTask.title}`
          : `${project.packageCode || ''} · ${project.packageName}`
      }
      footer={
        <>
          <CompactButton type="button" variant="ghost" size="sm" onClick={onClose}>
            <span>{isEn ? 'Close' : 'Đóng'}</span>
          </CompactButton>
          {resultText.trim() && (
            <>
              <CompactButton type="button" variant="secondary" size="sm" onClick={handleCopy}>
                <Copy className="h-3.5 w-3.5" />
                <span>{isEn ? 'Copy' : 'Sao chép'}</span>
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={savingNotes}
                onClick={() => void handleSaveToProject()}
              >
                <Save className="h-3.5 w-3.5" />
                <span>
                  {savingNotes
                    ? isEn
                      ? 'Saving...'
                      : 'Đang lưu...'
                    : isEn
                    ? 'Save to Package Notes'
                    : 'Lưu vào gói thầu'}
                </span>
              </CompactButton>
            </>
          )}
          <CompactButton
            type="button"
            variant="primary"
            size="sm"
            disabled={running}
            onClick={() => void handleRunAi()}
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>
              {running
                ? isEn
                  ? 'Analyzing...'
                  : 'Đang phân tích...'
                : isEn
                ? 'Run AI Review'
                : 'Chạy phân tích AI'}
            </span>
          </CompactButton>
        </>
      }
    >
      <div className="space-y-3.5">
        <div className="space-y-1">
          <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
            {isEn ? 'Analysis Mode' : 'Chế độ rà soát pháp lý & hồ sơ'}
          </label>
          <AppSelect
            value={mode}
            onValueChange={(v) => setMode(v as AiReviewMode)}
          >
            <option value="ehsmt-checklist">
              {isEn
                ? 'E-HSMT / E-HSDT Cross-Check & Checklist'
                : 'Kiểm tra chéo E-HSMT / E-HSDT & Danh mục hồ sơ cần nộp'}
            </option>
            <option value="clarification-draft">
              {isEn
                ? 'Draft E-HSMT Clarification / E-HSDT Explanation'
                : 'Phát hiện điểm chưa rõ & Soạn câu hỏi làm rõ trên e-GP'}
            </option>
            <option value="contract-risk">
              {isEn
                ? 'Contract Negotiation & Guarantee Risk Review'
                : 'Rà soát rủi ro Thương thảo, Bảo lãnh (2–10%) & Nghiệm thu'}
            </option>
          </AppSelect>
        </div>

        <TextArea
          label={
            isEn
              ? 'Excerpt / Requirements to Analyze (optional)'
              : 'Đoạn trích E-HSMT, yêu cầu kỹ thuật hoặc điều khoản cần kiểm tra (tùy chọn)'
          }
          value={inputContext}
          maxLength={12000}
          rows={4}
          onChange={(e) => setInputContext(e.target.value)}
          placeholder={
            isEn
              ? 'Paste key clauses from E-HSMT, technical specs, or negotiation points...'
              : 'Dán nội dung trích từ E-HSMT, bảng thông số kỹ thuật hoặc các điều khoản thương thảo để AI đối chiếu sát thực tế...'
          }
        />

        {resultText ? (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{isEn ? 'AI Analysis Output' : 'Kết quả phân tích AI'}</span>
            </div>
            <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-slate-950/60 p-3 text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
              {resultText}
            </div>
          </div>
        ) : (
          project.aiReviewNotes && (
            <div className="space-y-1">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Latest Saved AI Notes on This Package'
                  : 'Ghi chú AI đã lưu trước đó cho gói thầu này'}
              </div>
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200/70 dark:border-white/[0.06] bg-slate-50/50 dark:bg-slate-900/40 p-2.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                {project.aiReviewNotes}
              </div>
            </div>
          )
        )}
      </div>
    </Modal>
  );
}
