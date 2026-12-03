'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, Extension, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Color, TextStyle } from '@tiptap/extension-text-style';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CheckCircle2,
  Eraser,
  HardDrive,
  Highlighter,
  Italic,
  Keyboard,
  List,
  ListOrdered,
  Loader2,
  Redo2,
  Scale,
  Send,
  Strikethrough,
  Table as TableIcon,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  FilePlus2,
} from 'lucide-react';
import { detectNextVnArticleNumber } from '@/shared/docmodel/tiptap-bridge';
import { setKvValue } from '@/lib/cache/offline-db';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { CompactButton } from '@/components/ui/BasePage';
import { AppSelect } from '@/components/ui/select';
import { VnTiptapShortcutsModal } from '@/components/studio/editor/VnTiptapShortcutsModal';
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

export interface VnTiptapEditorProps {
  docId: string;
  value: string;
  onChange: (html: string) => void;
  onSaveRequest?: () => void;
  autoSaveStatus?: 'idle' | 'saving' | 'saved';
  periodicAutoSaveAt?: string | null;
  isOnline?: boolean;
  fontFamily?: string;
}

export interface VnShortcutDescriptor {
  keys: string;
  labelVi: string;
  labelEn: string;
  descVi: string;
  descEn: string;
}

export const VN_ADMIN_SHORTCUTS: VnShortcutDescriptor[] = [
  {
    keys: 'Ctrl + S',
    labelVi: 'Lưu vào IndexedDB',
    labelEn: 'Save to IndexedDB',
    descVi: 'Lưu phiên bản văn bản vào bộ nhớ ngoại tuyến ngay lập tức',
    descEn: 'Immediately persist document snapshot to offline IndexedDB',
  },
  {
    keys: 'Ctrl + Shift + 1',
    labelVi: 'Mục lớn / Phần (H2)',
    labelEn: 'Major Section (H2)',
    descVi: 'Định dạng tiêu đề mục lớn (VD: I. NỘI DUNG / PHẦN I)',
    descEn: 'Format major section heading (e.g. I. CONTENT)',
  },
  {
    keys: 'Ctrl + Shift + 2',
    labelVi: 'Tiểu mục / Khoản (H3)',
    labelEn: 'Sub-section (H3)',
    descVi: 'Định dạng tiêu đề mục nhỏ cấp 2 in đậm',
    descEn: 'Format level-2 bold sub-section heading',
  },
  {
    keys: 'Ctrl + Shift + J',
    labelVi: 'Căn đều hai bên (Justify)',
    labelEn: 'Justify Paragraph',
    descVi: 'Căn đều chuẩn đoạn nội dung văn bản hành chính NĐ 30/2020',
    descEn: 'Standard Decree 30/2020 justified body text alignment',
  },
  {
    keys: 'Ctrl + Shift + E',
    labelVi: 'Căn giữa (Center)',
    labelEn: 'Align Center',
    descVi: 'Căn giữa Quốc hiệu, tên loại văn bản, Kính gửi',
    descEn: 'Center align headings, title, or recipient salutation',
  },
  {
    keys: 'Ctrl + Shift + L / R',
    labelVi: 'Căn trái / Căn phải',
    labelEn: 'Align Left / Right',
    descVi: 'Căn trái hoặc căn phải cho địa danh, ngày tháng, nơi ký',
    descEn: 'Align left or right for date lines and signatures',
  },
  {
    keys: 'Ctrl + Alt + D',
    labelVi: 'Chèn "Điều N." tự động',
    labelEn: 'Insert "Điều N." Clause',
    descVi: 'Tự động đếm và chèn tiêu đề Điều kế tiếp in đậm',
    descEn: 'Auto-number and insert next bold administrative Article',
  },
  {
    keys: 'Ctrl + Alt + C',
    labelVi: 'Chèn dòng "Căn cứ ...;"',
    labelEn: 'Insert "Căn cứ" Citation',
    descVi: 'Chèn dòng căn cứ pháp lý in nghiêng chuẩn Quyết định',
    descEn: 'Insert italicized legal basis line per VN standards',
  },
  {
    keys: 'Ctrl + Alt + K',
    labelVi: 'Chèn "Kính gửi:"',
    labelEn: 'Insert "Kính gửi:"',
    descVi: 'Chèn dòng Kính gửi căn giữa in đậm chuẩn Công văn',
    descEn: 'Insert centered bold salutation for official dispatches',
  },
  {
    keys: 'Ctrl + Alt + T',
    labelVi: 'Chèn bảng biểu 3×3',
    labelEn: 'Insert 3×3 Table',
    descVi: 'Chèn nhanh bảng biểu hành chính có hàng tiêu đề',
    descEn: 'Insert a 3×3 table with header row',
  },
];

