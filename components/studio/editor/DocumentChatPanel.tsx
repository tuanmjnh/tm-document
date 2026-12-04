'use client';

import { Fragment, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FilePlus2,
  Loader2,
  MessageSquareText,
  RotateCcw,
  Send,
  ShieldAlert,
  Square,
} from 'lucide-react';
import { executeAiPrompt, resolveActiveAiProvider } from '@/lib/ai/execute-ai-prompt';
import { streamChromeLocalChat } from '@/lib/ai/chrome-ai-service';
import { isChromeLocalProvider, type UserAiProvider } from '@/shared/providers/catalog';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { TextInput } from '@/components/ui/FormControls';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
}

interface DocumentChatPanelProps {
  docTitle: string;
  getDocText: () => string;
  aiProviders: UserAiProvider[];
  selectedProviderId: string;
  selectedModel: string;
  isOnline: boolean;
  onAppendText: (text: string) => void;
  onDataChanged: () => Promise<void>;
}

const MAX_CONTEXT_CHARS = 18_000;

function renderInlineFormatted(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-medium text-slate-900 dark:text-slate-50">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-200/70 dark:bg-slate-800 px-1 py-0.5 font-mono-tabular text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function renderFormattedReply(content: string) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  return (
    <div className="space-y-1 break-words">
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
        if (headingMatch) {
          return (
            <p key={idx} className="font-medium text-slate-900 dark:text-slate-50 pt-0.5">
              {renderInlineFormatted(headingMatch[1])}
            </p>
          );
        }
        const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span className="text-slate-400 select-none">•</span>
              <span className="min-w-0 flex-1">{renderInlineFormatted(bulletMatch[1])}</span>
            </div>
          );
        }
        const orderedMatch = trimmed.match(/^(\d+[.)])\s+(.+)$/);
        if (orderedMatch) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0 select-none">
                {orderedMatch[1]}
              </span>
              <span className="min-w-0 flex-1">{renderInlineFormatted(orderedMatch[2])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineFormatted(trimmed)}</p>;
      })}
    </div>
  );
}

