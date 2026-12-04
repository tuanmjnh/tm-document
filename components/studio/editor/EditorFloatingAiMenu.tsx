'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileJson,
  FileText,
  Loader2,
  PenLine,
  Send,
  ShieldCheck,
  Sparkles,
  SpellCheck2,
  Wand2,
  X,
} from 'lucide-react';
import { isChromeLocalProvider, type UserAiProvider } from '@/shared/providers/catalog';
import { executeAiPrompt, resolveActiveAiProvider } from '@/lib/ai/execute-ai-prompt';
import { streamChromeLocalChat } from '@/lib/ai/chrome-ai-service';
import { TextArea } from '@/components/ui/FormControls';
import { CompactButton } from '@/components/ui/BasePage';
import { DropdownActions } from '@/components/ui/Overlays';

type FloatingPanelMode = 'menu' | 'draft' | 'spell' | 'style';

export type EditorBuiltInAiTask =
  | 'classify-doc'
  | 'extract-vn-fields'
  | 'review-style'
  | 'fix-capitalization'
  | 'summarize-trich-yeu'
  | 'rewrite-selection';

interface FloatingAiResult {
  title: string;
  model: string;
  text: string;
  canReplaceBody?: boolean;
}

interface EditorFloatingAiMenuProps {
  docPlainText: string;
  docTitle: string;
  isOnline: boolean;
  aiProviders: UserAiProvider[];
  selectedProviderId: string;
  selectedModel: string;
  errorCount: number;
  warnCount: number;
  hasAutoFixable: boolean;
  onRunBuiltInAiTask: (task: EditorBuiltInAiTask) => Promise<void>;
  onAutoFixStyle: () => void;
  onInsertTextToBody: (text: string, mode: 'append' | 'replace') => void;
  onOpenAiTab: () => void;
  onOpenJsonTemplates: () => void;
  onDataChanged: () => Promise<void>;
}

const DRAFT_QUICK_PROMPTS = [
  {
    id: 'continue',
    label: 'Viết tiếp đoạn văn bản',
    prompt:
      'Dựa trên nội dung văn bản hành chính hiện có, hãy viết tiếp 1–2 đoạn văn mạch lạc, văn phong công vụ trang trọng, chuẩn tiếng Việt theo Nghị định 30/2020/NĐ-CP. Chỉ trả về đoạn văn mới để chèn trực tiếp.',
  },
  {
    id: 'formalize',
    label: 'Chuẩn hóa văn phong công vụ',
    prompt:
      'Hãy biên tập lại phần nội dung chính của văn bản sau theo văn phong hành chính công vụ Việt Nam chuẩn mực, súc tích, rõ ràng, giữ nguyên số liệu và ý chính. Chỉ trả về văn bản đã biên tập.',
  },
  {
    id: 'closing',
    label: 'Gợi ý đoạn kết & yêu cầu triển khai',
    prompt:
      'Hãy viết 1 đoạn kết chuẩn công văn hành chính đề nghị các đơn vị nghiêm túc triển khai, thời hạn báo cáo và kết thúc bằng ký hiệu "./." theo Nghị định 30/2020/NĐ-CP.',
  },
];