function createVnAdminShortcutsExtension(docId: string) {
  return Extension.create({
    name: 'vnAdminShortcuts',
    addKeyboardShortcuts() {
      return {
        'Mod-s': () => {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('tm-vn-tiptap-save', { detail: { docId } }));
          }
          return true;
        },
        'Mod-Shift-1': () => this.editor.chain().focus().toggleHeading({ level: 2 }).run(),
        'Mod-Shift-2': () => this.editor.chain().focus().toggleHeading({ level: 3 }).run(),
        'Mod-Shift-j': () => this.editor.chain().focus().setTextAlign('justify').run(),
        'Mod-Shift-e': () => this.editor.chain().focus().setTextAlign('center').run(),
        'Mod-Shift-l': () => this.editor.chain().focus().setTextAlign('left').run(),
        'Mod-Shift-r': () => this.editor.chain().focus().setTextAlign('right').run(),
        'Mod-Alt-d': () => {
          const nextNum = detectNextVnArticleNumber(this.editor.getText());
          return this.editor
            .chain()
            .focus()
            .insertContent(`<p style="text-align: justify"><strong>Điều ${nextNum}. </strong></p>`)
            .run();
        },
        'Mod-Alt-c': () =>
          this.editor
            .chain()
            .focus()
            .insertContent('<p style="text-align: justify"><em>Căn cứ ...;</em></p>')
            .run(),
        'Mod-Alt-k': () =>
          this.editor
            .chain()
            .focus()
            .insertContent('<p style="text-align: center"><strong>Kính gửi: </strong></p>')
            .run(),
        'Mod-Alt-t': () =>
          this.editor
            .chain()
            .focus()
            .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
            .run(),
        'Mod-Alt-.': () => this.editor.chain().focus().insertContent('./.').run(),
        'Mod-/': () => {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('tm-vn-tiptap-shortcuts-toggle', { detail: { docId } }));
          }
          return true;
        },
      };
    },
  });
}

function htmlToPlainStats(html: string): { words: number; chars: number } {
  const plain = html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = plain ? plain.split(' ').filter(Boolean).length : 0;
  return { words, chars: plain.length };
}