export function DocumentChatPanel({
  docTitle,
  getDocText,
  aiProviders,
  selectedProviderId,
  selectedModel,
  isOnline,
  onAppendText,
  onDataChanged,
}: DocumentChatPanelProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [insertedId, setInsertedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const turnSeqRef = useRef(0);

  const quickQuestions = isEn
    ? [
        {
          label: '3-Point Summary',
          prompt:
            'Summarize this document into 3 concise bullet points covering main purpose, key details, and required actions.',
        },
        {
          label: 'Risk & Gap Review',
          prompt:
            'Review this document for missing clauses, ambiguous wording, dates, or legal/administrative risks. List concrete suggestions.',
        },
        {
          label: 'Action Checklist',
          prompt:
            'Extract all action items, responsibilities, and deadlines from this document into a clear checklist.',
        },
        {
          label: 'Draft Reply',
          prompt:
            'Draft a concise, formal reply letter/memo responding to the main points of this document.',
        },
      ]
    : [
        {
          label: 'Tóm tắt 3 ý chính',
          prompt:
            'Tóm tắt văn bản này thành 3 gạch đầu dòng ngắn gọn gồm: mục đích chính, nội dung trọng tâm và yêu cầu thực hiện.',
        },
        {
          label: 'Rà soát rủi ro & thiếu sót',
          prompt:
            'Rà soát văn bản này xem có điểm nào thiếu chặt chẽ, mơ hồ, thiếu căn cứ hoặc tiềm ẩn rủi ro pháp lý/hành chính không và đề xuất cách sửa cụ thể.',
        },
        {
          label: 'Lập bảng việc cần làm',
          prompt:
            'Trích xuất toàn bộ đầu việc cần triển khai, bộ phận phụ trách và mốc thời gian từ văn bản thành danh sách rõ ràng.',
        },
        {
          label: 'Soạn văn bản phản hồi',
          prompt:
            'Soạn thảo nội dung công văn phản hồi trang trọng, ngắn gọn, đi thẳng vào các nội dung chính của văn bản này.',
        },
      ];

  const handleSend = async (overridePrompt?: string) => {
    const q = (overridePrompt ?? question).trim();
    if (!q || loading) return;

    const docText = getDocText().trim();
    if (!docText) {
      setError(
        isEn
          ? 'The current document is empty. Add some content before asking AI.'
          : 'Văn bản hiện tại đang trống. Vui lòng nhập nội dung trước khi hỏi AI.'
      );
      return;
    }

    turnSeqRef.current += 1;
    const userTurn: ChatTurn = {
      id: `u-${turnSeqRef.current}`,
      role: 'user',
      content: q,
    };
    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);
    if (!overridePrompt) setQuestion('');
    setError(null);
    setLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    window.setTimeout(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    }, 30);

    try {
      const priorTranscript = nextHistory
        .slice(-7, -1)
        .map((m) => `${m.role === 'user' ? 'Người dùng' : 'Trợ lý'}: ${m.content}`)
        .join('\n\n');

      const composedPrompt = [
        isEn
          ? 'You are a precise Vietnamese & English document analyst inside TM Document. Answer strictly grounded in the provided document below. Be concise, well-structured, and actionable.'
          : 'Bạn là trợ lý phân tích tài liệu chính xác trong TM Document. Hãy trả lời bám sát nội dung văn bản được cung cấp bên dưới, trình bày ngắn gọn, rõ ràng bằng tiếng Việt.',
        priorTranscript
          ? (isEn ? 'Recent conversation context:\n' : 'Ngữ cảnh hội thoại gần nhất:\n') +
            priorTranscript
          : null,
        (isEn ? 'User question: ' : 'Câu hỏi của người dùng: ') + q,
      ]
        .filter(Boolean)
        .join('\n\n');

      const activeProvider = resolveActiveAiProvider(aiProviders, selectedProviderId);

      if (activeProvider && isChromeLocalProvider(activeProvider)) {
        turnSeqRef.current += 1;
        const streamTurnId = `a-${turnSeqRef.current}`;
        setMessages((prev) => [
          ...prev,
          {
            id: streamTurnId,
            role: 'assistant',
            content: '',
            model: 'Chrome AI · gemini-nano (stream)',
          },
        ]);

        const streamRes = await streamChromeLocalChat({
          systemPrompt: composedPrompt,
          userPrompt: `Tài liệu tham chiếu (${docTitle || 'Văn bản'}):\n\n${docText.slice(0, 12_000)}`,
          outputLanguage: isEn ? 'en' : 'vi',
          signal: controller.signal,
          onChunk: (_delta, accumulated) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === streamTurnId ? { ...m, content: accumulated } : m))
            );
            if (scrollRef.current) {
              scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
            }
          },
        });

        setMessages((prev) =>
          prev.map((m) =>
            m.id === streamTurnId
              ? {
                  ...m,
                  content: streamRes.outputText || m.content,
                  model: streamRes.modelUsed,
                }
              : m
          )
        );
      } else {
        const res = await executeAiPrompt({
          aiProviders,
          providerId: selectedProviderId,
          model: selectedModel,
          task: 'custom-prompt',
          prompt: composedPrompt,
          text: docText.slice(0, MAX_CONTEXT_CHARS),
          outputFormat: 'markdown',
          isOnline,
          jobLabel: isEn ? 'Chat with Document' : 'Hỏi đáp trên tài liệu',
          inputSummary: docTitle || 'Document',
          signal: controller.signal,
          onDataChanged,
        });

        turnSeqRef.current += 1;
        const assistantTurn: ChatTurn = {
          id: `a-${turnSeqRef.current}`,
          role: 'assistant',
          content: res.outputText.trim(),
          model: res.modelUsed,
        };
        setMessages((prev) => [...prev, assistantTurn]);
      }

      window.setTimeout(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      }, 40);
    } catch (err) {
      if (controller.signal.aborted) {
        setError(isEn ? 'Generation stopped.' : 'Đã dừng tạo phản hồi.');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : isEn
            ? 'Unable to reach the selected AI model.'
            : 'Không thể kết nối mô hình AI đã chọn.'
        );
      }
    } finally {
      abortRef.current = null;
      setLoading(false);
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleCopy = async (turn: ChatTurn) => {
    try {
      await navigator.clipboard.writeText(turn.content);
      setCopiedId(turn.id);
      window.setTimeout(() => setCopiedId((curr) => (curr === turn.id ? null : curr)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleInsert = (turn: ChatTurn) => {
    onAppendText(turn.content);
    setInsertedId(turn.id);
    window.setTimeout(() => setInsertedId((curr) => (curr === turn.id ? null : curr)), 1800);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <MessageSquareText className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
            {isEn ? 'Chat with Current Document' : 'Hỏi đáp trực tiếp trên tài liệu'}
          </p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setMessages([]);
              setError(null);
            }}
            className="btn-glass-ghost h-7 px-2 text-[11px] shrink-0"
            title={isEn ? 'Clear chat' : 'Xóa hội thoại'}
          >
            <RotateCcw className="h-3 w-3" />
            <span>{isEn ? 'Reset' : 'Làm mới'}</span>
          </button>
        )}
      </div>

      {/* Quick Starter Prompts */}
      <div className="flex flex-wrap gap-1.5">
        {quickQuestions.map((item) => (
          <button
            key={item.label}
            type="button"
            disabled={loading}
            onClick={() => handleSend(item.prompt)}
            className="btn-glass h-7 px-2 text-[11px] disabled:opacity-45"
          >
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      <div
        ref={scrollRef}
        className="max-h-72 min-h-[140px] overflow-y-auto rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-950/50 p-2.5 space-y-2.5"
      >
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-6 text-center px-3 space-y-1">
            <MessageSquareText className="h-5 w-5 text-slate-400" />
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {isEn
                ? 'Ask anything about the document currently open.'
                : 'Đặt câu hỏi bất kỳ về nội dung văn bản đang mở.'}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              {isEn
                ? 'Summarize, review risks, extract tasks, or draft a reply.'
                : 'Tóm tắt, rà soát rủi ro, rút trích đầu việc hoặc soạn phản hồi.'}
            </p>
          </div>
        ) : (
          messages.map((turn) => (
            <div
              key={turn.id}
              className={`rounded-md p-2.5 text-xs leading-relaxed ${
                turn.role === 'user'
                  ? 'ml-6 bg-blue-600/12 dark:bg-blue-500/18 text-slate-900 dark:text-slate-100 border border-blue-500/20'
                  : 'mr-2 bg-white/90 dark:bg-slate-900/90 text-slate-800 dark:text-slate-200 border border-slate-200/80 dark:border-white/[0.08] space-y-2'
              }`}
            >
              {turn.role === 'user' ? (
                <p className="whitespace-pre-wrap break-words">{turn.content}</p>
              ) : (
                <>
                  {renderFormattedReply(turn.content)}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-200/60 dark:border-white/[0.06] pt-1.5">
                    <span className="text-[10px] font-mono-tabular text-slate-400 truncate max-w-[130px]">
                      {turn.model || 'AI'}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleCopy(turn)}
                        className="btn-glass h-6 px-2 text-[10px]"
                      >
                        {copiedId === turn.id ? (
                          <Check className="h-2.5 w-2.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-2.5 w-2.5" />
                        )}
                        <span>{copiedId === turn.id ? (isEn ? 'Copied' : 'Đã chép') : (isEn ? 'Copy' : 'Chép')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInsert(turn)}
                        className="btn-glass h-6 px-2 text-[10px]"
                      >
                        {insertedId === turn.id ? (
                          <Check className="h-2.5 w-2.5 text-emerald-600" />
                        ) : (
                          <FilePlus2 className="h-2.5 w-2.5" />
                        )}
                        <span>
                          {insertedId === turn.id
                            ? isEn
                              ? 'Inserted'
                              : 'Đã chèn'
                            : isEn
                            ? 'Insert'
                            : 'Chèn cuối'}
                        </span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          ))
        )}

        {loading && (
          <div className="flex items-center gap-2 rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-white/70 dark:bg-slate-900/70 px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
            <span>{isEn ? 'Analyzing document...' : 'Đang phân tích tài liệu...'}</span>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-md border border-red-200 dark:border-red-900 bg-red-50/90 dark:bg-red-950/40 p-2.5 text-xs text-red-700 dark:text-red-300">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span className="break-words">{error}</span>
        </div>
      )}

      {/* Input Row */}
      <div className="flex items-center gap-1.5">
        <TextInput
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          maxLength={600}
          disabled={loading}
          placeholder={
            isEn ? 'Ask about this document...' : 'Nhập câu hỏi về văn bản này...'
          }
          containerClassName="flex-1 min-w-0"
        />
        {loading ? (
          <button
            type="button"
            onClick={handleStop}
            className="btn-glass-danger h-8 px-2.5 shrink-0"
            aria-label={isEn ? 'Stop' : 'Dừng'}
          >
            <Square className="h-3 w-3" />
          </button>
        ) : (
          <button
            type="button"
            disabled={!question.trim()}
            onClick={() => handleSend()}
            className="btn-glass-primary h-8 px-2.5 shrink-0 disabled:opacity-45"
            aria-label={isEn ? 'Send' : 'Gửi'}
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
