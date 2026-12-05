'use client';

import React, { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Loader2,
  Plus,
  RefreshCw,
  Scale,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { executeAiPrompt, resolveActiveAiProvider } from '@/lib/ai/execute-ai-prompt';
import { chromeTranslateText } from '@/lib/ai/chrome-ai-service';
import type { UserAiProvider } from '@/shared/providers/catalog';
import {
  computeContractTotals,
  splitIsoDate,
  type ClauseBlock,
  type ContractCase,
  type ContractPack,
} from '@/shared/contracts/schema';
import { CONTRACT_INDUSTRY_META } from '@/shared/contracts/presets';
import { Modal } from '@/components/ui/Overlays';
import { CompactButton } from '@/components/ui/BasePage';
import { TextArea, TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';

type AiLegalTaskMode = 'review' | 'draft' | 'polish' | 'industry' | 'translate';

interface ContractAiClauseModalProps {
  open: boolean;
  onClose: () => void;
  activePack: ContractPack;
  activeCase: ContractCase;
  aiProviders: UserAiProvider[];
  selectedProviderId?: string;
  selectedModel?: string;
  isOnline: boolean;
  onAddClause: (clause: ClauseBlock) => void;
  onReplaceClause: (clauseId: string, title: string, bodyHtml: string) => void;
  onOpenAiSettings?: () => void;
}

function plainTextToSafeParagraphHtml(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/<p[\s>]|<ul[\s>]|<ol[\s>]|<strong[\s>]/i.test(trimmed)) {
    return DOMPurify.sanitize(trimmed);
  }
  const paragraphs = trimmed
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const escaped = block
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br/>');
      return `<p>${escaped}</p>`;
    });
  return DOMPurify.sanitize(paragraphs.join(''));
}

