'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import Placeholder from '@tiptap/extension-placeholder';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Braces,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Plus,
  Redo2,
  Table as TableIcon,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { Popover } from '@/components/ui/Overlays';
import {
  addWordToCustomSpellDictionary,
  loadCustomSpellDictionary,
  subscribeCustomSpellDictionary,
} from '@/shared/spellcheck/registry';
import {
  applyAllInlineSpellFixes,
  applyInlineSpellFix,
  createInlineSpellcheckExtension,
  getInlineIssueIgnoreKey,
  getInlineSpellIssues,
  triggerInlineSpellRecheck,
  type InlineSpellIssue,
  type InlineSpellLangMode,
  type InlineSpellOptions,
} from '@/components/studio/editor/tiptap-spellcheck';
import {
  TiptapInlineSpellPopover,
  TiptapSpellcheckControls,
  type ActiveInlineSpellPopup,
} from '@/components/studio/editor/TiptapInlineSpellPopover';

interface TemplateWordTiptapEditorProps {
  /** Unique key to reset editor content cleanly when switching template */
  editorKey: string;
  value: string;
  onChange: (nextHtml: string) => void;
  quickTokens?: string[];
  label?: string;
  minHeightClass?: string;
}

const DEFAULT_TOKENS = [
  '{{so_hop_dong}}',
  '{{ngay_ky}}',
  '{{ho_ten}}',
  '{{ben_a_ten}}',
  '{{so_tien}}',
  '{{so_tien_bang_chu}}',
];

const VARIABLE_LIBRARY_GROUPS: Array<{
  id: string;
  labelVi: string;
  labelEn: string;
  items: Array<{ token: string; descVi: string; descEn: string }>;
}> = [
  {
    id: 'contract',
    labelVi: 'Hợp đồng & Giao dịch',
    labelEn: 'Contracts & Deals',
    items: [
      { token: '{{so_hop_dong}}', descVi: 'Số hợp đồng', descEn: 'Contract No.' },
      { token: '{{ngay_ky}}', descVi: 'Ngày ký kết', descEn: 'Signing Date' },
      { token: '{{ben_a_ten}}', descVi: 'Tên Bên A', descEn: 'Party A Name' },
      { token: '{{ben_a_dai_dien}}', descVi: 'Đại diện Bên A', descEn: 'Party A Rep.' },
      { token: '{{ben_b_ten}}', descVi: 'Tên Bên B', descEn: 'Party B Name' },
      { token: '{{ben_b_mst}}', descVi: 'Mã số thuế Bên B', descEn: 'Party B Tax ID' },
      { token: '{{so_tien}}', descVi: 'Giá trị số tiền', descEn: 'Amount' },
      { token: '{{so_tien_bang_chu}}', descVi: 'Số tiền bằng chữ', descEn: 'Amount in Words' },
    ],
  },
  {
    id: 'admin',
    labelVi: 'Hành chính (NĐ 30)',
    labelEn: 'Administrative',
    items: [
      { token: '{{ten_co_quan}}', descVi: 'Cơ quan ban hành', descEn: 'Issuing Agency' },
      { token: '{{so_ky_hieu}}', descVi: 'Số, ký hiệu văn bản', descEn: 'Doc Number' },
      { token: '{{dia_danh}}', descVi: 'Địa danh', descEn: 'Location' },
      { token: '{{ngay_thang_nam}}', descVi: 'Ngày tháng năm', descEn: 'Full Date' },
      { token: '{{trich_yeu}}', descVi: 'Trích yếu nội dung', descEn: 'Subject' },
      { token: '{{noi_nhan}}', descVi: 'Nơi nhận', descEn: 'Recipients' },
      { token: '{{nguoi_ky}}', descVi: 'Họ tên người ký', descEn: 'Signatory' },
      { token: '{{chuc_vu_ky}}', descVi: 'Chức vụ người ký', descEn: 'Signatory Title' },
    ],
  },
  {
    id: 'hr',
    labelVi: 'Nhân sự & Cá nhân',
    labelEn: 'HR & Personal',
    items: [
      { token: '{{ho_ten}}', descVi: 'Họ và tên', descEn: 'Full Name' },
      { token: '{{ma_nv}}', descVi: 'Mã nhân viên', descEn: 'Employee ID' },
      { token: '{{cccd}}', descVi: 'Số CCCD/CMND', descEn: 'ID Number' },
      { token: '{{phong_ban}}', descVi: 'Phòng ban / Đơn vị', descEn: 'Department' },
      { token: '{{chuc_danh}}', descVi: 'Chức danh công việc', descEn: 'Job Title' },
      { token: '{{dien_thoai}}', descVi: 'Số điện thoại', descEn: 'Phone' },
      { token: '{{email}}', descVi: 'Địa chỉ email', descEn: 'Email' },
      { token: '{{dia_chi}}', descVi: 'Địa chỉ liên hệ', descEn: 'Address' },
    ],
  },
];

