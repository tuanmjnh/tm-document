'use client';

import { useMemo, useState } from 'react';
import { FileCheck2, Keyboard, Search, ShieldCheck, Sparkles, Type } from 'lucide-react';
import { Modal } from '@/components/ui/Overlays';
import { TextInput } from '@/components/ui/FormControls';
import { CompactButton } from '@/components/ui/BasePage';
import { useI18n } from '@/lib/i18n/I18nProvider';

export type ShortcutCategoryId = 'nd30' | 'formatting' | 'offline';

export interface VnTiptapShortcutItem {
  keys: string;
  category: ShortcutCategoryId;
  labelVi: string;
  labelEn: string;
  descVi: string;
  descEn: string;
  regulationNoteVi?: string;
  regulationNoteEn?: string;
}

export const VN_TIPTAP_SHORTCUTS: VnTiptapShortcutItem[] = [
  // 1. Decree 30/2020/ND-CP Vietnamese Official Document Formatting
  {
    keys: 'Ctrl + Shift + J',
    category: 'nd30',
    labelVi: 'Căn đều hai bên (Justify)',
    labelEn: 'Justify Paragraph',
    descVi: 'Căn đều thẳng 2 lề cho toàn bộ đoạn nội dung văn bản hành chính.',
    descEn: 'Justify body text aligned to both left and right margins.',
    regulationNoteVi: 'Phụ lục I NĐ 30/2020',
    regulationNoteEn: 'Decree 30 Appendix I',
  },
  {
    keys: 'Ctrl + Shift + E',
    category: 'nd30',
    labelVi: 'Căn giữa (Quốc hiệu, Tên loại, Kính gửi)',
    labelEn: 'Center Align (Title / Salutation)',
    descVi: 'Căn giữa Quốc hiệu, Tiêu ngữ, Tên loại văn bản và dòng Kính gửi.',
    descEn: 'Center align official headers, document titles, and salutations.',
    regulationNoteVi: 'Mục 1, 2, 5 Phụ lục I',
    regulationNoteEn: 'Appendix I §1, 2, 5',
  },
  {
    keys: 'Ctrl + Shift + R',
    category: 'nd30',
    labelVi: 'Căn phải (Địa danh, Ngày tháng, Khối ký)',
    labelEn: 'Align Right (Date & Signature)',
    descVi: 'Căn lề phải cho dòng địa danh - ngày tháng năm hoặc khối ký duyệt.',
    descEn: 'Right-align date lines and authority signature blocks.',
    regulationNoteVi: 'Mục 4, 7 Phụ lục I',
    regulationNoteEn: 'Appendix I §4, 7',
  },
  {
    keys: 'Ctrl + Shift + L',
    category: 'nd30',
    labelVi: 'Căn trái (Nơi nhận, Đề mục)',
    labelEn: 'Align Left (Recipients / Headings)',
    descVi: 'Căn lề trái cho danh sách Nơi nhận hoặc nội dung cần liệt kê.',
    descEn: 'Left-align recipient lists or structured notes.',
  },
  {
    keys: 'Ctrl + Alt + D',
    category: 'nd30',
    labelVi: 'Chèn "Điều N." tự động tăng số',
    labelEn: 'Insert Auto-Numbered "Điều N."',
    descVi: 'Tự động đếm và chèn tiêu đề Điều kế tiếp in đậm, căn đều chuẩn Quyết định/Quy chế.',
    descEn: 'Auto-increment and insert next bold Article heading.',
    regulationNoteVi: 'Chuẩn Quyết định & Quy chế',
    regulationNoteEn: 'Decisions & Regulations',
  },
  {
    keys: 'Ctrl + Alt + C',
    category: 'nd30',
    labelVi: 'Chèn dòng "Căn cứ ...;" in nghiêng',
    labelEn: 'Insert Italicized "Căn cứ ...;"',
    descVi: 'Chèn dòng căn cứ pháp lý in nghiêng, kết thúc bằng dấu chấm phẩy.',
    descEn: 'Insert italicized legal basis citation ending with semicolon.',
    regulationNoteVi: 'Khoản 2 Điều 8 NĐ 30',
    regulationNoteEn: 'Decree 30 Art. 8(2)',
  },
  {
    keys: 'Ctrl + Alt + K',
    category: 'nd30',
    labelVi: 'Chèn dòng "Kính gửi:" chuẩn Công văn',
    labelEn: 'Insert "Kính gửi:" Salutation',
    descVi: 'Chèn dòng Kính gửi căn giữa in đậm cho Công văn, Tờ trình, Báo cáo.',
    descEn: 'Insert centered bold salutation for official dispatches.',
    regulationNoteVi: 'Chuẩn Công văn / Tờ trình',
    regulationNoteEn: 'Dispatches & Proposals',
  },
  {
    keys: 'Ctrl + Alt + .',
    category: 'nd30',
    labelVi: 'Chèn ký hiệu kết thúc văn bản "./."',
    labelEn: 'Insert Official Ending Marker "./."',
    descVi: 'Chèn ký hiệu "./." ở cuối đoạn cuối cùng báo hiệu hết phần nội dung.',
    descEn: 'Append official Vietnamese document closing marker "./.".',
    regulationNoteVi: 'Bắt buộc cuối nội dung NĐ 30',
    regulationNoteEn: 'Required closing mark',
  },
  {
    keys: 'Ctrl + Shift + 1',
    category: 'nd30',
    labelVi: 'Mục lớn / Phần / Chương (H2)',
    labelEn: 'Major Section / Part (H2)',
    descVi: 'Định dạng tiêu đề mục lớn (VD: I. SỰ CẦN THIẾT, PHẦN I, CHƯƠNG I).',
    descEn: 'Format major section heading (e.g. I. OVERVIEW).',
  },
  {
    keys: 'Ctrl + Shift + 2',
    category: 'nd30',
    labelVi: 'Tiểu mục / Khoản cấp 2 (H3)',
    labelEn: 'Sub-Section Heading (H3)',
    descVi: 'Định dạng tiêu đề tiểu mục in đậm (VD: 1. Phạm vi áp dụng).',
    descEn: 'Format bold sub-section heading.',
  },
  {
    keys: 'Ctrl + Alt + T',
    category: 'nd30',
    labelVi: 'Chèn bảng biểu hành chính 3×3',
    labelEn: 'Insert 3×3 Official Table',
    descVi: 'Tạo bảng biểu chuẩn có hàng tiêu đề để lập tiến độ, phân công, phụ lục.',
    descEn: 'Insert a 3×3 structured table with header row.',
  },

  // 2. Standard Rich Text Formatting
  {
    keys: 'Ctrl + B',
    category: 'formatting',
    labelVi: 'In đậm (Bold)',
    labelEn: 'Bold',
    descVi: 'In đậm tên cơ quan, tiêu đề mục, Điều khoản hoặc nội dung nhấn mạnh.',
    descEn: 'Toggle bold text formatting.',
  },
  {
    keys: 'Ctrl + I',
    category: 'formatting',
    labelVi: 'In nghiêng (Italic)',
    labelEn: 'Italic',
    descVi: 'In nghiêng dòng Căn cứ pháp lý, địa danh - ngày tháng, ghi chú.',
    descEn: 'Toggle italic text formatting.',
  },
  {
    keys: 'Ctrl + U',
    category: 'formatting',
    labelVi: 'Gạch chân (Underline)',
    labelEn: 'Underline',
    descVi: 'Gạch chân tiêu ngữ hoặc từ khóa cần lưu ý.',
    descEn: 'Toggle underline text formatting.',
  },
  {
    keys: 'Ctrl + Shift + 8',
    category: 'formatting',
    labelVi: 'Danh sách gạch đầu dòng',
    labelEn: 'Bullet List',
    descVi: 'Tạo danh sách liệt kê các ý, nhiệm vụ hoặc nơi nhận.',
    descEn: 'Toggle bulleted list.',
  },
  {
    keys: 'Ctrl + Shift + 7',
    category: 'formatting',
    labelVi: 'Danh sách đánh số 1, 2, 3',
    labelEn: 'Numbered List',
    descVi: 'Tạo danh sách khoản mục có đánh số thứ tự tự động.',
    descEn: 'Toggle numbered list.',
  },
  {
    keys: 'Ctrl + Z / Ctrl + Shift + Z',
    category: 'formatting',
    labelVi: 'Hoàn tác / Làm lại',
    labelEn: 'Undo / Redo',
    descVi: 'Quay lại hoặc khôi phục các thao tác soạn thảo gần nhất.',
    descEn: 'Undo or redo recent editing steps.',
  },

  // 3. Offline Persistence & Workspace
  {
    keys: 'Ctrl + S',
    category: 'offline',
    labelVi: 'Lưu ngay vào IndexedDB',
    labelEn: 'Save Immediately to IndexedDB',
    descVi: 'Lưu phiên bản văn bản vào bộ nhớ cục bộ ngay lập tức (kèm tự động lưu mỗi 30 giây).',
    descEn: 'Persist document snapshot immediately (in addition to 30-second auto-save).',
  },
  {
    keys: 'Ctrl + /',
    category: 'offline',
    labelVi: 'Mở / Đóng bảng phím tắt NĐ 30',
    labelEn: 'Toggle Decree 30 Shortcuts Modal',
    descVi: 'Mở nhanh bảng tra cứu toàn bộ phím tắt định dạng khi đang soạn thảo.',
    descEn: 'Quickly open or close this shortcuts reference overlay.',
  },
];

