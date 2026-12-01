import type {NextConfig} from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  productionBrowserSourceMaps: false,
  serverExternalPackages: ['docx', 'pdf-lib', 'mammoth', 'jszip', 'tinymce', 'pdfjs-dist', 'firebase-admin'],
  experimental: {
    webpackMemoryOptimizations: true,
    cpus: 1,
    workerThreads: false,
  },
  allowedDevOrigins: [
    '*.run.app',
    '**.run.app',
    '*.googleusercontent.com',
    '**.googleusercontent.com',
    '*.usercontent.goog',
    '**.usercontent.goog',
    '*.aistudio.google.com',
    '**.aistudio.google.com',
    'aistudio.google.com',
    'localhost',
    '127.0.0.1',
  ],
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  // Allow access to remote image placeholder.
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**', // This allows any path under the hostname
      },
    ],
  },
  // FreeLLMAPI chỉ cho CORS đúng origin dashboard của nó (localhost:5173), nên gọi
  // thẳng http://127.0.0.1:31415 từ trình duyệt sẽ bị chặn. Proxy qua chính origin
  // của app giữ nguyên kiến trúc browser-local mà không phải cấu hình DASHBOARD_ORIGINS.
  // Port/máy chủ đổi được qua FREELLMAPI_ORIGIN (.env); catalog và bản ghi provider không đổi theo.
  async rewrites() {
    const origin = (process.env.FREELLMAPI_ORIGIN || 'http://127.0.0.1:31415').replace(/\/+$/, '');
    return [
      {
        source: '/freellmapi/:path*',
        destination: `${origin}/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value:
              "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com https://*.usercontent.goog https://*.run.app http://localhost:* http://127.0.0.1:*;",
          },
        ],
      },
    ];
  },
  webpack: (config, {dev}) => {
    if (!dev) {
      config.cache = false;
    }
    config.resolve = config.resolve || {};
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      canvas: false,
    };
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify—file watching is disabled to prevent flickering during agent edits.
    if (dev && process.env.DISABLE_HMR === 'true') {
      config.watchOptions = {
        ignored: /.*/,
      };
    }
    return config;
  },
};

export default nextConfig;
