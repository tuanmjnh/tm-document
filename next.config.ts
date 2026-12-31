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
  // FreeLLMAPI only permits CORS from its own dashboard origin (localhost:5173), so direct browser
  // requests to http://127.0.0.1:31415 are blocked. Proxying through the app origin preserves the
  // browser-local architecture without modifying DASHBOARD_ORIGINS.
  // On Vercel/Netlify/Cloudflare, enable this rewrite only when FREELLMAPI_ORIGIN is explicitly set.
  async rewrites() {
    const rewrites: Array<{ source: string; destination: string }> = [];

    // Reverse proxy /__/auth/* keeps Firebase Auth Redirect first-party across all domains
    // (Vercel, Netlify, Cloudflare, custom domains) and bypasses Safari iOS ITP restrictions.
    const firebaseProjectId =
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ||
      process.env.FIREBASE_PROJECT_ID?.trim() ||
      "";
    if (firebaseProjectId && /^[a-z0-9-]+$/i.test(firebaseProjectId)) {
      rewrites.push({
        source: "/__/auth/:path*",
        destination: `https://${firebaseProjectId}.firebaseapp.com/__/auth/:path*`,
      });
    }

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
    if (normalizedOrigin && /^https?:\/\//i.test(normalizedOrigin)) {
      rewrites.push({
        source: "/freellmapi/:path*",
        destination: `${normalizedOrigin}/:path*`,
      });
    }

    return rewrites;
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
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin-allow-popups",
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