export function EditorFloatingAiMenu({
  docPlainText,
  docTitle,
  isOnline,
  aiProviders,
  selectedProviderId,
  selectedModel,
  errorCount,
  warnCount,
  hasAutoFixable,
  onRunBuiltInAiTask,
  onAutoFixStyle,
  onInsertTextToBody,
  onOpenAiTab,
  onOpenJsonTemplates,
  onDataChanged,
}: EditorFloatingAiMenuProps) {
  const [open, setOpen] = useState(false);
  const [panelMode, setPanelMode] = useState<FloatingPanelMode>('menu');
  const [draftPrompt, setDraftPrompt] = useState('');
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<FloatingAiResult | null>(null);
  const [copied, setCopied] = useState(false);

  const totalIssues = errorCount + warnCount;

  const runQuickPrompt = async (
    label: string,
    prompt: string,
    canReplaceBody = false
  ) => {
    setBusyLabel(label);
    setErrorMsg(null);
    setResult(null);
    try {
      const activeProvider = resolveActiveAiProvider(aiProviders, selectedProviderId || undefined);

      if (activeProvider && isChromeLocalProvider(activeProvider)) {
        setResult({
          title: label,
          model: 'Chrome Built-in AI · gemini-nano (stream)',
          text: '',
          canReplaceBody,
        });
        const streamRes = await streamChromeLocalChat({
          systemPrompt: prompt,
          userPrompt: docPlainText.slice(0, 12_000),
          outputLanguage: 'vi',
          onChunk: (_delta, accumulated) => {
            setResult({
              title: label,
              model: 'Chrome Built-in AI · gemini-nano (stream)',
              text: accumulated,
              canReplaceBody,
            });
          },
        });
        if (!streamRes.outputText) {
          setResult(null);
          setErrorMsg('Chrome Built-in AI không trả về nội dung. Vui lòng thử lại.');
        } else {
          setResult({
            title: label,
            model: `Chrome Built-in AI · ${streamRes.modelUsed}`,
            text: streamRes.outputText,
            canReplaceBody,
          });
        }
        return;
      }

      const res = await executeAiPrompt({
        aiProviders,
        providerId: selectedProviderId || undefined,
        model: selectedModel || undefined,
        prompt,
        text: docPlainText,
        outputFormat: 'text',
        isOnline,
        jobLabel: `Editor AI: ${label}`,
        inputSummary: docTitle || 'Văn bản hành chính',
        onDataChanged,
      });
      if (!res.outputText) {
        setErrorMsg('AI không trả về nội dung. Vui lòng thử lại hoặc đổi mô hình AI.');
      } else {
        setResult({
          title: label,
          model: `${res.providerName} · ${res.modelUsed}`,
          text: res.outputText,
          canReplaceBody,
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Không thể kết nối AI. Kiểm tra mạng hoặc cấu hình mô hình.'
      );
    } finally {
      setBusyLabel(null);
    }
  };

  const handleRunSpellCheck = async () => {
    setPanelMode('spell');
    await runQuickPrompt(
      'Kiểm tra lỗi chính tả & viết hoa',
      'Bạn là chuyên viên văn thư hành chính Việt Nam am hiểu Nghị định 30/2020/NĐ-CP. Hãy rà soát toàn bộ văn bản sau để tìm: (1) lỗi chính tả, dấu thanh tiếng Việt, đánh máy; (2) lỗi viết hoa tên cơ quan, chức danh, điều khoản theo Phụ lục II Nghị định 30/2020; (3) lỗi câu từ lủng củng hoặc dấu câu. Trình bày ngắn gọn theo 2 phần: "Danh sách lỗi phát hiện" và "Bản đề xuất chỉnh sửa".',
      false
    );
  };

  const handleRunStyleAiReview = async () => {
    setPanelMode('style');
    await runQuickPrompt(
      'Gợi ý thể thức văn bản hành chính NĐ 30/2020',
      'Bạn là chuyên gia thể thức văn bản hành chính Việt Nam (Nghị định 30/2020/NĐ-CP). Hãy đánh giá nhanh văn bản sau và đưa ra gợi ý cụ thể về: Quốc hiệu - Tiêu ngữ, Số và ký hiệu, Địa danh - ngày tháng, Tên loại và trích yếu, Kính gửi / Căn cứ, bố cục nội dung, Nơi nhận và Khối ký. Trả lời súc tích theo từng mục gạch đầu dòng.',
      false
    );
  };

  const handleTriggerBuiltInAndOpenTab = async (
    task: EditorBuiltInAiTask,
    label: string
  ) => {
    setBusyLabel(label);
    setErrorMsg(null);
    try {
      onOpenAiTab();
      await onRunBuiltInAiTask(task);
      setOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không chạy được tác vụ AI.');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleCopyResult = async () => {
    if (!result?.text) return;
    try {
      await navigator.clipboard.writeText(result.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setErrorMsg('Không sao chép được vào clipboard.');
    }
  };

  return (
    <div className="fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-40 flex flex-col items-end gap-2.5 pointer-events-none">
      <AnimatePresence>
        {open && (
          <motion.div
            key="editor-floating-ai-panel"
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="pointer-events-auto glass-overlay w-[calc(100vw-2rem)] max-w-sm rounded-lg border border-slate-200/90 dark:border-white/[0.1] shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/[0.08] px-3.5 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-500/12 text-blue-600 dark:text-blue-400">
                  <Sparkles className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    Thanh trợ lý nhanh Editor
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Soạn thảo AI · Chính tả · Thể thức NĐ 30/2020
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Thu gọn thanh nổi AI"
                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Quick Mode Bar */}
            <div className="grid grid-cols-3 gap-1 border-b border-slate-200/70 dark:border-white/[0.06] bg-slate-50/60 dark:bg-slate-950/35 p-1.5">
              <button
                type="button"
                onClick={() => {
                  setPanelMode('draft');
                  setErrorMsg(null);
                }}
                className={`inline-flex h-7 items-center justify-center gap-1 rounded-md px-2 text-[11px] font-normal transition-colors ${
                  panelMode === 'draft'
                    ? 'btn-glass-primary'
                    : 'btn-glass-ghost text-slate-700 dark:text-slate-300'
                }`}
              >
                <PenLine className="h-3 w-3 shrink-0" />
                <span className="truncate">Soạn thảo</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPanelMode('spell');
                  setErrorMsg(null);
                }}
                className={`inline-flex h-7 items-center justify-center gap-1 rounded-md px-2 text-[11px] font-normal transition-colors ${
                  panelMode === 'spell'
                    ? 'btn-glass-primary'
                    : 'btn-glass-ghost text-slate-700 dark:text-slate-300'
                }`}
              >
                <SpellCheck2 className="h-3 w-3 shrink-0" />
                <span className="truncate">Chính tả</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPanelMode('style');
                  setErrorMsg(null);
                }}
                className={`inline-flex h-7 items-center justify-center gap-1 rounded-md px-2 text-[11px] font-normal transition-colors ${
                  panelMode === 'style'
                    ? 'btn-glass-primary'
                    : 'btn-glass-ghost text-slate-700 dark:text-slate-300'
                }`}
              >
                <ShieldCheck className="h-3 w-3 shrink-0" />
                <span className="truncate">Thể thức</span>
              </button>
            </div>

            {/* Body */}
            <div className="max-h-[58dvh] overflow-y-auto p-3.5 space-y-3">
              {/* Overview Menu */}
              {panelMode === 'menu' && (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={busyLabel !== null}
                    onClick={() => setPanelMode('draft')}
                    className="btn-glass w-full h-auto justify-start px-3 py-2 text-left"
                  >
                    <PenLine className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-900 dark:text-slate-100">
                        AI hỗ trợ soạn thảo & viết tiếp
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        Viết tiếp, chuẩn hóa công vụ hoặc tạo trích yếu nhanh
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={busyLabel !== null}
                    onClick={handleRunSpellCheck}
                    className="btn-glass w-full h-auto justify-start px-3 py-2 text-left"
                  >
                    <SpellCheck2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-900 dark:text-slate-100">
                        Kiểm tra lỗi chính tả & viết hoa
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        Soát dấu tiếng Việt, ngữ pháp & quy tắc viết hoa NĐ 30
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={busyLabel !== null}
                    onClick={() => setPanelMode('style')}
                    className="btn-glass w-full h-auto justify-start px-3 py-2 text-left"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs text-slate-900 dark:text-slate-100">
                          Gợi ý thể thức văn bản hành chính
                        </p>
                        <span className="font-mono-tabular text-[10px] text-slate-500 dark:text-slate-400">
                          {totalIssues === 0 ? 'Đạt chuẩn' : `${totalIssues} lưu ý`}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        Đối chiếu NĐ 30/2020, bóc tách tiêu ngữ & tự sửa lề/font
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onOpenJsonTemplates();
                    }}
                    className="btn-glass w-full h-auto justify-start px-3 py-2 text-left"
                  >
                    <FileJson className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-900 dark:text-slate-100">
                        Kho mẫu JSON Nghị định 30/2020
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        Lưu cấu trúc văn bản vào IndexedDB & áp dụng tức thì
                      </p>
                    </div>
                  </button>
                </div>
              )}

              {/* Mode 1: AI Drafting */}
              {panelMode === 'draft' && (
                <div className="space-y-2.5">
                  <div className="space-y-1.5">
                    {DRAFT_QUICK_PROMPTS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled={busyLabel !== null}
                        onClick={() =>
                          runQuickPrompt(item.label, item.prompt, item.id === 'formalize')
                        }
                        className="btn-glass w-full h-8 justify-between px-2.5 text-left"
                      >
                        <span className="truncate">{item.label}</span>
                        <Sparkles className="h-3 w-3 text-blue-600 dark:text-blue-400 shrink-0" />
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={busyLabel !== null}
                      onClick={() =>
                        handleTriggerBuiltInAndOpenTab(
                          'summarize-trich-yeu',
                          'Tóm tắt trích yếu văn bản'
                        )
                      }
                      className="btn-glass w-full h-8 justify-between px-2.5 text-left"
                    >
                      <span className="truncate">Tự động tạo Trích yếu (áp dụng vào Tiêu ngữ)</span>
                      <FileText className="h-3 w-3 text-slate-500 shrink-0" />
                    </button>
                  </div>

                  <div className="space-y-2 border-t border-slate-200/70 dark:border-white/[0.06] pt-2.5">
                    <TextArea
                      label="Hoặc nhập yêu cầu soạn thảo riêng"
                      value={draftPrompt}
                      onChange={(e) => setDraftPrompt(e.target.value)}
                      placeholder="VD: Viết thêm điều khoản về trách nhiệm phối hợp của phòng Tài chính..."
                      rows={3}
                      maxLength={1500}
                    />
                    <div className="flex justify-end">
                      <CompactButton
                        variant="primary"
                        size="xs"
                        disabled={busyLabel !== null || !draftPrompt.trim()}
                        onClick={() =>
                          runQuickPrompt(
                            'Soạn thảo theo yêu cầu',
                            `Bạn là chuyên viên soạn thảo văn bản hành chính Việt Nam theo Nghị định 30/2020/NĐ-CP. Thực hiện yêu cầu sau dựa trên văn bản đang soạn:\n${draftPrompt.trim()}\nChỉ trả về nội dung văn bản kết quả bằng tiếng Việt chuẩn mực.`,
                            false
                          )
                        }
                      >
                        <Send className="h-3 w-3" />
                        <span>Gửi AI soạn thảo</span>
                      </CompactButton>
                    </div>
                  </div>
                </div>
              )}

              {/* Mode 2: Spell & Grammar Check */}
              {panelMode === 'spell' && (
                <div className="space-y-2.5">
                  <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                    AI rà soát lỗi chính tả, dấu thanh tiếng Việt, lặp từ và quy tắc viết hoa tên cơ quan, chức danh theo Phụ lục II NĐ 30/2020.
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <CompactButton
                      variant="primary"
                      size="xs"
                      disabled={busyLabel !== null}
                      onClick={handleRunSpellCheck}
                    >
                      <SpellCheck2 className="h-3 w-3" />
                      <span>Soát lỗi toàn văn bản</span>
                    </CompactButton>
                    <CompactButton
                      variant="secondary"
                      size="xs"
                      disabled={busyLabel !== null}
                      onClick={() =>
                        handleTriggerBuiltInAndOpenTab(
                          'fix-capitalization',
                          'Chuẩn hóa viết hoa NĐ 30'
                        )
                      }
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>Chuẩn hóa viết hoa</span>
                    </CompactButton>
                  </div>
                </div>
              )}

              {/* Mode 3: Decree 30/2020 Style Suggestions */}
              {panelMode === 'style' && (
                <div className="space-y-2.5">
                  <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-white/70 dark:bg-slate-950/50 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
                        {totalIssues === 0 ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                        )}
                        <span>Kiểm tra thể thức ngoại tuyến</span>
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                        {errorCount} lỗi · {warnCount} cảnh báo
                      </span>
                    </div>
                    {hasAutoFixable && (
                      <CompactButton
                        variant="primary"
                        size="xs"
                        onClick={() => {
                          onAutoFixStyle();
                          setOpen(false);
                        }}
                      >
                        <Wand2 className="h-3 w-3" />
                        <span>Tự sửa lề, phông chữ & thể thức ngay</span>
                      </CompactButton>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-1.5">
                    <CompactButton
                      variant="secondary"
                      size="xs"
                      disabled={busyLabel !== null}
                      onClick={handleRunStyleAiReview}
                      className="w-full justify-start"
                    >
                      <ShieldCheck className="h-3 w-3" />
                      <span>AI nhận xét & gợi ý hoàn thiện thể thức NĐ 30</span>
                    </CompactButton>
                    <CompactButton
                      variant="secondary"
                      size="xs"
                      disabled={busyLabel !== null}
                      onClick={() =>
                        handleTriggerBuiltInAndOpenTab(
                          'extract-vn-fields',
                          'Bóc tách tiêu ngữ & số ký hiệu'
                        )
                      }
                      className="w-full justify-start"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>AI bóc tách tự động tiêu ngữ, số ký hiệu, nơi nhận</span>
                    </CompactButton>
                  </div>
                </div>
              )}

              {/* Loading indicator */}
              {busyLabel && (
                <div className="flex items-center gap-2 rounded-md border border-blue-200/80 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/35 px-3 py-2 text-xs text-blue-700 dark:text-blue-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                  <span className="truncate">Đang chạy: {busyLabel}...</span>
                </div>
              )}

              {/* Error banner */}
              {errorMsg && (
                <div className="rounded-md border border-red-200/80 dark:border-red-800/60 bg-red-50/75 dark:bg-red-950/35 px-3 py-2 text-[11px] leading-relaxed text-red-700 dark:text-red-300">
                  {errorMsg}
                </div>
              )}

              {/* Inline AI Result */}
              {result && (
                <div className="rounded-md border border-slate-200/85 dark:border-white/[0.1] bg-white/80 dark:bg-slate-950/65 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-slate-900 dark:text-slate-100 truncate">
                        {result.title}
                      </p>
                      <p className="text-[10px] font-mono-tabular text-slate-500 dark:text-slate-400 truncate">
                        {result.model}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setResult(null)}
                      aria-label="Xóa kết quả"
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="max-h-44 overflow-y-auto whitespace-pre-wrap text-[11px] leading-relaxed text-slate-700 dark:text-slate-200 border-t border-slate-200/70 dark:border-white/[0.06] pt-2">
                    {result.text}
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                    <CompactButton
                      variant="ghost"
                      size="xs"
                      onClick={handleCopyResult}
                    >
                      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>{copied ? 'Đã chép' : 'Sao chép'}</span>
                    </CompactButton>
                    <CompactButton
                      variant="primary"
                      size="xs"
                      onClick={() => {
                        onInsertTextToBody(result.text, 'append');
                        setResult(null);
                      }}
                    >
                      Chèn vào cuối văn bản
                    </CompactButton>
                    {result.canReplaceBody && (
                      <CompactButton
                        variant="secondary"
                        size="xs"
                        onClick={() => {
                          onInsertTextToBody(result.text, 'replace');
                          setResult(null);
                        }}
                      >
                        Thay nội dung
                      </CompactButton>
                    )}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact Floating Action Trigger Bar */}
      <div className="pointer-events-auto glass-overlay flex items-center gap-1 rounded-lg border border-slate-200/90 dark:border-white/[0.12] p-1 shadow-lg">
        <button
          type="button"
          onClick={() => {
            setOpen((prev) => {
              const next = !prev;
              if (next) setPanelMode('menu');
              return next;
            });
          }}
          className="btn-glass-primary h-8 px-3"
          aria-expanded={open}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Trợ lý AI</span>
        </button>

        {/* Mobile (<sm): Collapse secondary quick triggers into Radix DropdownActions */}
        <div className="sm:hidden">
          <DropdownActions
            label="Lối tắt AI & Mẫu JSON"
            items={[
              {
                id: 'quick-draft',
                label: 'Hỗ trợ soạn thảo AI',
                icon: PenLine,
                onClick: () => {
                  setOpen(true);
                  setPanelMode('draft');
                },
              },
              {
                id: 'quick-spell',
                label: 'Kiểm tra lỗi chính tả',
                icon: SpellCheck2,
                onClick: () => {
                  setOpen(true);
                  handleRunSpellCheck();
                },
              },
              {
                id: 'quick-style',
                label:
                  totalIssues > 0
                    ? `Gợi ý thể thức NĐ 30 (${totalIssues})`
                    : 'Gợi ý thể thức NĐ 30',
                icon: ShieldCheck,
                onClick: () => {
                  setOpen(true);
                  setPanelMode('style');
                },
              },
              {
                id: 'quick-json-templates',
                label: 'Kho mẫu JSON NĐ 30/2020',
                icon: FileJson,
                onClick: onOpenJsonTemplates,
              },
            ]}
          />
        </div>

        {/* Tablet & Desktop (sm+): Inline quick triggers */}
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            handleRunSpellCheck();
          }}
          title="Kiểm tra lỗi chính tả nhanh"
          className="hidden sm:inline-flex btn-glass-ghost h-8 px-2.5 text-slate-700 dark:text-slate-200"
        >
          <SpellCheck2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Chính tả</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setPanelMode('style');
          }}
          title="Gợi ý thể thức văn bản hành chính NĐ 30/2020"
          className="hidden sm:inline-flex btn-glass-ghost h-8 px-2.5 text-slate-700 dark:text-slate-200"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
          <span>Thể thức</span>
          {totalIssues > 0 && (
            <span className="font-mono-tabular text-[10px] text-amber-700 dark:text-amber-300">
              ({totalIssues})
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenJsonTemplates}
          title="Kho mẫu JSON Nghị định 30/2020"
          className="hidden md:inline-flex btn-glass-ghost h-8 px-2.5 text-slate-700 dark:text-slate-200"
        >
          <FileJson className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
          <span>Mẫu JSON</span>
        </button>
      </div>
    </div>
  );
}
