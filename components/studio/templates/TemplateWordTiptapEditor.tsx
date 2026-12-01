'use client';

import React, { useEffect, useState } from 'react';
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

  const insertToken = (token: string) => {
    if (!editor || !token.trim()) return;
    const clean = token.trim();
    const wrapped = clean.startsWith('{{') && clean.endsWith('}}') ? clean : `{{${clean.replace(/[{}]/g, '').replace(/\s+/g, '_')}}}`;
    editor.chain().focus().insertContent(wrapped).run();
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

      {/* Quick Variable Insert Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {isEn ? 'Insert variable at cursor:' : 'Chèn nhanh biến tại con trỏ:'}
        </span>
        {quickTokens.map((tok) => (
          <button
            key={tok}
            type="button"
            onClick={() => insertToken(tok)}
            className="btn-glass h-6 px-2 font-mono text-[10px]"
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
            className="h-6 w-28 rounded-md border border-slate-300/80 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 px-2 font-mono text-[11px] text-slate-800 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              if (!customVar.trim()) return;
              insertToken(customVar);
              setCustomVar('');
            }}
            className="btn-glass h-6 px-1.5 text-[10px]"
            title={isEn ? 'Insert custom variable' : 'Chèn biến tùy chỉnh'}
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Tiptap Container */}
      <div className="rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-950/70 overflow-hidden">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-1 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-900/70 px-2 py-1.5">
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

        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
