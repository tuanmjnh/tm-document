'use client';

import { useEffect, useState } from 'react';
import { Editor } from '@tinymce/tinymce-react';
import { Loader2 } from 'lucide-react';
import { useI18n } from '@/lib/i18n/I18nProvider';

export interface TinyMceRichEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}

export function TinyMceRichEditor({ value, onChange, placeholder }: TinyMceRichEditorProps) {
  const { t } = useI18n();
  const [isDark, setIsDark] = useState(false);
  const [editorReady, setEditorReady] = useState(false);

  // Sync TinyMCE skin automatically with document dark class
  useEffect(() => {
    const syncTheme = () => {
      const dark = document.documentElement.classList.contains('dark');
      setIsDark(dark);
    };

    const timer = window.setTimeout(syncTheme, 0);
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  return (
    <div className="relative min-h-[440px] rounded-md overflow-hidden">
      {!editorReady && (
        <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-slate-950/85 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
          <span>{t.utilities.editor.loadingTinymce}</span>
        </div>
      )}

      <Editor
        key={isDark ? 'tinymce-dark' : 'tinymce-light'}
        tinymceScriptSrc="/api/tinymce/tinymce.min.js"
        licenseKey="gpl"
        value={value}
        onInit={() => setEditorReady(true)}
        onEditorChange={(nextHtml) => onChange(nextHtml)}
        init={{
          height: 460,
          menubar: 'file edit view insert format tools table',
          promotion: false,
          branding: false,
          skin: isDark ? 'oxide-dark' : 'oxide',
          content_css: isDark ? 'dark' : 'default',
          placeholder: placeholder || t.utilities.editor.placeholder,
          allow_script_urls: false,
          convert_urls: false,
          plugins: [
            'advlist',
            'autolink',
            'lists',
            'link',
            'image',
            'charmap',
            'preview',
            'anchor',
            'searchreplace',
            'visualblocks',
            'code',
            'codesample',
            'fullscreen',
            'insertdatetime',
            'media',
            'table',
            'wordcount',
            'quickbars',
          ],
          toolbar:
            'undo redo | blocks fontfamily fontsize | bold italic underline strikethrough | forecolor backcolor | alignleft aligncenter alignright alignjustify | bullist numlist outdent indent | link image table codesample | removeformat code fullscreen',
          content_style:
            'body { font-family: "Be Vietnam Pro", system-ui, -apple-system, sans-serif; font-size: 14px; line-height: 1.65; } table { border-collapse: collapse; width: 100%; } td, th { border: 1px solid #cbd5e1; padding: 6px 10px; }',
          file_picker_types: 'image',
          file_picker_callback: (callback, _val, meta) => {
            if (meta.filetype !== 'image') return;
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'image/png,image/jpeg,image/webp,image/gif';
            input.onchange = () => {
              const file = input.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string') {
                  callback(reader.result, { alt: file.name.replace(/\.[^.]+$/, '') });
                }
              };
              reader.readAsDataURL(file);
            };
            input.click();
          },
        }}
      />
    </div>
  );
}
