'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  LayoutGrid,
  FileText,
  FileSpreadsheet,
  FileDiff,
  Table2,
  ArrowRightLeft,
  Scissors,
  Image as ImageIcon,
  Wrench,
  FolderArchive,
  ShieldCheck,
  Settings,
  Archive,
  HardDrive,
  Search,
  Sun,
  Moon,
  BookOpen,
  CornerDownLeft,
  LogIn,
  LogOut,
  UserRound,
  Scale,
  LayoutPanelLeft,
  PanelLeftClose,
  PanelLeftDashed,
  Maximize2,
  Minimize2,
  Pin,
  Workflow,
  ScanText,
  SpellCheck2,
  FileSignature,
  Eye,
  SlidersHorizontal,
  GitBranch,
  Briefcase,
  Inbox,
  type LucideIcon,
} from 'lucide-react';
import {
  listDocumentTemplates,
  type StoredDoc,
} from '@/lib/cache/offline-db';
import type { DocumentTemplateRecord } from '@/shared/templates/template-engine';
import type { SidebarMode, ThemePreference } from '@/components/studio/QuickSettingsSlideover';
import { useI18n } from '@/lib/i18n/I18nProvider';

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  docs: StoredDoc[];
  themePref: ThemePreference;
  onChangeTheme: (pref: ThemePreference) => void;
  sidebarMode?: SidebarMode;
  onChangeSidebarMode?: (mode: SidebarMode) => void;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
  authUser?: {
    displayName?: string | null;
    email?: string | null;
  } | null;
  mongoConnected?: boolean;
  isOnline?: boolean;
  signingIn?: boolean;
  onSignIn?: () => void;
  onSignOut?: () => void;
  onNavigate: (view: string, opts?: { docId?: string; subTab?: string }) => void;
  onOpenExternalPath: (path: string) => void;
}

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  subtitle?: string;
  keywords: string;
  icon: LucideIcon;
  onSelect: () => void;
}

