'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
import Image from '@tiptap/extension-image';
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
  CheckSquare,
  Code,
  Eraser,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Redo2,
  Strikethrough,
  Table as TableIcon,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  Upload,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { CompactButton } from '@/components/ui/BasePage';
import { TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { Modal } from '@/components/ui/Overlays';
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

export interface TiptapRichEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}

function isSafeLinkUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

function isSafeImageSrc(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const TEXT_COLOR_PRESETS = [
  '#0f172a',
  '#2563eb',
  '#059669',
  '#d97706',
  '#dc2626',
  '#7c3aed',
];

export function TiptapRichEditor({ value, onChange, placeholder }: TiptapRichEditorProps) {
  const { t, locale } = useI18n();
  const isEn = locale === 'en';
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');

  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [imageError, setImageError] = useState('');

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
    onIssuesChange: setInlineSpellIssues,
  });

  useEffect(() => subscribeCustomSpellDictionary(setCustomDict), []);

  useEffect(() => {
    spellOptionsRef.current = {
      enabled: spellEnabled,
      langMode: spellLangMode,
      customDictionary: customDict,
      ignoredSignatures: ignoredSpellSet,
      onIssuesChange: setInlineSpellIssues,
    };
  });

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
        placeholder: placeholder || t.utilities.editor.placeholder,
      }),
      Image.configure({ allowBase64: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      TextStyle,
      Color,
      inlineSpellExt,
    ],
    content: value,
    editorProps: {
      attributes: {
        class:
          'prose prose-sm dark:prose-invert max-w-none p-4 focus:outline-none min-h-[380px] text-slate-800 dark:text-slate-100',
      },
    },
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getHTML());
    },
  });

  // Sync external updates (HTML source apply, sample load, import, clear)
  useEffect(() => {
    if (!editor) return;
    if (editor.getHTML() !== value) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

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

  if (!editor) {
    return (
      <div className="min-h-[420px] rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-white/60 dark:bg-slate-950/40 p-4 text-xs text-slate-400">
        ...
      </div>
    );
  }

  const currentBlockType = editor.isActive('heading', { level: 1 })
    ? 'h1'
    : editor.isActive('heading', { level: 2 })
    ? 'h2'
    : editor.isActive('heading', { level: 3 })
    ? 'h3'
    : editor.isActive('blockquote')
    ? 'blockquote'
    : editor.isActive('codeBlock')
    ? 'codeBlock'
    : 'paragraph';

  const handleBlockChange = (next: string) => {
    const chain = editor.chain().focus();
    switch (next) {
      case 'h1':
        chain.toggleHeading({ level: 1 }).run();
        break;
      case 'h2':
        chain.toggleHeading({ level: 2 }).run();
        break;
      case 'h3':
        chain.toggleHeading({ level: 3 }).run();
        break;
      case 'blockquote':
        chain.toggleBlockquote().run();
        break;
      case 'codeBlock':
        chain.toggleCodeBlock().run();
        break;
      default:
        chain.setParagraph().run();
        break;
    }
  };

  const openLinkModal = () => {
    const existing = (editor.getAttributes('link').href as string | undefined) || '';
    setLinkUrl(existing);
    setLinkError('');
    setLinkModalOpen(true);
  };

  const handleApplyLink = () => {
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      setLinkModalOpen(false);
      return;
    }
    if (!isSafeLinkUrl(trimmed)) {
      setLinkError(t.utilities.editor.linkInvalidUrl);
      return;
    }
    editor
      .chain()
      .focus()
      .extendMarkRange('link')
      .setLink({ href: trimmed, rel: 'noopener noreferrer', target: '_blank' })
      .run();
    setLinkModalOpen(false);
  };

  const handleRemoveLink = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    setLinkModalOpen(false);
  };

  const handleInsertImage = () => {
    const trimmed = imageUrl.trim();
    if (!isSafeImageSrc(trimmed)) {
      setImageError(t.utilities.editor.imageInvalidUrl);
      return;
    }
    editor
      .chain()
      .focus()
      .setImage({ src: trimmed, alt: imageAlt.trim() || 'image' })
      .run();
    setImageModalOpen(false);
    setImageUrl('');
    setImageAlt('');
    setImageError('');
  };

  const handleLocalImageUpload = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setImageError(t.utilities.editor.imageInvalidUrl);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageUrl(reader.result);
        setImageError('');
        if (!imageAlt) setImageAlt(file.name.replace(/\.[^.]+$/, ''));
      }
    };
    reader.readAsDataURL(file);
  };

  const inTable = editor.isActive('table');

  return (
    <div className="flex flex-col rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-slate-950/60 overflow-hidden">
      {/* Primary Toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200/70 dark:border-white/[0.06] bg-slate-50/80 dark:bg-slate-900/50 px-2.5 py-2">
        {/* Undo / Redo */}
        <CompactButton
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
          title={t.utilities.text.undo}
          aria-label={t.utilities.text.undo}
        >
          <Undo2 className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
          title={t.utilities.text.redo}
          aria-label={t.utilities.text.redo}
        >
          <Redo2 className="h-3.5 w-3.5" />
        </CompactButton>

        <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-white/10" aria-hidden="true" />

        {/* Block selector */}
        <AppSelect
          value={currentBlockType}
          onValueChange={handleBlockChange}
          className="w-28 h-7"
          aria-label={t.utilities.editor.blockParagraph}
        >
          <option value="paragraph">{t.utilities.editor.blockParagraph}</option>
          <option value="h1">{t.utilities.editor.blockH1}</option>
          <option value="h2">{t.utilities.editor.blockH2}</option>
          <option value="h3">{t.utilities.editor.blockH3}</option>
          <option value="blockquote">{t.utilities.editor.blockQuote}</option>
          <option value="codeBlock">{t.utilities.editor.blockCode}</option>
        </AppSelect>

        <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-white/10" aria-hidden="true" />

        {/* Inline formatting */}
        <CompactButton
          type="button"
          variant={editor.isActive('bold') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleBold().run()}
          title="Bold"
          aria-label="Bold"
        >
          <Bold className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive('italic') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title="Italic"
          aria-label="Italic"
        >
          <Italic className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive('underline') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          title="Underline"
          aria-label="Underline"
        >
          <UnderlineIcon className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive('strike') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleStrike().run()}
          title="Strikethrough"
          aria-label="Strikethrough"
        >
          <Strikethrough className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive('code') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleCode().run()}
          title="Inline Code"
          aria-label="Inline Code"
        >
          <Code className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive('highlight') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleHighlight({ color: '#fef08a' }).run()}
          title={t.utilities.editor.highlight}
          aria-label={t.utilities.editor.highlight}
        >
          <Highlighter className="h-3.5 w-3.5" />
        </CompactButton>

        {/* Quick color dots */}
        <div className="flex items-center gap-1 px-1" title={t.utilities.editor.textColor}>
          {TEXT_COLOR_PRESETS.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => editor.chain().focus().setColor(hex).run()}
              aria-label={`${t.utilities.editor.textColor} ${hex}`}
              className="h-3.5 w-3.5 rounded-full border border-slate-300/80 dark:border-white/20 transition-transform hover:scale-110"
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>

        <CompactButton
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
          title={t.utilities.editor.clearFormat}
          aria-label={t.utilities.editor.clearFormat}
        >
          <Eraser className="h-3.5 w-3.5" />
        </CompactButton>

        <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-white/10" aria-hidden="true" />

        {/* Alignment */}
        <CompactButton
          type="button"
          variant={editor.isActive({ textAlign: 'left' }) ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().setTextAlign('left').run()}
          aria-label="Align Left"
        >
          <AlignLeft className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive({ textAlign: 'center' }) ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().setTextAlign('center').run()}
          aria-label="Align Center"
        >
          <AlignCenter className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive({ textAlign: 'right' }) ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().setTextAlign('right').run()}
          aria-label="Align Right"
        >
          <AlignRight className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive({ textAlign: 'justify' }) ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().setTextAlign('justify').run()}
          aria-label="Justify"
        >
          <AlignJustify className="h-3.5 w-3.5" />
        </CompactButton>

        <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-white/10" aria-hidden="true" />

        {/* Lists */}
        <CompactButton
          type="button"
          variant={editor.isActive('bulletList') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          aria-label="Bullet List"
        >
          <List className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive('orderedList') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          aria-label="Ordered List"
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={editor.isActive('taskList') ? 'primary' : 'ghost'}
          size="xs"
          onClick={() => editor.chain().focus().toggleTaskList().run()}
          aria-label="Task List"
        >
          <CheckSquare className="h-3.5 w-3.5" />
        </CompactButton>

        <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-white/10" aria-hidden="true" />

        {/* Insert Link / Image / Table / HR */}
        <CompactButton
          type="button"
          variant={editor.isActive('link') ? 'primary' : 'ghost'}
          size="xs"
          onClick={openLinkModal}
          title={t.utilities.editor.linkModalTitle}
          aria-label={t.utilities.editor.linkModalTitle}
        >
          <Link2 className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => {
            setImageUrl('');
            setImageAlt('');
            setImageError('');
            setImageModalOpen(true);
          }}
          title={t.utilities.editor.imageModalTitle}
          aria-label={t.utilities.editor.imageModalTitle}
        >
          <ImagePlus className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant={inTable ? 'primary' : 'ghost'}
          size="xs"
          onClick={() =>
            editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
          }
          title={t.utilities.editor.tableInsert}
          aria-label={t.utilities.editor.tableInsert}
        >
          <TableIcon className="h-3.5 w-3.5" />
        </CompactButton>
        <CompactButton
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
          title="Horizontal Rule"
          aria-label="Horizontal Rule"
        >
          <Minus className="h-3.5 w-3.5" />
        </CompactButton>

        <span className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-white/10" aria-hidden="true" />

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

      {/* Contextual Table Actions Bar */}
      {inTable && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200/70 dark:border-white/[0.06] bg-blue-50/60 dark:bg-blue-950/30 px-3 py-1.5">
          <CompactButton
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => editor.chain().focus().addRowAfter().run()}
          >
            {t.utilities.editor.tableAddRow}
          </CompactButton>
          <CompactButton
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => editor.chain().focus().deleteRow().run()}
          >
            {t.utilities.editor.tableDelRow}
          </CompactButton>
          <CompactButton
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => editor.chain().focus().addColumnAfter().run()}
          >
            {t.utilities.editor.tableAddCol}
          </CompactButton>
          <CompactButton
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => editor.chain().focus().deleteColumn().run()}
          >
            {t.utilities.editor.tableDelCol}
          </CompactButton>
          <CompactButton
            type="button"
            variant="danger"
            size="xs"
            onClick={() => editor.chain().focus().deleteTable().run()}
          >
            <Trash2 className="h-3 w-3" />
            <span>{t.utilities.editor.tableDelete}</span>
          </CompactButton>
        </div>
      )}

      {/* Editable Content Surface */}
      <div className="tiptap-editor flex-1 min-h-[380px] overflow-y-auto" onClick={handleSurfaceClick}>
        <EditorContent editor={editor} />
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

      {/* Link Modal */}
      <Modal
        open={linkModalOpen}
        onClose={() => setLinkModalOpen(false)}
        title={t.utilities.editor.linkModalTitle}
        maxWidthClass="max-w-md"
        footer={
          <div className="flex items-center justify-between gap-2 w-full">
            {editor.isActive('link') ? (
              <CompactButton type="button" variant="danger" size="sm" onClick={handleRemoveLink}>
                {t.utilities.editor.linkRemove}
              </CompactButton>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-1.5">
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setLinkModalOpen(false)}
              >
                {t.common.cancel}
              </CompactButton>
              <CompactButton type="button" variant="primary" size="sm" onClick={handleApplyLink}>
                {t.utilities.editor.linkApply}
              </CompactButton>
            </div>
          </div>
        }
      >
        <TextInput
          label={t.utilities.editor.linkUrlLabel}
          value={linkUrl}
          onChange={(e) => {
            setLinkUrl(e.target.value);
            setLinkError('');
          }}
          placeholder={t.utilities.editor.linkUrlPlaceholder}
          error={linkError}
          maxLength={2048}
        />
      </Modal>

      {/* Image Modal */}
      <Modal
        open={imageModalOpen}
        onClose={() => setImageModalOpen(false)}
        title={t.utilities.editor.imageModalTitle}
        maxWidthClass="max-w-md"
        footer={
          <div className="flex items-center justify-end gap-1.5 w-full">
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setImageModalOpen(false)}
            >
              {t.common.cancel}
            </CompactButton>
            <CompactButton type="button" variant="primary" size="sm" onClick={handleInsertImage}>
              {t.utilities.editor.imageInsert}
            </CompactButton>
          </div>
        }
      >
        <div className="space-y-3">
          <TextInput
            label={t.utilities.editor.imageUrlLabel}
            value={imageUrl.startsWith('data:image/') ? '[Embedded local image]' : imageUrl}
            onChange={(e) => {
              setImageUrl(e.target.value);
              setImageError('');
            }}
            placeholder={t.utilities.editor.imageUrlPlaceholder}
            error={imageError}
            maxLength={2048}
          />

          <div className="space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
              {t.utilities.editor.imageUploadLabel}
            </span>
            <label className="btn-glass h-8 px-3 cursor-pointer w-fit">
              <Upload className="h-3.5 w-3.5" />
              <span>{t.utilities.editor.importBtn}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleLocalImageUpload(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <TextInput
            label={t.utilities.editor.imageAltLabel}
            value={imageAlt}
            onChange={(e) => setImageAlt(e.target.value)}
            maxLength={200}
          />
        </div>
      </Modal>
    </div>
  );
}