export function VnTiptapEditor({
  docId,
  value,
  onChange,
  onSaveRequest,
  autoSaveStatus = 'idle',
  periodicAutoSaveAt = null,
  isOnline = true,
  fontFamily = 'Times New Roman',
}: VnTiptapEditorProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [idbDraftSavedAt, setIdbDraftSavedAt] = useState<string | null>(null);
  const [spellEnabled, setSpellEnabled] = useState(true);
  const [spellLangMode, setSpellLangMode] = useState<InlineSpellLangMode>('auto');
  const [customDict, setCustomDict] = useState<string[]>(() => loadCustomSpellDictionary());
  const [ignoredSpellKeys, setIgnoredSpellKeys] = useState<string[]>([]);
  const [inlineSpellIssues, setInlineSpellIssues] = useState<InlineSpellIssue[]>([]);
  const [activeSpellPopup, setActiveSpellPopup] = useState<ActiveInlineSpellPopup | null>(null);

  const lastEmittedHtmlRef = useRef<string>(value);
  const onChangeRef = useRef(onChange);
  const onSaveRequestRef = useRef(onSaveRequest);
  const draftTimerRef = useRef<number | null>(null);

  const ignoredSpellSet = useMemo(() => new Set(ignoredSpellKeys), [ignoredSpellKeys]);
  const spellOptionsRef = useRef<InlineSpellOptions>({
    enabled: spellEnabled,
    langMode: spellLangMode,
    customDictionary: customDict,
    ignoredSignatures: ignoredSpellSet,
    onIssuesChange: setInlineSpellIssues,
  });

  useEffect(() => subscribeCustomSpellDictionary(setCustomDict), []);

  useEffect(() => {
    onChangeRef.current = onChange;
    onSaveRequestRef.current = onSaveRequest;
    spellOptionsRef.current = {
      enabled: spellEnabled,
      langMode: spellLangMode,
      customDictionary: customDict,
      ignoredSignatures: ignoredSpellSet,
      onIssuesChange: setInlineSpellIssues,
    };
  });

  useEffect(() => {
    const handleSaveEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ docId?: string }>).detail;
      if (!detail?.docId || detail.docId === docId) {
        onSaveRequestRef.current?.();
      }
    };
    const handleShortcutsToggle = (ev: Event) => {
      const detail = (ev as CustomEvent<{ docId?: string }>).detail;
      if (!detail?.docId || detail.docId === docId) {
        setShortcutsOpen((prev) => !prev);
      }
    };
    window.addEventListener('tm-vn-tiptap-save', handleSaveEvent);
    window.addEventListener('tm-vn-tiptap-shortcuts-toggle', handleShortcutsToggle);
    return () => {
      window.removeEventListener('tm-vn-tiptap-save', handleSaveEvent);
      window.removeEventListener('tm-vn-tiptap-shortcuts-toggle', handleShortcutsToggle);
    };
  }, [docId]);

  const vnShortcutsExt = useMemo(() => createVnAdminShortcutsExtension(docId), [docId]);
  const inlineSpellExt = useMemo(() => createInlineSpellcheckExtension(spellOptionsRef), []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: 'https',
          protocols: ['http', 'https', 'mailto', 'tel'],
        },
      }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Highlight.configure({ multicolor: true }),
      Placeholder.configure({
        placeholder: isEn
          ? 'Draft your official document here... Press Ctrl+Alt+D for "Điều N.", Ctrl+Alt+C for "Căn cứ", or Ctrl+S to save offline.'
          : 'Soạn thảo nội dung văn bản hành chính tại đây... Nhấn Ctrl+Alt+D để chèn "Điều N.", Ctrl+Alt+C để chèn "Căn cứ", Ctrl+Shift+J để căn đều NĐ 30/2020.',
      }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      TextStyle,
      Color,
      vnShortcutsExt,
      inlineSpellExt,
    ],
    content: value,
    editorProps: {
      attributes: {
        class:
          'prose prose-sm dark:prose-invert max-w-none px-5 py-4 focus:outline-none min-h-[340px] text-slate-900 dark:text-slate-100 leading-relaxed',
      },
    },
    onUpdate: ({ editor: ed }) => {
      const nextHtml = ed.getHTML();
      lastEmittedHtmlRef.current = nextHtml;
      onChangeRef.current(nextHtml);

      // Fast 400ms IndexedDB KV draft backup so offline edits survive abrupt tab closes
      if (draftTimerRef.current !== null) {
        window.clearTimeout(draftTimerRef.current);
      }
      draftTimerRef.current = window.setTimeout(() => {
        const savedAt = new Date().toISOString();
        setKvValue(`tiptap_draft_${docId}`, {
          docId,
          html: nextHtml,
          savedAt,
        })
          .then(() => setIdbDraftSavedAt(savedAt))
          .catch(() => undefined);
      }, 400);
    },
  });

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (draftTimerRef.current !== null) {
        window.clearTimeout(draftTimerRef.current);
      }
    };
  }, []);

  // Sync external document changes (switching docs, Auto-Fix, AI Apply, Import, Restore)
  useEffect(() => {
    if (!editor) return;
    if (value !== lastEmittedHtmlRef.current && editor.getHTML() !== value) {
      lastEmittedHtmlRef.current = value;
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value, docId]);

  // Re-run inline spellcheck decorations whenever settings, custom dictionary, or ignored items change
  useEffect(() => {
    if (!editor) return;
    spellOptionsRef.current = {
      enabled: spellEnabled,
      langMode: spellLangMode,
      customDictionary: customDict,
      ignoredSignatures: ignoredSpellSet,
      onIssuesChange: setInlineSpellIssues,
    };
    triggerInlineSpellRecheck(editor);
  }, [editor, spellEnabled, spellLangMode, customDict, ignoredSpellSet]);

  const fixableSpellCount = useMemo(
    () => inlineSpellIssues.filter((item) => item.suggestions.length > 0).length,
    [inlineSpellIssues]
  );

  const handleEditorSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!spellEnabled || !editor) return;
    const target = (e.target as HTMLElement | null)?.closest?.('[data-spell-issue-id]') as HTMLElement | null;
    if (!target) {
      setActiveSpellPopup(null);
      return;
    }
    const issueId = target.getAttribute('data-spell-issue-id');
    if (!issueId) return;
    const latestIssues = getInlineSpellIssues(editor);
    const matched = latestIssues.find((item) => item.id === issueId);
    if (!matched) return;
    const rect = target.getBoundingClientRect();
    setActiveSpellPopup({
      issue: matched,
      rect: { top: rect.top, bottom: rect.bottom, left: rect.left, width: rect.width },
    });
  };

  const stats = useMemo(() => htmlToPlainStats(value), [value]);

  if (!editor) {
    return (
      <div className="min-h-[360px] rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white/70 dark:bg-slate-950/50 p-4 text-xs text-slate-400">
        {isEn ? 'Loading Tiptap Editor...' : 'Đang khởi tạo trình soạn thảo Tiptap...'}
      </div>
    );
  }

  const currentBlockType = editor.isActive('heading', { level: 1 })
    ? 'h1'
    : editor.isActive('heading', { level: 2 })
    ? 'h2'
    : editor.isActive('heading', { level: 3 })
    ? 'h3'
    : 'paragraph';

  const handleBlockChange = (next: string) => {
    const chain = editor.chain().focus();
    if (next === 'h1') chain.toggleHeading({ level: 1 }).run();
    else if (next === 'h2') chain.toggleHeading({ level: 2 }).run();
    else if (next === 'h3') chain.toggleHeading({ level: 3 }).run();
    else chain.setParagraph().run();
  };

  const inTable = editor.isActive('table');
  const nextArticleNum = detectNextVnArticleNumber(editor.getText());

  return (
    <div className="flex flex-col rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-slate-950/60 overflow-hidden">
      {/* Row 1: Primary Tiptap Formatting Toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200/70 dark:border-white/[0.06] bg-slate-50/85 dark:bg-slate-900/55 px-2.5 py-2">
        <CompactButton
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
          title="Hoàn tác (Ctrl+Z)"
          aria-label="Hoàn tác"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
          title="Làm lại (Ctrl+Y)"
          aria-label="Làm lại"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </CompactButton>

        <span className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-white/10" aria-hidden="true" />

        <AppSelect
          value={currentBlockType}
          onValueChange={handleBlockChange}
          className="w-32 h-7"
          aria-label="Kiểu đoạn văn bản"
        >
          <option value="paragraph">{isEn ? 'Body Paragraph' : 'Đoạn văn chuẩn'}</option>
          <option value="h1">{isEn ? 'Heading 1' : 'Tiêu đề chính (H1)'}</option>
          <option value="h2">{isEn ? 'Section (H2)' : 'Mục lớn (H2)'}</option>
          <option value="h3">{isEn ? 'Sub-section (H3)' : 'Tiểu mục (H3)'}</option>
        </AppSelect>

        <span className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-white/10" aria-hidden="true" />

        <CompactButton
          type="button"
          variant={editor.isActive('bold') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleBold().run()}
          title="In đậm (Ctrl+B)"
          aria-label="In đậm"
        >
          <Bold className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive('italic') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title="In nghiêng (Ctrl+I)"
          aria-label="In nghiêng"
        >
          <Italic className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive('underline') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          title="Gạch chân (Ctrl+U)"
          aria-label="Gạch chân"
        >
          <UnderlineIcon className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive('strike') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleStrike().run()}
          title="Gạch ngang"
          aria-label="Gạch ngang"
        >
          <Strikethrough className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive('highlight') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleHighlight({ color: '#fef08a' }).run()}
          title="Đánh dấu nổi bật"
          aria-label="Đánh dấu nổi bật"
        >
          <Highlighter className="h-3.5 w-3.5" />
        </CompactButton>

        <span className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-white/10" aria-hidden="true" />

        <CompactButton
          type="button"
          variant={editor.isActive({ textAlign: 'left' }) ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().setTextAlign('left').run()}
          title="Căn trái (Ctrl+Shift+L)"
          aria-label="Căn trái"
        >
          <AlignLeft className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive({ textAlign: 'center' }) ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().setTextAlign('center').run()}
          title="Căn giữa (Ctrl+Shift+E)"
          aria-label="Căn giữa"
        >
          <AlignCenter className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive({ textAlign: 'right' }) ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().setTextAlign('right').run()}
          title="Căn phải (Ctrl+Shift+R)"
          aria-label="Căn phải"
        >
          <AlignRight className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive({ textAlign: 'justify' }) ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().setTextAlign('justify').run()}
          title="Căn đều NĐ 30/2020 (Ctrl+Shift+J)"
          aria-label="Căn đều hai bên"
        >
          <AlignJustify className="h-3.5 w-3.5" />
        </CompactButton>

        <span className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-white/10" aria-hidden="true" />

        <CompactButton
          type="button"
          variant={editor.isActive('bulletList') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          title="Danh sách gạch đầu dòng"
          aria-label="Danh sách gạch đầu dòng"
        >
          <List className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive('orderedList') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          title="Danh sách đánh số 1, 2, 3"
          aria-label="Danh sách đánh số"
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={inTable ? 'primary' : 'ghost'}
          size="xs"
          onClick={() =>
            editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
          }
          title="Chèn bảng biểu 3×3 (Ctrl+Alt+T)"
          aria-label="Chèn bảng biểu"
        >
          <TableIcon className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
          title="Xóa định dạng"
          aria-label="Xóa định dạng"
        >
          <Eraser className="h-3.5 w-3.5" />
        </CompactButton>
      </div>

      {/* Row 2: Vietnamese Administrative Quick-Format Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-white/[0.06] bg-blue-50/45 dark:bg-blue-950/20 px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-0.5">
            {isEn ? 'VN Decree 30:' : 'Thể thức VN:'}
          </span>
          <CompactButton
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => {
              const num = detectNextVnArticleNumber(editor.getText());
              editor
                .chain()
                .focus()
                .insertContent(`<p style="text-align: justify"><strong>Điều ${num}. </strong></p>`)
                .run();
            }}
            title="Chèn Điều kế tiếp (Ctrl+Alt+D)"
          >
            <FilePlus2 className="h-3 w-3" />
            <span>+ Điều {nextArticleNum}.</span>
          </CompactButton>
          <CompactButton
            type="button"
            variant="secondary"
            size="xs"
            onClick={() =>
              editor
                .chain()
                .focus()
                .insertContent('<p style="text-align: justify"><em>Căn cứ ...;</em></p>')
                .run()
            }
            title="Chèn dòng Căn cứ in nghiêng (Ctrl+Alt+C)"
          >
            <Scale className="h-3 w-3" />
            <span>+ Căn cứ</span>
          </CompactButton>
          <CompactButton
            type="button"
            variant="secondary"
            size="xs"
            onClick={() =>
              editor
                .chain()
                .focus()
                .insertContent('<p style="text-align: center"><strong>Kính gửi: </strong></p>')
                .run()
            }
            title="Chèn Kính gửi căn giữa (Ctrl+Alt+K)"
          >
            <Send className="h-3 w-3" />
            <span>+ Kính gửi</span>
          </CompactButton>
          <CompactButton
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => editor.chain().focus().insertContent('./.').run()}
            title="Chèn ký hiệu kết thúc văn bản ./. (Ctrl+Alt+.)"
          >
            <span className="font-mono-tabular">+ ./.</span>
          </CompactButton>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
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
          <CompactButton
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => setShortcutsOpen(true)}
            title={
              isEn
                ? 'Vietnamese Decree 30/2020 Keyboard Shortcuts (Ctrl+/)'
                : 'Bảng phím tắt thể thức NĐ 30/2020 (Ctrl+/)'
            }
          >
            <Keyboard className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>{isEn ? 'Shortcuts (Ctrl+/)' : 'Phím tắt NĐ 30'}</span>
          </CompactButton>
        </div>
      </div>

      {/* Contextual Table Actions */}
      {inTable && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200/70 dark:border-white/[0.06] bg-slate-100/70 dark:bg-slate-900/70 px-3 py-1.5">
          <CompactButton
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => editor.chain().focus().addRowAfter().run()}
          >
            {isEn ? '+ Row' : '+ Thêm dòng'}
          </CompactButton>
          <CompactButton
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => editor.chain().focus().deleteRow().run()}
          >
            {isEn ? '- Row' : '- Xóa dòng'}
          </CompactButton>
          <CompactButton
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => editor.chain().focus().addColumnAfter().run()}
          >
            {isEn ? '+ Column' : '+ Thêm cột'}
          </CompactButton>
          <CompactButton
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => editor.chain().focus().deleteColumn().run()}
          >
            {isEn ? '- Column' : '- Xóa cột'}
          </CompactButton>
          <CompactButton
            type="button"
            variant="danger"
            size="xs"
            onClick={() => editor.chain().focus().deleteTable().run()}
          >
            <Trash2 className="h-3 w-3" />
            <span>{isEn ? 'Delete table' : 'Xóa bảng'}</span>
          </CompactButton>
        </div>
      )}

      {/* Tiptap Editable Paper Surface */}
      <div
        className="tiptap-editor flex-1 min-h-[340px] max-h-[620px] overflow-y-auto"
        style={{ fontFamily: `"${fontFamily}", "Times New Roman", Georgia, serif` }}
        onClick={handleEditorSurfaceClick}
      >
        <EditorContent editor={editor} />
      </div>

      {/* Offline IndexedDB Sync & Metrics Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 dark:border-white/[0.06] bg-slate-50/85 dark:bg-slate-900/55 px-3 py-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-2">
          {autoSaveStatus === 'saving' ? (
            <span className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
              <Loader2 className="h-3 w-3 animate-spin" />
              <span>{isEn ? 'Syncing to IndexedDB...' : 'Đang lưu vào IndexedDB...'}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              {isOnline ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <HardDrive className="h-3 w-3 text-amber-600 dark:text-amber-400" />
              )}
              <span>
                {isEn
                  ? `Auto-save 30s (IndexedDB)${
                      periodicAutoSaveAt || idbDraftSavedAt
                        ? ` · ${new Date(periodicAutoSaveAt || idbDraftSavedAt || '').toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
                        : ''
                    }`
                  : `Tự động lưu 30s (IndexedDB)${
                      periodicAutoSaveAt || idbDraftSavedAt
                        ? ` · ${new Date(periodicAutoSaveAt || idbDraftSavedAt || '').toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
                        : ''
                    }`}
              </span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 font-mono-tabular">
          <span>
            {stats.words} {isEn ? 'words' : 'từ'}
          </span>
          <span>
            {stats.chars} {isEn ? 'chars' : 'ký tự'}
          </span>
          <span className="hidden sm:inline text-slate-400">Tiptap v3</span>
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

      {/* Dedicated Decree 30/2020 Keyboard Shortcuts Reference Modal */}
      <VnTiptapShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