function normalizeSearch(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

export function CommandPalette({
  open,
  onOpenChange,
  docs,
  themePref,
  onChangeTheme,
  sidebarMode = 'expanded',
  onChangeSidebarMode,
  focusMode = false,
  onToggleFocusMode,
  authUser = null,
  mongoConnected = false,
  isOnline = true,
  signingIn = false,
  onSignIn,
  onSignOut,
  onNavigate,
  onOpenExternalPath,
}: CommandPaletteProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [templates, setTemplates] = useState<DocumentTemplateRecord[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  // Lazy load templates & reset query when palette opens
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    Promise.resolve()
      .then(async () => {
        if (cancelled) return;
        setQuery('');
        setSelectedIndex(0);
        const list = await listDocumentTemplates().catch(() => []);
        if (!cancelled) setTemplates(list);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const { allItems, defaultItems } = useMemo(() => {
    const closeAnd = (fn: () => void) => () => {
      onOpenChange(false);
      fn();
    };

    const routeGroup = isEn ? 'Workspace & Tools' : 'Phân hệ & Công cụ';
    const routes: PaletteItem[] = [
      {
        id: 'nav-dashboard',
        group: routeGroup,
        label: isEn ? 'Dashboard Overview' : 'Tổng quan hệ thống',
        subtitle: '/',
        keywords: 'dashboard tong quan home trang chu',
        icon: LayoutGrid,
        onSelect: closeAnd(() => onNavigate('dashboard')),
      },
      {
        id: 'nav-editor',
        group: routeGroup,
        label: isEn ? 'Document Editor & VN Official Style' : 'Soạn thảo & Thể thức NĐ 30/2020',
        subtitle: '/editor',
        keywords: 'editor soan thao van ban the thuc nd30 word',
        icon: FileText,
        onSelect: closeAnd(() => onNavigate('editor')),
      },
      {
        id: 'nav-viewer',
        group: routeGroup,
        label: isEn
          ? 'Direct File Viewer, Editor & PDF Digital Signer'
          : 'Xem & Sửa trực tiếp / Ký số PDF (USB Token & .p12)',
        subtitle: '/viewer',
        keywords:
          'viewer xem sua truc tiep ky so usb token p12 pfx pdf word docx excel xlsx csv markdown html json xml anh',
        icon: Eye,
        onSelect: closeAnd(() => onNavigate('viewer')),
      },
      {
        id: 'nav-contracts',
        group: routeGroup,
        label: isEn
          ? 'Contract Studio (Multi-Doc Bundles & ZIP)'
          : 'Bộ Hợp đồng & Chứng từ tự động (Contract Studio)',
        subtitle: '/contracts',
        keywords:
          'contract hop dong kinh te bien ban thuong thao nghiem thu thanh ly mau 08a zip dich vu thi cong tu van lao dong thue van phong',
        icon: FileSignature,
        onSelect: closeAnd(() => onNavigate('contracts')),
      },
      {
        id: 'nav-bidding',
        group: routeGroup,
        label: isEn
          ? 'Bidding Tracker (Law 22/2023 & e-GP Workflow)'
          : 'Quản lý Đấu thầu (Luật 22/2023 & Quy trình e-GP)',
        subtitle: '/bidding',
        keywords:
          'bidding dau thau e-gp e-hsmt e-hsdt khlcnt chu dau tu nha thau chi dinh thau kqlcnt',
        icon: GitBranch,
        onSelect: closeAnd(() => onNavigate('bidding')),
      },
      {
        id: 'nav-capacity',
        group: routeGroup,
        label: isEn
          ? 'Contractor Capacity Dossier (E-HSDT)'
          : 'Hồ sơ Năng lực Nhà thầu (HĐ tương tự, Nhân sự, Tài chính)',
        subtitle: '/capacity',
        keywords:
          'capacity ho so nang luc nha thau hop dong tuong tu nhan su chung chi tai chinh tin dung e-hsdt',
        icon: Briefcase,
        onSelect: closeAnd(() => onNavigate('capacity')),
      },
      {
        id: 'nav-dispatch',
        group: routeGroup,
        label: isEn
          ? 'Incoming & Outgoing Dispatch Register'
          : 'Sổ Công văn Đến / Đi (Cấp số NĐ 30 & SLA)',
        subtitle: '/dispatch',
        keywords:
          'dispatch cong van den cong van di so van ban nghi dinh 30 han tra loi sla',
        icon: Inbox,
        onSelect: closeAnd(() => onNavigate('dispatch')),
      },
      {
        id: 'nav-templates',
        group: routeGroup,
        label: isEn ? 'Word & Excel Template Manager' : 'Kho mẫu Template Word & Excel',
        subtitle: '/templates',
        keywords: 'template mau word excel docx xlsx mail merge tron hang loat',
        icon: FileSpreadsheet,
        onSelect: closeAnd(() => onNavigate('templates')),
      },
      {
        id: 'nav-compare',
        group: routeGroup,
        label: isEn ? 'Document Diff & Comparison' : 'So sánh & Đối chiếu văn bản (Diff)',
        subtitle: '/compare',
        keywords: 'compare diff so sanh doi chieu hop dong phien ban',
        icon: FileDiff,
        onSelect: closeAnd(() => onNavigate('compare')),
      },
      {
        id: 'nav-excel',
        group: routeGroup,
        label: isEn ? 'Excel Merger & VN Data Cleaner' : 'Gộp file Excel & Chuẩn hóa dữ liệu VN',
        subtitle: '/excel',
        keywords: 'excel csv merge gop bang tinh chuan hoa sdt ngay tien te loc trung',
        icon: Table2,
        onSelect: closeAnd(() => onNavigate('excel')),
      },
      {
        id: 'nav-convert',
        group: routeGroup,
        label: isEn ? 'Document Converter' : 'Chuyển đổi tài liệu đa định dạng',
        subtitle: '/convert',
        keywords: 'convert chuyen doi docx pdf markdown html csv json xml',
        icon: ArrowRightLeft,
        onSelect: closeAnd(() => onNavigate('convert', { subTab: 'convert' })),
      },
      {
        id: 'nav-workflow',
        group: routeGroup,
        label: isEn ? 'Batch Workflow Automation Pipeline' : 'Chuỗi tự động hóa xử lý hàng loạt',
        subtitle: '/convert?tab=workflow',
        keywords: 'workflow pipeline batch chuoi tu dong hoa hang loat gop pdf zip watermark nd30',
        icon: Workflow,
        onSelect: closeAnd(() => onNavigate('convert', { subTab: 'workflow' })),
      },
      {
        id: 'nav-ocr-excel',
        group: routeGroup,
        label: isEn ? 'OCR Scan → Editable Excel Table (AI)' : 'OCR Ảnh / PDF Scan → Bảng tính Excel AI',
        subtitle: '/convert?tab=ocr-excel',
        keywords: 'ocr scan anh pdf bang excel csv hoa don bang gia trich xuat vision ai',
        icon: ScanText,
        onSelect: closeAnd(() => onNavigate('convert', { subTab: 'ocr-excel' })),
      },
      {
        id: 'nav-pdf',
        group: routeGroup,
        label: isEn ? 'PDF Studio (Merge, Split, Sign, Stamp & QR)' : 'Công cụ PDF (Ghép, Tách, Ký tên, Đóng dấu & QR)',
        subtitle: '/pdf',
        keywords: 'pdf merge split rotate sign stamp qr ky ten dong dau moc do',
        icon: Scissors,
        onSelect: closeAnd(() => onNavigate('pdf')),
      },
      {
        id: 'nav-image',
        group: routeGroup,
        label: isEn ? 'Image Studio & Background Removal' : 'Studio Ảnh & Tách nền cục bộ',
        subtitle: '/image',
        keywords: 'image anh tach nen icon ico icns webp png',
        icon: ImageIcon,
        onSelect: closeAnd(() => onNavigate('image')),
      },
      {
        id: 'nav-utilities',
        group: routeGroup,
        label: isEn ? 'Extended Utilities (Text, Hash, JWT, Icons)' : 'Tiện ích mở rộng (Văn bản, Hash, JWT, Icon)',
        subtitle: '/utilities',
        keywords: 'utilities tien ich hash jwt base64 uuid random icon tiptap tinymce',
        icon: Wrench,
        onSelect: closeAnd(() => onNavigate('utilities')),
      },
      {
        id: 'nav-spellcheck',
        group: routeGroup,
        label: isEn ? 'Visual Spellcheck & Proofreader (VI / EN)' : 'Soát & Sửa lỗi chính tả trực quan (VI / EN)',
        subtitle: '/utilities?tab=spellcheck',
        keywords: 'spellcheck spell grammar chinh ta soat loi sua loi tieng viet tieng anh proofread',
        icon: SpellCheck2,
        onSelect: closeAnd(() => onNavigate('utilities', { subTab: 'spellcheck' })),
      },
      {
        id: 'nav-library',
        group: routeGroup,
        label: isEn ? 'Library & Activity Logs' : 'Thư viện tệp & Nhật ký xử lý',
        subtitle: '/library',
        keywords: 'library thu vien tep nhat ky jobs',
        icon: FolderArchive,
        onSelect: closeAnd(() => onNavigate('library')),
      },
      {
        id: 'nav-profiles',
        group: routeGroup,
        label: isEn ? 'VN Official Style Profiles' : 'Bộ quy chuẩn thể thức Việt Nam',
        subtitle: '/profiles',
        keywords: 'profiles quy chuan nd30 the thuc',
        icon: ShieldCheck,
        onSelect: closeAnd(() => onNavigate('profiles')),
      },
      {
        id: 'nav-backup',
        group: routeGroup,
        label: isEn ? 'Backup, Restore & Google Account' : 'Sao lưu đám mây & Tài khoản Google',
        subtitle: '/settings?tab=backup',
        keywords: 'backup sao luu khoi phuc cloud google account dong bo',
        icon: Archive,
        onSelect: closeAnd(() => onNavigate('settings', { subTab: 'backup' })),
      },
      {
        id: 'nav-pwa',
        group: routeGroup,
        label: isEn ? 'Offline Mode & PWA Cache' : 'Chế độ ngoại tuyến & Bộ nhớ PWA',
        subtitle: '/settings?tab=pwa',
        keywords: 'offline pwa cache ngoai tuyen cai dat',
        icon: HardDrive,
        onSelect: closeAnd(() => onNavigate('settings', { subTab: 'pwa' })),
      },
      {
        id: 'nav-settings-general',
        group: routeGroup,
        label: isEn ? 'General Settings: Date Format & Currency' : 'Cài đặt chung: Định dạng Ngày & Tiền tệ',
        subtitle: '/settings?tab=general',
        keywords: 'general settings cai dat chung ngay thang dd/mm/yyyy tien te vnd usd',
        icon: SlidersHorizontal,
        onSelect: closeAnd(() => onNavigate('settings', { subTab: 'general' })),
      },
      {
        id: 'nav-settings',
        group: routeGroup,
        label: isEn ? 'AI Providers & Storage Settings' : 'Cài đặt AI Provider & Lưu trữ',
        subtitle: '/settings?tab=ai',
        keywords: 'settings cai dat ai gemini ollama storage',
        icon: Settings,
        onSelect: closeAnd(() => onNavigate('settings', { subTab: 'ai' })),
      },
      {
        id: 'nav-guide',
        group: routeGroup,
        label: isEn ? 'User Guide & Documentation' : 'Hướng dẫn sử dụng chi tiết',
        subtitle: '/guide',
        keywords: 'guide huong dan docs help',
        icon: BookOpen,
        onSelect: closeAnd(() => onOpenExternalPath('/guide')),
      },
      {
        id: 'nav-guide-bidding',
        group: routeGroup,
        label: isEn ? 'Bidding Management Guide (Law 22/2023)' : 'Hướng dẫn Quản lý Đấu thầu (Luật 22/2023)',
        subtitle: '/guide/07-bidding-tracker',
        keywords: 'guide huong dan dau thau bidding e-gp e-tbmt e-hsdt bao lanh sla',
        icon: BookOpen,
        onSelect: closeAnd(() => onOpenExternalPath('/guide/07-bidding-tracker')),
      },
      {
        id: 'nav-guide-capacity-dispatch',
        group: routeGroup,
        label: isEn
          ? 'Capacity, Dispatch & Bid Price Guide'
          : 'Hướng dẫn Hồ sơ Năng lực, Công văn & Đối chiếu Giá thầu',
        subtitle: '/guide/08-capacity-and-dispatch',
        keywords: 'guide huong dan nang luc cong van doi chieu gia e-hsmt e-hsdt giai ngan',
        icon: BookOpen,
        onSelect: closeAnd(() => onOpenExternalPath('/guide/08-capacity-and-dispatch')),
      },
    ];

    const accountLegalGroup = isEn ? 'Account & Legal' : 'Tài khoản & Pháp lý';
    const accountLegalItems: PaletteItem[] = [
      authUser
        ? {
            id: 'acct-status-signed-in',
            group: accountLegalGroup,
            label: authUser.displayName || authUser.email || (isEn ? 'Google Account' : 'Tài khoản Google'),
            subtitle:
              authUser.email ||
              (mongoConnected
                ? isEn
                  ? 'Cloud synced'
                  : 'Đã đồng bộ Cloud'
                : isEn
                ? 'Signed in'
                : 'Đã đăng nhập'),
            keywords: `account tai khoan google dang nhap profile user ${authUser.displayName || ''} ${authUser.email || ''}`,
            icon: UserRound,
            onSelect: closeAnd(() => onNavigate('settings', { subTab: 'backup' })),
          }
        : {
            id: 'acct-status-local',
            group: accountLegalGroup,
            label: isEn ? 'Local Mode · Storage & Account' : 'Chế độ cục bộ · Sao lưu & Tài khoản',
            subtitle: 'IndexedDB',
            keywords: 'local mode che do cuc bo tai khoan account indexeddb sao luu',
            icon: HardDrive,
            onSelect: closeAnd(() => onNavigate('settings', { subTab: 'backup' })),
          },
      ...(authUser && onSignOut
        ? [
            {
              id: 'acct-sign-out',
              group: accountLegalGroup,
              label: isEn ? 'Sign out of Google Account' : 'Đăng xuất tài khoản Google',
              subtitle: isEn ? 'Account' : 'Tài khoản',
              keywords: 'sign out logout dang xuat thoat tai khoan google',
              icon: LogOut,
              onSelect: closeAnd(() => onSignOut()),
            } satisfies PaletteItem,
          ]
        : !authUser && onSignIn
        ? [
            {
              id: 'acct-sign-in',
              group: accountLegalGroup,
              label: signingIn
                ? isEn
                  ? 'Signing in with Google...'
                  : 'Đang đăng nhập Google...'
                : isEn
                ? 'Sign in with Google (Cloud Backup)'
                : 'Đăng nhập Google (Sao lưu đám mây)',
              subtitle: !isOnline ? (isEn ? 'Offline' : 'Ngoại tuyến') : 'Google',
              keywords: 'sign in login dang nhap google account cloud backup dong bo',
              icon: LogIn,
              onSelect: closeAnd(() => {
                if (!signingIn && isOnline) onSignIn();
              }),
            } satisfies PaletteItem,
          ]
        : []),
      {
        id: 'nav-privacy',
        group: accountLegalGroup,
        label: isEn ? 'Privacy Policy' : 'Chính sách bảo mật',
        subtitle: '/privacy',
        keywords: 'privacy bao mat chinh sach quyen rieng tu du lieu phap ly',
        icon: ShieldCheck,
        onSelect: closeAnd(() => onOpenExternalPath('/privacy')),
      },
      {
        id: 'nav-terms',
        group: accountLegalGroup,
        label: isEn ? 'Terms of Service' : 'Điều khoản sử dụng',
        subtitle: '/terms',
        keywords: 'terms dieu khoan su dung quy dinh phap ly legal',
        icon: Scale,
        onSelect: closeAnd(() => onOpenExternalPath('/terms')),
      },
    ];

    const docGroup = isEn ? 'Saved Documents' : 'Văn bản đã lưu';
    const docItems: PaletteItem[] = docs.slice(0, 16).map((d) => {
      const docType = d.model?.meta?.docType || 'DocModel';
      const tagList = (d.tags || []).map((tg) => `#${tg}`).join(' ');
      return {
        id: `doc-${d.id}`,
        group: docGroup,
        label: d.title || (isEn ? 'Untitled Document' : 'Văn bản chưa đặt tên'),
        subtitle: [
          d.pinned ? (isEn ? 'Pinned' : 'Đã ghim') : null,
          `${docType} • v${d.version}`,
          tagList || null,
        ]
          .filter(Boolean)
          .join(' · '),
        keywords: `doc van ban ${d.title} ${docType} ${d.pinned ? 'ghim pin favorite' : ''} ${tagList} ${(d.tags || []).join(' ')}`,
        icon: d.pinned ? Pin : FileText,
        onSelect: closeAnd(() => onNavigate('editor', { docId: d.id })),
      };
    });

    const tplGroup = isEn ? 'Word & Excel Templates' : 'Mẫu Word & Excel';
    const tplItems: PaletteItem[] = templates.slice(0, 12).map((tpl) => ({
      id: `tpl-${tpl.id}`,
      group: tplGroup,
      label: tpl.name,
      subtitle: `${tpl.kind.toUpperCase()} • ${tpl.variables.length} ${isEn ? 'vars' : 'biến'}`,
      keywords: `template mau ${tpl.name} ${tpl.fileName} ${tpl.kind}`,
      icon: FileSpreadsheet,
      onSelect: closeAnd(() => onNavigate('templates')),
    }));

    const actionGroup = isEn ? 'Quick Actions' : 'Thao tác nhanh';
    const sidebarActions: PaletteItem[] = onChangeSidebarMode
      ? [
          ...(sidebarMode !== 'expanded'
            ? [
                {
                  id: 'act-sidebar-expanded',
                  group: actionGroup,
                  label: isEn ? 'Show Full Sidebar Menu' : 'Mở rộng thanh menu bên (Đầy đủ)',
                  subtitle: 'Ctrl+\\',
                  keywords: 'sidebar menu ben mo rong hien thi day du expanded show',
                  icon: LayoutPanelLeft,
                  onSelect: closeAnd(() => onChangeSidebarMode('expanded')),
                } satisfies PaletteItem,
              ]
            : []),
          ...(sidebarMode !== 'rail'
            ? [
                {
                  id: 'act-sidebar-rail',
                  group: actionGroup,
                  label: isEn ? 'Collapse Sidebar to Icon Rail' : 'Thu nhỏ thanh menu bên (Chỉ icon)',
                  subtitle: 'Ctrl+\\',
                  keywords: 'sidebar menu ben thu nho icon rail collapse compact',
                  icon: PanelLeftClose,
                  onSelect: closeAnd(() => onChangeSidebarMode('rail')),
                } satisfies PaletteItem,
              ]
            : []),
          ...(sidebarMode !== 'hidden'
            ? [
                {
                  id: 'act-sidebar-hidden',
                  group: actionGroup,
                  label: isEn ? 'Hide Sidebar Menu Completely' : 'Ẩn hẳn thanh menu bên',
                  subtitle: 'Ctrl+\\',
                  keywords: 'sidebar menu ben an han hidden hide focus toan man hinh',
                  icon: PanelLeftDashed,
                  onSelect: closeAnd(() => onChangeSidebarMode('hidden')),
                } satisfies PaletteItem,
              ]
            : []),
        ]
      : [];

    const actions: PaletteItem[] = [
      ...(onToggleFocusMode
        ? [
            {
              id: 'act-focus-mode',
              group: actionGroup,
              label: focusMode
                ? isEn
                  ? 'Exit Focus / Zen Mode'
                  : 'Thoát chế độ Tập trung (Zen Mode)'
                : isEn
                ? 'Enter Focus / Zen Mode'
                : 'Bật chế độ Tập trung (Ẩn thanh menu & header)',
              subtitle: 'Alt+Z',
              keywords: 'focus zen mode tap trung toan man hinh an header sidebar fullscreen',
              icon: focusMode ? Minimize2 : Maximize2,
              onSelect: closeAnd(() => onToggleFocusMode()),
            } satisfies PaletteItem,
          ]
        : []),
      {
        id: 'act-theme-toggle',
        group: actionGroup,
        label:
          themePref === 'dark'
            ? isEn
              ? 'Switch to Light Theme'
              : 'Chuyển sang giao diện Sáng (Light)'
            : isEn
            ? 'Switch to Dark Theme'
            : 'Chuyển sang giao diện Tối (Dark)',
        subtitle: isEn ? 'Appearance' : 'Giao diện',
        keywords: 'theme dark light giao dien sang toi',
        icon: themePref === 'dark' ? Sun : Moon,
        onSelect: closeAnd(() => onChangeTheme(themePref === 'dark' ? 'light' : 'dark')),
      },
      ...sidebarActions,
    ];

    return {
      allItems: [...routes, ...docItems, ...tplItems, ...actions, ...accountLegalItems],
      defaultItems: [
        ...routes,
        ...actions,
        ...docItems.slice(0, 6),
        ...tplItems.slice(0, 6),
        ...accountLegalItems,
      ],
    };
  }, [
    docs,
    templates,
    isEn,
    themePref,
    sidebarMode,
    focusMode,
    authUser,
    mongoConnected,
    isOnline,
    signingIn,
    onChangeTheme,
    onChangeSidebarMode,
    onToggleFocusMode,
    onSignIn,
    onSignOut,
    onNavigate,
    onOpenExternalPath,
    onOpenChange,
  ]);

  const filteredItems = useMemo(() => {
    const q = normalizeSearch(query);
    if (!q) return defaultItems;
    const terms = q.split(/\s+/).filter(Boolean);
    return allItems
      .filter((item) => {
        const hay = normalizeSearch(`${item.label} ${item.subtitle || ''} ${item.keywords}`);
        return terms.every((term) => hay.includes(term));
      })
      .slice(0, 28);
  }, [allItems, defaultItems, query]);

  const safeIndex = Math.min(selectedIndex, Math.max(0, filteredItems.length - 1));

  // Group filtered items while preserving global flat index
  const grouped = useMemo(() => {
    const map = new Map<string, Array<{ item: PaletteItem; flatIdx: number }>>();
    filteredItems.forEach((item, flatIdx) => {
      const list = map.get(item.group) || [];
      list.push({ item, flatIdx });
      map.set(item.group, list);
    });
    return Array.from(map.entries());
  }, [filteredItems]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        filteredItems.length > 0 ? (prev + 1) % filteredItems.length : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        filteredItems.length > 0 ? (prev - 1 + filteredItems.length) % filteredItems.length : 0
      );
    } else if (e.key === 'Enter' && filteredItems[safeIndex]) {
      e.preventDefault();
      filteredItems[safeIndex].onSelect();
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            inputRef.current?.focus();
          }}
          className="fixed left-1/2 top-[14%] z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 shadow-2xl backdrop-blur-xl overflow-hidden focus:outline-none"
        >
          <Dialog.Title className="sr-only">
            {isEn ? 'Quick Command Palette' : 'Tìm kiếm & Điều hướng nhanh'}
          </Dialog.Title>

          {/* Search Input Header */}
          <div className="flex items-center gap-2.5 border-b border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5">
            <Search className="h-4 w-4 text-slate-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedIndex(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder={
                isEn
                  ? 'Jump to tools, documents, Word/Excel templates, or actions...'
                  : 'Tìm nhanh công cụ, văn bản, mẫu Word/Excel hoặc thao tác...'
              }
              className="w-full bg-transparent text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />
            <kbd className="hidden sm:inline-flex items-center rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 px-1.5 py-0.5 text-[10px] font-mono-tabular text-slate-500">
              ESC
            </kbd>
          </div>

          {/* Results */}
          <div className="max-h-[60vh] overflow-y-auto p-2 space-y-2.5">
            {grouped.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? `No matches found for "${query}".`
                  : `Không tìm thấy kết quả phù hợp với "${query}".`}
              </div>
            ) : (
              grouped.map(([groupName, entries]) => (
                <div key={groupName} className="space-y-0.5">
                  <p className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {groupName}
                  </p>
                  {entries.map(({ item, flatIdx }) => {
                    const Icon = item.icon;
                    const active = flatIdx === safeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setSelectedIndex(flatIdx)}
                        onClick={item.onSelect}
                        className={`flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-xs font-normal transition-colors ${
                          active
                            ? 'bg-blue-600/12 dark:bg-blue-500/20 text-blue-700 dark:text-blue-200'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`h-3.5 w-3.5 shrink-0 ${
                              active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {item.subtitle && (
                            <span className="text-[11px] font-mono-tabular text-slate-400 dark:text-slate-500">
                              {item.subtitle}
                            </span>
                          )}
                          {active && (
                            <CornerDownLeft className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          {/* Footer Hints */}
          <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 px-3.5 py-2 text-[11px] text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-3">
              <span>↑↓ {isEn ? 'Navigate' : 'Di chuyển'}</span>
              <span>↵ {isEn ? 'Open' : 'Mở ngay'}</span>
            </div>
            <span className="font-mono-tabular">Ctrl + K</span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