export function ContractAiClauseModal({
  open,
  onClose,
  activePack,
  activeCase,
  aiProviders,
  selectedProviderId,
  selectedModel,
  isOnline,
  onAddClause,
  onReplaceClause,
  onOpenAiSettings,
}: ContractAiClauseModalProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [mode, setMode] = useState<AiLegalTaskMode>('review');
  const [targetClauseId, setTargetClauseId] = useState<string>(
    () => activeCase.customClauses[0]?.id || ''
  );
  const [instruction, setInstruction] = useState('');
  const [translateDir, setTranslateDir] = useState<'vi-en' | 'en-vi'>('vi-en');
  const [draftTitle, setDraftTitle] = useState('');
  const [running, setRunning] = useState(false);
  const [resultText, setResultText] = useState('');
  const [metaInfo, setMetaInfo] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const resolvedProvider = useMemo(
    () => resolveActiveAiProvider(aiProviders, selectedProviderId),
    [aiProviders, selectedProviderId]
  );

  const selectedClause = useMemo(
    () =>
      activeCase.customClauses.find((c) => c.id === targetClauseId) ||
      activeCase.customClauses[0] ||
      null,
    [activeCase.customClauses, targetClauseId]
  );

  const buildContractSummary = () => {
    const totals = computeContractTotals(activeCase);
    const industryLabel = CONTRACT_INDUSTRY_META[activePack.industry]?.labelVi || activePack.industry;
    const clausesSummary = activeCase.customClauses
      .filter((c) => c.enabled)
      .map((c) => `- ${c.title}: ${c.bodyHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}`)
      .join('\n');

    return [
      `Bộ hợp đồng: ${activePack.name} (Ngành: ${industryLabel})`,
      `Số HĐ: ${activeCase.meta.contractNumber} | Tên gói: ${activeCase.meta.packageName}`,
      `Bên A: ${activeCase.partyA.name} (MST: ${activeCase.partyA.taxCode || 'chưa có'})`,
      `Bên B: ${activeCase.partyB.name} (MST: ${activeCase.partyB.taxCode || 'chưa có'})`,
      `Tổng giá trị: ${totals.totalValueFormatted} ${totals.currencyUnitLabel} (${totals.totalValueWords})`,
      `Thời gian thực hiện: ${activeCase.dates.durationDays} ngày (từ ${splitIsoDate(activeCase.dates.startDate, activeCase.meta.dateFormat).full} đến ${splitIsoDate(activeCase.dates.endDate, activeCase.meta.dateFormat).full})`,
      `Thanh toán: ${activeCase.meta.paymentMethod}, trong vòng ${activeCase.meta.paymentTermDays} ngày. Tạm ứng: ${activeCase.meta.advanceNote}`,
      `Số hạng mục hàng hóa/dịch vụ: ${activeCase.items.length}`,
      `Các điều khoản hiện có:\n${clausesSummary || '(Chưa có điều khoản)'}`,
    ].join('\n');
  };

  const handleRunAi = async () => {
    setErrorMsg('');
    setRunning(true);
    try {
      const contextText = buildContractSummary();
      let prompt = '';

      if (mode === 'translate') {
        const plainClause = selectedClause
          ? `${selectedClause.title}\n\n${selectedClause.bodyHtml
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()}`
          : instruction.trim();
        if (!plainClause) {
          throw new Error(
            isEn
              ? 'Select a clause or enter text to translate.'
              : 'Vui lòng chọn điều khoản hoặc nhập đoạn văn cần dịch.'
          );
        }
        const [src, dst]: ['vi' | 'en', 'vi' | 'en'] =
          translateDir === 'vi-en' ? ['vi', 'en'] : ['en', 'vi'];

        // Try native Chrome Built-in AI Translator API first (100% offline, preserves {{placeholders}})
        try {
          const translated = await chromeTranslateText(plainClause, src, dst);
          setResultText(translated.trim());
          setMetaInfo('Chrome Built-in AI · Translator API (Offline)');
          const nextOrder = activeCase.customClauses.length + 1;
          setDraftTitle(
            selectedClause
              ? `${selectedClause.title} (${dst.toUpperCase()})`
              : `Điều ${nextOrder}. Bản dịch song ngữ (${dst.toUpperCase()})`
          );
          return;
        } catch {
          // Graceful fallback to configured AI provider
          prompt =
            src === 'vi'
              ? 'Dịch điều khoản hợp đồng sau từ tiếng Việt sang tiếng Anh pháp lý chuẩn xác. Giữ nguyên tuyệt đối mọi biến dạng {{...}} và số liệu. Chỉ trả về bản dịch hoàn chỉnh.'
              : 'Dịch điều khoản hợp đồng sau từ tiếng Anh sang tiếng Việt pháp lý chuẩn xác. Giữ nguyên tuyệt đối mọi biến dạng {{...}} và số liệu. Chỉ trả về bản dịch hoàn chỉnh.';
          const res = await executeAiPrompt({
            aiProviders,
            providerId: selectedProviderId,
            model: selectedModel,
            prompt,
            text: plainClause,
            outputFormat: 'text',
            isOnline,
            jobLabel: `Dịch điều khoản hợp đồng (${translateDir})`,
            inputSummary: `${activeCase.meta.contractNumber} — ${activePack.name}`,
          });
          setResultText(res.outputText.trim());
          setMetaInfo(`${res.providerName} · ${res.modelUsed}`);
          const nextOrder = activeCase.customClauses.length + 1;
          setDraftTitle(
            selectedClause
              ? `${selectedClause.title} (${dst.toUpperCase()})`
              : `Điều ${nextOrder}. Bản dịch song ngữ (${dst.toUpperCase()})`
          );
          return;
        }
      }

      if (mode === 'review') {
        prompt = [
          'Bạn là chuyên gia pháp chế hợp đồng Việt Nam (Bộ luật Dân sự 2015, Luật Thương mại 2005, Luật Đấu thầu 2023).',
          'Hãy rà soát hồ sơ hợp đồng dưới đây và chỉ ra ngắn gọn, rõ ràng theo 3 mục:',
          '1. Điểm rủi ro hoặc điều khoản còn lỏng lẻo cần bổ sung.',
          '2. Kiểm tra tính nhất quán giữa giá trị, tiến độ, thanh toán và nghĩa vụ các bên.',
          '3. Gợi ý cụ thể 2-3 câu chữ nên thêm vào hợp đồng để bảo vệ quyền lợi hai bên.',
          instruction.trim() ? `Yêu cầu bổ sung của người dùng: ${instruction.trim()}` : '',
        ]
          .filter(Boolean)
          .join('\n');
      } else if (mode === 'draft') {
        prompt = [
          'Bạn là chuyên gia soạn thảo hợp đồng kinh tế tại Việt Nam.',
          'Hãy soạn 01 điều khoản hợp đồng hoàn chỉnh, chặt chẽ, đúng văn phong pháp lý Việt Nam (trình bày dạng đoạn văn rõ ràng, không dùng markdown ```).',
          'Có thể giữ lại các biến như {{tong_gia_tri}}, {{thoi_han_thanh_toan_ngay}}, {{dia_diem_thuc_hien}} nếu phù hợp.',
          `Nội dung cần soạn: ${
            instruction.trim() ||
            'Điều khoản phạt vi phạm tiến độ 0,1%/ngày (tối đa 8% giá trị phần nghĩa vụ vi phạm), bảo hành và xử lý sự cố.'
          }`,
        ].join('\n');
      } else if (mode === 'polish' && selectedClause) {
        const plainClause = selectedClause.bodyHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        prompt = [
          'Bạn là chuyên gia pháp chế hợp đồng Việt Nam.',
          'Hãy biên tập và chuẩn hóa văn phong pháp lý cho điều khoản dưới đây sao cho chặt chẽ, rõ ràng, không tối nghĩa, giữ nguyên các biến {{...}} đang có (nếu có). Chỉ trả về nội dung điều khoản đã chuẩn hóa (không thêm lời bình luận thừa).',
          `Tiêu đề: ${selectedClause.title}`,
          `Nội dung hiện tại: ${plainClause}`,
          instruction.trim() ? `Yêu cầu chỉnh sửa thêm: ${instruction.trim()}` : '',
        ]
          .filter(Boolean)
          .join('\n');
      } else {
        const industryLabel = CONTRACT_INDUSTRY_META[activePack.industry]?.labelVi || activePack.industry;
        prompt = [
          `Bạn là chuyên gia pháp chế chuyên ngành "${industryLabel}" tại Việt Nam.`,
          'Hãy đề xuất 01 điều khoản đặc thù quan trọng nhất mà bộ hợp đồng này nên bổ sung (ví dụ: cam kết SLA, quyền sở hữu trí tuệ, bảo hành công trình, bảo mật NDA hoặc hoàn trả tiền đặt cọc tùy ngành).',
          'Trình bày trực tiếp nội dung điều khoản theo văn phong pháp lý chuẩn Việt Nam để có thể chèn ngay vào hợp đồng.',
          instruction.trim() ? `Trọng tâm mong muốn: ${instruction.trim()}` : '',
        ]
          .filter(Boolean)
          .join('\n');
      }

      const res = await executeAiPrompt({
        aiProviders,
        providerId: selectedProviderId,
        model: selectedModel,
        prompt,
        text: contextText,
        outputFormat: 'text',
        isOnline,
        jobLabel: `AI Pháp lý Hợp đồng (${mode})`,
        inputSummary: `${activeCase.meta.contractNumber} — ${activePack.name}`,
      });

      setResultText(res.outputText.trim());
      setMetaInfo(`${res.providerName} · ${res.modelUsed}`);
      if (mode === 'draft' || mode === 'industry') {
        const nextOrder = activeCase.customClauses.length + 1;
        setDraftTitle(
          draftTitle.trim() ||
            (mode === 'industry'
              ? `Điều ${nextOrder}. Quy định đặc thù ngành & cam kết bổ sung`
              : `Điều ${nextOrder}. Điều khoản bổ sung (AI soạn thảo)`)
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Could not run AI legal assistant. Please check your AI provider settings.'
          : 'Không gọi được AI. Vui lòng kiểm tra cấu hình AI Provider trong Cài đặt.'
      );
    } finally {
      setRunning(false);
    }
  };

  const handleApplyAsNewClause = () => {
    if (!resultText.trim()) return;
    const nextOrder = activeCase.customClauses.length + 1;
    const title = draftTitle.trim() || `Điều ${nextOrder}. Điều khoản bổ sung`;
    const bodyHtml = plainTextToSafeParagraphHtml(resultText);
    onAddClause({
      id: `cl-ai-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      industry: activePack.industry,
      variantGroup: activeCase.selectedClausePresetId || 'custom',
      order: nextOrder,
      title,
      bodyHtml,
      enabled: true,
    });
    toast.success(
      isEn ? 'Added AI-drafted clause to contract' : 'Đã thêm điều khoản mới vào bộ hợp đồng'
    );
    onClose();
  };

  const handleApplyReplaceClause = () => {
    if (!selectedClause || !resultText.trim()) return;
    const bodyHtml = plainTextToSafeParagraphHtml(resultText);
    onReplaceClause(selectedClause.id, selectedClause.title, bodyHtml);
    toast.success(
      isEn ? 'Updated selected clause with AI version' : 'Đã cập nhật điều khoản bằng bản chuẩn hóa AI'
    );
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEn ? 'AI Legal Clause Assistant' : 'Trợ lý AI Soạn & Rà soát Điều khoản Pháp lý'}
      subtitle={
        resolvedProvider
          ? `${resolvedProvider.name} · ${selectedModel || resolvedProvider.selectedModel || resolvedProvider.models[0] || 'auto'}`
          : isEn
          ? 'Configure an AI provider in Settings to enable legal drafting'
          : 'Dùng AI Provider bạn đã cấu hình để rà soát rủi ro & soạn điều khoản chuẩn pháp lý VN'
      }
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-3.5">
        {/* Mode selector row */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
          {(
            [
              { id: 'review', label: isEn ? 'Risk Review' : 'Rà soát rủi ro' },
              { id: 'draft', label: isEn ? 'Draft Clause' : 'Soạn điều mới' },
              { id: 'polish', label: isEn ? 'Polish Clause' : 'Chuẩn hóa điều' },
              { id: 'industry', label: isEn ? 'Industry Clause' : 'Gợi ý ngành' },
              { id: 'translate', label: isEn ? 'Bilingual VI↔EN' : 'Dịch VI ↔ EN' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                setErrorMsg('');
              }}
              className={`h-8 rounded-md border px-2 text-xs font-normal transition-colors ${
                mode === tab.id
                  ? 'border-blue-500/40 bg-blue-600/12 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {(mode === 'polish' || mode === 'translate') && activeCase.customClauses.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                {mode === 'translate'
                  ? isEn
                    ? 'Select clause to translate'
                    : 'Chọn điều khoản cần dịch (giữ nguyên {{biến}})'
                  : isEn
                  ? 'Select clause to polish'
                  : 'Chọn điều khoản cần chuẩn hóa văn phong'}
              </label>
              <AppSelect value={selectedClause?.id || ''} onValueChange={setTargetClauseId}>
                {activeCase.customClauses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </AppSelect>
            </div>
            {mode === 'translate' && (
              <div className="space-y-1">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn ? 'Translation direction' : 'Chiều dịch (ưu tiên Chrome Translator Offline)'}
                </label>
                <AppSelect
                  value={translateDir}
                  onValueChange={(v) => setTranslateDir(v as 'vi-en' | 'en-vi')}
                >
                  <option value="vi-en">Tiếng Việt → Tiếng Anh (VI → EN)</option>
                  <option value="en-vi">Tiếng Anh → Tiếng Việt (EN → VI)</option>
                </AppSelect>
              </div>
            )}
          </div>
        )}

        <div className="space-y-1">
          <label className="block text-[11px] text-slate-500 dark:text-slate-400">
            {mode === 'review'
              ? isEn
                ? 'Focus area (optional)'
                : 'Điểm muốn AI tập trung rà soát (tùy chọn)'
              : mode === 'draft'
              ? isEn
                ? 'Describe the clause you want to draft'
                : 'Mô tả nội dung điều khoản muốn soạn'
              : mode === 'polish'
              ? isEn
                ? 'Editing direction (optional)'
                : 'Ghi chú hướng biên tập (tùy chọn)'
              : isEn
              ? 'Specific industry requirement (optional)'
              : 'Yêu cầu đặc thù ngành bổ sung (tùy chọn)'}
          </label>
          <TextArea
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            maxLength={600}
            rows={3}
            placeholder={
              mode === 'draft'
                ? 'VD: Thêm điều khoản phạt chậm bàn giao 0,1%/ngày (tối đa 8%), bảo hành thiết bị 24 tháng và đổi mới trong 30 ngày nếu lỗi nhà sản xuất...'
                : 'VD: Ưu tiên bảo vệ quyền lợi Bên B về thời hạn thanh toán và giới hạn trách nhiệm bồi thường...'
            }
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <Scale className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>
              {isEn
                ? 'Context auto-loaded from active contract'
                : 'Tự động nạp ngữ cảnh số HĐ, giá trị, tiến độ & điều khoản hiện tại'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {onOpenAiSettings && !resolvedProvider && (
              <CompactButton type="button" variant="secondary" onClick={onOpenAiSettings}>
                <span>{isEn ? 'AI Settings' : 'Cấu hình AI'}</span>
              </CompactButton>
            )}
            <CompactButton
              type="button"
              variant="primary"
              disabled={running}
              onClick={handleRunAi}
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
                    : 'AI đang xử lý...'
                  : isEn
                  ? 'Run AI Assistant'
                  : 'Chạy Trợ lý AI'}
              </span>
            </CompactButton>
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/8 p-2.5 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {resultText && (
          <div className="space-y-2.5 rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-900/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{isEn ? 'AI Suggestion' : 'Kết quả từ Trợ lý AI'}</span>
                {metaInfo && (
                  <span className="font-mono-tabular text-[10px] text-slate-400">({metaInfo})</span>
                )}
              </span>
              <CompactButton
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  navigator.clipboard.writeText(resultText).catch(() => undefined);
                  toast.success(isEn ? 'Copied to clipboard' : 'Đã sao chép kết quả AI');
                }}
              >
                <Copy className="h-3 w-3" />
                <span>{isEn ? 'Copy' : 'Sao chép'}</span>
              </CompactButton>
            </div>

            {(mode === 'draft' || mode === 'industry') && (
              <div className="space-y-1">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn ? 'Clause title' : 'Tiêu đề điều khoản khi thêm vào hợp đồng'}
                </label>
                <TextInput
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  maxLength={180}
                  placeholder="Điều 8. Bảo hành & Phạt vi phạm"
                />
              </div>
            )}

            <TextArea
              value={resultText}
              onChange={(e) => setResultText(e.target.value)}
              maxLength={10000}
              rows={8}
            />

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <CompactButton type="button" variant="secondary" onClick={handleRunAi} disabled={running}>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{isEn ? 'Regenerate' : 'Tạo lại'}</span>
              </CompactButton>
              {mode === 'polish' && selectedClause ? (
                <CompactButton type="button" variant="primary" onClick={handleApplyReplaceClause}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Replace Selected Clause' : 'Áp dụng thay thế điều khoản này'}</span>
                </CompactButton>
              ) : (
                <CompactButton type="button" variant="primary" onClick={handleApplyAsNewClause}>
                  <Plus className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Add to Contract Clauses' : 'Thêm thành điều khoản mới'}</span>
                </CompactButton>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
