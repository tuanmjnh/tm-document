import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  productionBrowserSourceMaps: false,
  serverExternalPackages: [
    "docx",
    "docx-preview",
    "html2canvas-pro",
    "node-forge",
    "pdf-lib",
    "mammoth",
    "jszip",
    "tinymce",
    "pdfjs-dist",
    "firebase-admin",
    "mongoose",
  ],
  onDemandEntries: {
    maxInactiveAge: 120 * 1000,
    pagesBufferLength: 4,
  },
  outputFileTracingIncludes: {
    "/api/pdf-worker": ["./node_modules/pdfjs-dist/build/pdf.worker.min.mjs"],
    "/api/tinymce/[...path]": ["./node_modules/tinymce/**/*"],
    "/api/v1/icons": ["./node_modules/lucide-react/dist/esm/icons/**/*"],
    "/guide": ["./docs/guide/**/*"],
    "/guide/[slug]": ["./docs/guide/**/*"],
    "/privacy": ["./docs/legal/**/*"],
    "/terms": ["./docs/legal/**/*"],
  },
  experimental: {
    webpackMemoryOptimizations: true,
    optimizePackageImports: ["lucide-react", "motion"],
    cpus: 1,
    workerThreads: false,
  },
  allowedDevOrigins: [
    "*.run.app",
    "**.run.app",
    "*.googleusercontent.com",
    "**.googleusercontent.com",
    "*.usercontent.goog",
    "**.usercontent.goog",
    "*.aistudio.google.com",
    "**.aistudio.google.com",
    "aistudio.google.com",
    "localhost",
    "127.0.0.1",
  ],
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  // Allow access to remote image placeholder & Google avatars.
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "picsum.photos",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
        port: "",
        pathname: "/**",
      },
    ],
  },
  // FreeLLMAPI chỉ cho CORS đúng origin dashboard của nó (localhost:5173), nên gọi
  // thẳng http://127.0.0.1:31415 từ trình duyệt sẽ bị chặn. Proxy qua chính origin
  // của app giữ nguyên kiến trúc browser-local mà không phải cấu hình DASHBOARD_ORIGINS.
  // Trên Vercel/Netlify/Cloudflare chỉ bật rewrite khi khai báo FREELLMAPI_ORIGIN tường minh.
  async rewrites() {
    const rawOrigin = process.env.FREELLMAPI_ORIGIN?.trim() || "";
    const isCloudBuild = Boolean(
      process.env.VERCEL ||
      process.env.NETLIFY ||
      process.env.CF_PAGES ||
      process.env.CLOUDFLARE_WORKERS ||
      process.env.OPEN_NEXT_BUILD,
    );

    let normalizedOrigin = "";
    if (rawOrigin) {
      if (/^\d+$/.test(rawOrigin)) {
        normalizedOrigin = `http://127.0.0.1:${rawOrigin}`;
      } else if (/^https?:\/\//i.test(rawOrigin)) {
        normalizedOrigin = rawOrigin;
      } else if (/^[a-zA-Z0-9.-]+(:\d+)?(\/.*)?$/.test(rawOrigin)) {
        normalizedOrigin = `http://${rawOrigin}`;
      }
    } else if (!isCloudBuild) {
      normalizedOrigin = "http://127.0.0.1:31415";
    }

    normalizedOrigin = normalizedOrigin.replace(/\/+$/, "");
    if (!normalizedOrigin || !/^https?:\/\//i.test(normalizedOrigin)) {
      return [];
    }

    return [
      {
        source: "/freellmapi/:path*",
        destination: `${normalizedOrigin}/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com https://*.usercontent.goog https://*.run.app http://localhost:* http://127.0.0.1:*;",
          },
          {
            key: "Permissions-Policy",
            value: "usb=(self)",
          },
        ],
      },
    ];
  },
  webpack: (config, { dev }) => {
    config.cache = false;
    if (dev) {
      config.devtool = false;
    }
    config.resolve = config.resolve || {};
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      canvas: false,
    };
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify—file watching is disabled to prevent flickering during agent edits.
    if (dev && process.env.DISABLE_HMR === "true") {
      config.watchOptions = {
        ignored: /.*/,
      };
    }
    return config;
  },
};

export default nextConfig;