export function TemplateWordTiptapEditor({
  editorKey,
  value,
  onChange,
  quickTokens = DEFAULT_TOKENS,
  label,
  minHeightClass = 'min-h-[240px] max-h-[420px]',
}: TemplateWordTiptapEditorProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [customVar, setCustomVar] = useState('');

  // Live inline spellcheck state (automatically ignores {{variable}} placeholders)
  const [spellEnabled, setSpellEnabled] = useState(true);
  const [spellLangMode, setSpellLangMode] = useState<InlineSpellLangMode>('auto');
  const [customDict, setCustomDict] = useState<string[]>(() => loadCustomSpellDictionary());
  const [ignoredSpellKeys, setIgnoredSpellKeys] = useState<string[]>([]);
  const [inlineSpellIssues, setInlineSpellIssues] = useState<InlineSpellIssue[]>([]);
  const [activeSpellPopup, setActiveSpellPopup] = useState<ActiveInlineSpellPopup | null>(null);

  const ignoredSpellSet = useMemo(() => new Set(ignoredSpellKeys), [ignoredSpellKeys]);
  const spellOptionsRef = useRef<InlineSpellOptions>({
    enabled: spellEnabled,
    langMode: spellLangMode,
    customDictionary: customDict,
    ignoredSignatures: ignoredSpellSet,
    ignoreTemplateTokens: true,
    onIssuesChange: setInlineSpellIssues,
  });

  useEffect(() => subscribeCustomSpellDictionary(setCustomDict), []);

  useEffect(() => {
    spellOptionsRef.current = {
      enabled: spellEnabled,
      langMode: spellLangMode,
      customDictionary: customDict,
      ignoredSignatures: ignoredSpellSet,
      ignoreTemplateTokens: true,
      onIssuesChange: setInlineSpellIssues,
    };
  });

  const inlineSpellExt = useMemo(() => createInlineSpellcheckExtension(spellOptionsRef), []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({
        placeholder: isEn
          ? 'Compose Word template here... Use {{variable_name}} for merge fields.'
          : 'Soạn thảo nội dung mẫu Word tại đây... Dùng {{ten_bien}} để tạo trường trộn dữ liệu.',
      }),
      inlineSpellExt,
    ],
    content: value || '<p></p>',
    editorProps: {
      attributes: {
        class: `prose prose-sm dark:prose-invert max-w-none focus:outline-none px-4 py-3 ${minHeightClass} overflow-y-auto [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-300 dark:[&_th]:border-slate-700 [&_th]:bg-slate-100/80 dark:[&_th]:bg-slate-800/70 [&_th]:px-2.5 [&_th]:py-1.5 [&_td]:border [&_td]:border-slate-300 dark:[&_td]:border-slate-700 [&_td]:px-2.5 [&_td]:py-1.5`,
      },
    },
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getHTML());
    },
  });

  // Sync external content only when template identity changes
  useEffect(() => {
    if (!editor) return;
    if (editor.getHTML() !== value) {
      editor.commands.setContent(value || '<p></p>', { emitUpdate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorKey, editor]);

  // Re-evaluate inline spellcheck highlights when settings/dictionary change
  useEffect(() => {
    if (!editor) return;
    spellOptionsRef.current = {
      enabled: spellEnabled,
      langMode: spellLangMode,
      customDictionary: customDict,
      ignoredSignatures: ignoredSpellSet,
      ignoreTemplateTokens: true,
      onIssuesChange: setInlineSpellIssues,
    };
    triggerInlineSpellRecheck(editor);
  }, [editor, spellEnabled, spellLangMode, customDict, ignoredSpellSet]);

  const fixableSpellCount = useMemo(
    () => inlineSpellIssues.filter((item) => item.suggestions.length > 0).length,
    [inlineSpellIssues]
  );

  const insertToken = (token: string) => {
    if (!editor || !token.trim()) return;
    const clean = token.trim();
    const wrapped =
      clean.startsWith('{{') && clean.endsWith('}}')
        ? clean
        : `{{${clean.replace(/[{}]/g, '').replace(/\s+/g, '_')}}}`;
    editor.chain().focus().insertContent(wrapped).run();
  };

  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!spellEnabled || !editor) return;
    const target = (e.target as HTMLElement | null)?.closest?.('[data-spell-issue-id]') as HTMLElement | null;
    if (!target) {
      setActiveSpellPopup(null);
      return;
    }
    const issueId = target.getAttribute('data-spell-issue-id');
    if (!issueId) return;
    const matched = getInlineSpellIssues(editor).find((item) => item.id === issueId);
    if (!matched) return;
    const rect = target.getBoundingClientRect();
    setActiveSpellPopup({
      issue: matched,
      rect: { top: rect.top, bottom: rect.bottom, left: rect.left, width: rect.width },
    });
  };

  const toolBtn = (active: boolean) =>
    `inline-flex items-center justify-center h-7 w-7 rounded-md text-xs font-normal transition-colors ${
      active
        ? 'bg-blue-600/15 text-blue-700 dark:text-blue-300 border border-blue-500/30'
        : 'text-slate-600 dark:text-slate-300 border border-transparent hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
    }`;

  return (
    <div className="space-y-2">
      {label && (
        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
          {label}
        </label>
      )}

      {/* Quick Variable Insert Strip + Categorized Variable Library Popover */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {isEn ? 'Insert variable:' : 'Chèn nhanh biến:'}
        </span>

        <Popover
          align="start"
          contentClassName="w-80 max-h-80 overflow-y-auto p-3 space-y-3"
          trigger={
            <button type="button" className="btn-glass-primary h-7 px-2.5 text-xs">
              <Braces className="h-3.5 w-3.5 shrink-0" />
              <span>{isEn ? 'Variable Library' : 'Kho biến mẫu'}</span>
            </button>
          }
        >
          {(close) => (
            <div className="space-y-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Click any merge field to insert at cursor position:'
                  : 'Chọn trường dữ liệu để chèn trực tiếp tại vị trí con trỏ:'}
              </div>
              {VARIABLE_LIBRARY_GROUPS.map((group) => (
                <div key={group.id} className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                    {isEn ? group.labelEn : group.labelVi}
                  </div>
                  <div className="grid grid-cols-1 gap-1">
                    {group.items.map((item) => (
                      <button
                        key={item.token}
                        type="button"
                        onClick={() => {
                          insertToken(item.token);
                          close();
                        }}
                        className="btn-glass h-7 px-2 justify-between text-left"
                      >
                        <span className="font-mono-tabular text-[11px] text-blue-700 dark:text-blue-300">
                          {item.token}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate ml-2">
                          {isEn ? item.descEn : item.descVi}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Popover>

        {quickTokens.map((tok) => (
          <button
            key={tok}
            type="button"
            onClick={() => insertToken(tok)}
            className="btn-glass h-7 px-2 font-mono-tabular text-[11px]"
          >
            {tok}
          </button>
        ))}

        <div className="inline-flex items-center gap-1 ml-auto">
          <input
            type="text"
            value={customVar}
            onChange={(e) => setCustomVar(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (customVar.trim()) {
                  insertToken(customVar);
                  setCustomVar('');
                }
              }
            }}
            maxLength={40}
            placeholder={isEn ? 'custom_var' : 'ten_bien_moi'}
            className="h-7 w-28 rounded-md border border-slate-300/80 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 px-2 font-mono-tabular text-[11px] text-slate-800 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              if (!customVar.trim()) return;
              insertToken(customVar);
              setCustomVar('');
            }}
            className="btn-glass h-7 px-2 text-xs"
            title={isEn ? 'Insert custom variable' : 'Chèn biến tùy chỉnh'}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Tiptap Container */}
      <div className="rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-950/70 overflow-hidden">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-900/70 px-2 py-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => editor?.chain().focus().undo().run()}
              disabled={!editor?.can().undo()}
              className={`${toolBtn(false)} disabled:opacity-35`}
              title={isEn ? 'Undo' : 'Hoàn tác'}
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor?.chain().focus().redo().run()}
              disabled={!editor?.can().redo()}
              className={`${toolBtn(false)} disabled:opacity-35`}
              title={isEn ? 'Redo' : 'Làm lại'}
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>

            <span className="mx-0.5 h-4 w-px bg-slate-300/70 dark:bg-slate-700" />

            <button
              type="button"
              onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
              className={toolBtn(Boolean(editor?.isActive('heading', { level: 1 })))}
              title="Heading 1"
            >
              <Heading1 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
              className={toolBtn(Boolean(editor?.isActive('heading', { level: 2 })))}
              title="Heading 2"
            >
              <Heading2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
              className={toolBtn(Boolean(editor?.isActive('heading', { level: 3 })))}
              title="Heading 3"
            >
              <Heading3 className="h-3.5 w-3.5" />
            </button>

            <span className="mx-0.5 h-4 w-px bg-slate-300/70 dark:bg-slate-700" />

            <button
              type="button"
              onClick={() => editor?.chain().focus().toggleBold().run()}
              className={toolBtn(Boolean(editor?.isActive('bold')))}
              title={isEn ? 'Bold' : 'In đậm'}
            >
              <Bold className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor?.chain().focus().toggleItalic().run()}
              className={toolBtn(Boolean(editor?.isActive('italic')))}
              title={isEn ? 'Italic' : 'In nghiêng'}
            >
              <Italic className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
              className={toolBtn(Boolean(editor?.isActive('underline')))}
              title={isEn ? 'Underline' : 'Gạch chân'}
            >
              <UnderlineIcon className="h-3.5 w-3.5" />
            </button>

            <span className="mx-0.5 h-4 w-px bg-slate-300/70 dark:bg-slate-700" />

            <button
              type="button"
              onClick={() => editor?.chain().focus().setTextAlign('left').run()}
              className={toolBtn(Boolean(editor?.isActive({ textAlign: 'left' })))}
              title={isEn ? 'Align left' : 'Căn trái'}
            >
              <AlignLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor?.chain().focus().setTextAlign('center').run()}
              className={toolBtn(Boolean(editor?.isActive({ textAlign: 'center' })))}
              title={isEn ? 'Align center' : 'Căn giữa'}
            >
              <AlignCenter className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor?.chain().focus().setTextAlign('right').run()}
              className={toolBtn(Boolean(editor?.isActive({ textAlign: 'right' })))}
              title={isEn ? 'Align right' : 'Căn phải'}
            >
              <AlignRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor?.chain().focus().setTextAlign('justify').run()}
              className={toolBtn(Boolean(editor?.isActive({ textAlign: 'justify' })))}
              title={isEn ? 'Justify' : 'Căn đều'}
            >
              <AlignJustify className="h-3.5 w-3.5" />
            </button>

            <span className="mx-0.5 h-4 w-px bg-slate-300/70 dark:bg-slate-700" />

            <button
              type="button"
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
              className={toolBtn(Boolean(editor?.isActive('bulletList')))}
              title={isEn ? 'Bullet list' : 'Danh sách dấu chấm'}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
              className={toolBtn(Boolean(editor?.isActive('orderedList')))}
              title={isEn ? 'Numbered list' : 'Danh sách đánh số'}
            >
              <ListOrdered className="h-3.5 w-3.5" />
            </button>

            <span className="mx-0.5 h-4 w-px bg-slate-300/70 dark:bg-slate-700" />

            <button
              type="button"
              onClick={() =>
                editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
              }
              className={toolBtn(Boolean(editor?.isActive('table')))}
              title={isEn ? 'Insert 3x3 table' : 'Chèn bảng 3×3'}
            >
              <TableIcon className="h-3.5 w-3.5" />
            </button>

            {editor?.isActive('table') && (
              <>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().addRowAfter().run()}
                  className="btn-glass h-7 px-2 text-[11px]"
                >
                  {isEn ? '+Row' : '+Hàng'}
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().addColumnAfter().run()}
                  className="btn-glass h-7 px-2 text-[11px]"
                >
                  {isEn ? '+Col' : '+Cột'}
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().deleteTable().run()}
                  className="btn-glass-ghost h-7 px-1.5 text-red-600 dark:text-red-400"
                  title={isEn ? 'Delete table' : 'Xóa bảng'}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>

          {/* Inline Live Spellcheck Controls */}
          <TiptapSpellcheckControls
            enabled={spellEnabled}
            onToggleEnabled={() => {
              setSpellEnabled((prev) => !prev);
              setActiveSpellPopup(null);
            }}
            langMode={spellLangMode}
            onLangModeChange={setSpellLangMode}
            issueCount={inlineSpellIssues.length}
            fixableCount={fixableSpellCount}
            onFixAll={() => {
              applyAllInlineSpellFixes(editor, getInlineSpellIssues(editor));
              setActiveSpellPopup(null);
            }}
            isEn={isEn}
          />
        </div>

        <div onClick={handleSurfaceClick}>
          <EditorContent editor={editor} />
        </div>
      </div>

      {/* Inline Click-to-Fix Spellcheck Popover (Portal) */}
      <TiptapInlineSpellPopover
        active={activeSpellPopup}
        isEn={isEn}
        onApply={(issue, replacement) => {
          applyInlineSpellFix(editor, issue, replacement);
          setActiveSpellPopup(null);
        }}
        onIgnore={(issue) => {
          const key = getInlineIssueIgnoreKey(issue);
          setIgnoredSpellKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
          setActiveSpellPopup(null);
        }}
        onAddToDictionary={(word) => {
          addWordToCustomSpellDictionary(word);
          setActiveSpellPopup(null);
        }}
        onClose={() => setActiveSpellPopup(null)}
      />
    </div>
  );
}
