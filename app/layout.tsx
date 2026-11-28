import type { Metadata, Viewport } from 'next';
import { Be_Vietnam_Pro, JetBrains_Mono, Lora } from 'next/font/google';
import { Toaster } from 'sonner';
import { I18nProvider } from '@/lib/i18n/I18nProvider';
import './globals.css';

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans-vi',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

const lora = Lora({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '600', '700'],
  style: ['normal', 'italic'],
  variable: '--font-lora',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F8FAFC' },
    { media: '(prefers-color-scheme: dark)', color: '#0B1120' },
  ],
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  title: 'TM Document — Studio Văn Bản, Thể Thức Việt Nam & Công Cụ Tài Liệu',
  description:
    'Studio xử lý văn bản, chuẩn hóa thể thức hành chính Việt Nam, công cụ PDF/Ảnh/Excel và AI trợ lý văn thư — hoạt động mượt mà ngoại tuyến với PWA.',
  applicationName: 'TM Document',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'TM Document',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: 'TM Document — Studio Văn Bản & Thể Thức Việt Nam',
    description:
      'Xử lý văn bản, kiểm tra thể thức NĐ 30/2020, chuyển đổi DOCX/PDF/Excel, chỉnh sửa ảnh/icon cục bộ và hỗ trợ ngoại tuyến PWA.',
    type: 'website',
    locale: 'vi_VN',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TM Document — Studio Văn Bản & Thể Thức Việt Nam',
    description:
      'Studio xử lý văn bản, thể thức Việt Nam, công cụ PDF/Ảnh và hỗ trợ ngoại tuyến tối ưu.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="vi"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${beVietnamPro.variable} ${jetbrainsMono.variable} ${lora.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#F8FAFC] text-slate-900 dark:bg-[#0B1120] dark:text-slate-100 antialiased selection:bg-blue-600/20 selection:text-blue-900 dark:selection:text-blue-200"
      >
        <I18nProvider>
          {children}
          <Toaster position="bottom-right" richColors closeButton />
        </I18nProvider>
      </body>
    </html>
  );
}
