import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'TM Document — Studio Văn Bản & Thể Thức',
    short_name: 'TM Document',
    description:
      'Studio xử lý văn bản, chuẩn hóa thể thức hành chính Việt Nam, công cụ PDF/Ảnh/Excel và AI trợ lý văn thư — hoạt động mượt mà ngoại tuyến.',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#0F172A',
    theme_color: '#0F172A',
    lang: 'vi',
    categories: ['productivity', 'utilities', 'business'],
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'Soạn thảo & Thể thức',
        short_name: 'Soạn thảo',
        description: 'Mở trình soạn thảo kiểm tra thể thức NĐ 30/2020',
        url: '/editor',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Chuyển đổi tài liệu',
        short_name: 'Chuyển đổi',
        description: 'Chuyển đổi DOCX, PDF, Markdown, HTML, Excel',
        url: '/convert',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Công cụ PDF & Ảnh',
        short_name: 'PDF & Ảnh',
        description: 'Tách ghép PDF, xóa nền và chuyển đổi icon cục bộ',
        url: '/pdf',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}