interface VnTiptapShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const CATEGORY_META: Record<
  ShortcutCategoryId,
  {
    titleVi: string;
    titleEn: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  nd30: {
    titleVi: 'Thể thức Nghị định 30/2020/NĐ-CP',
    titleEn: 'Decree 30/2020 Official Formatting',
    icon: ShieldCheck,
  },
  formatting: {
    titleVi: 'Định dạng văn bản & Danh sách',
    titleEn: 'Text Formatting & Lists',
    icon: Type,
  },
  offline: {
    titleVi: 'Lưu trữ ngoại tuyến & Trợ giúp',
    titleEn: 'Offline Storage & Help',
    icon: FileCheck2,
  },
};

export function VnTiptapShortcutsModal({ open, onClose }: VnTiptapShortcutsModalProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | ShortcutCategoryId>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return VN_TIPTAP_SHORTCUTS.filter((item) => {
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      if (!q) return true;
      return (
        item.keys.toLowerCase().includes(q) ||
        item.labelVi.toLowerCase().includes(q) ||
        item.labelEn.toLowerCase().includes(q) ||
        item.descVi.toLowerCase().includes(q) ||
        item.descEn.toLowerCase().includes(q)
      );
    });
  }, [query, activeCategory]);

  const grouped = useMemo(() => {
    const order: ShortcutCategoryId[] = ['nd30', 'formatting', 'offline'];
    return order
      .map((cat) => ({
        category: cat,
        items: filtered.filter((i) => i.category === cat),
      }))
      .filter((g) => g.items.length > 0);
  }, [filtered]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        isEn
          ? 'Tiptap Keyboard Shortcuts — VN Decree 30/2020'
          : 'Bảng phím tắt Tiptap — Chuẩn thể thức NĐ 30/2020'
      }
      subtitle={
        isEn
          ? 'Use Cmd instead of Ctrl on macOS. Auto-save keeps your draft in IndexedDB every 30 seconds.'
          : 'Trên macOS dùng Cmd thay cho Ctrl. Hệ thống tự động lưu bản nháp vào IndexedDB mỗi 30 giây.'
      }
      maxWidthClass="max-w-2xl"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <Keyboard className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>
              {isEn ? 'Press Ctrl + / anytime to toggle' : 'Nhấn Ctrl + / bất cứ lúc nào để mở nhanh'}
            </span>
          </span>
          <CompactButton variant="primary" size="sm" onClick={onClose}>
            {isEn ? 'Done' : 'Đóng'}
          </CompactButton>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Decree 30/2020 Quick Spec Reference Banner */}
        <div className="rounded-lg border border-blue-200/80 dark:border-blue-800/60 bg-blue-50/60 dark:bg-blue-950/25 p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-blue-800 dark:text-blue-300">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>
              {isEn
                ? 'Decree 30/2020/ND-CP Formatting Baseline'
                : 'Thông số thể thức chuẩn Nghị định 30/2020/NĐ-CP'}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-[11px] text-slate-700 dark:text-slate-300">
            <p className="font-mono-tabular">
              • Khổ A4 · Lề: Trên 20 / Dưới 20 / Trái 30 / Phải 15 mm
            </p>
            <p className="font-mono-tabular">
              • Phông: Times New Roman · Cỡ 13–14pt · Giãn dòng 1.15–1.3
            </p>
            <p className="font-mono-tabular">
              • Đánh số trang: Giữa lề trên, hiển thị từ trang 2
            </p>
            <p className="font-mono-tabular">
              • Thụt đầu dòng: 10–12.7 mm · Kết thúc nội dung bằng &ldquo;./.&rdquo;
            </p>
          </div>
        </div>

        {/* Search + Category Filter */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1 min-w-0">
            <TextInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isEn ? 'Search shortcuts (e.g. Justify, Điều, Ctrl+S)...' : 'Tìm phím tắt (VD: Điều, Căn cứ, căn đều, Ctrl+S)...'
              }
              leftIcon={<Search className="h-3.5 w-3.5" />}
              showCount={false}
              maxLength={80}
            />
          </div>
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0">
            {(
              [
                { id: 'all', label: isEn ? 'All' : 'Tất cả' },
                { id: 'nd30', label: 'NĐ 30/2020' },
                { id: 'formatting', label: isEn ? 'Format' : 'Định dạng' },
                { id: 'offline', label: isEn ? 'Offline' : 'Ngoại tuyến' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`h-7 rounded-md px-2.5 text-[11px] font-normal whitespace-nowrap transition-colors ${
                  activeCategory === cat.id
                    ? 'btn-glass-primary'
                    : 'btn-glass text-slate-600 dark:text-slate-300'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Grouped Shortcut Lists */}
        {grouped.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 dark:border-white/[0.1] py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            {isEn ? 'No matching shortcuts found.' : 'Không tìm thấy phím tắt phù hợp với từ khóa.'}
          </div>
        ) : (
          <div className="space-y-4 max-h-[420px] overflow-y-auto pr-1">
            {grouped.map((group) => {
              const meta = CATEGORY_META[group.category];
              const Icon = meta.icon;
              return (
                <div key={group.category} className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                    <Icon className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>{isEn ? meta.titleEn : meta.titleVi}</span>
                  </div>
                  <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06] rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white/60 dark:bg-slate-950/40 px-3">
                    {group.items.map((sc) => (
                      <div
                        key={sc.keys}
                        className="flex items-start justify-between gap-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              {isEn ? sc.labelEn : sc.labelVi}
                            </p>
                            {(sc.regulationNoteVi || sc.regulationNoteEn) && (
                              <span className="rounded bg-blue-500/10 px-1.5 py-0.5 text-[10px] text-blue-700 dark:text-blue-300">
                                {isEn ? sc.regulationNoteEn : sc.regulationNoteVi}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                            {isEn ? sc.descEn : sc.descVi}
                          </p>
                        </div>
                        <kbd className="shrink-0 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 px-2 py-0.5 font-mono-tabular text-[11px] text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {sc.keys}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
