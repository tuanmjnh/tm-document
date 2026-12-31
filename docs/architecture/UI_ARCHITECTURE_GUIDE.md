# UI Architecture & Multi-Deploy Standards (AI-Ready Reference)

Standardized UI, Layout, Form, Overlays, and Multi-Cloud Deploy architecture distilled from **TM Document** so AI agents and developers can apply it consistently across Next.js applications.

---

## 1. Multi-Environment Package Manager & Multi-Cloud Deploy

### 1.1 Parallel Support for `pnpm` (Local / CI) & `npm` / `bun` (Google AI Studio)
- **`.npmrc`**:
  ```ini
  shamefully-hoist=true
  strict-peer-dependencies=false
  legacy-peer-deps=true
  auto-install-peers=true
  ```
- **`pnpm-workspace.yaml`**: Explicitly declare `allowBuilds` (never leave placeholder comments like `set this to true or false`):
  ```yaml
  allowBuilds:
    '@tailwindcss/oxide': true
    esbuild: true
    protobufjs: true
    re2: true
    sharp: true
    workerd: true
  ```
- **Single Lockfile Policy (`.gitignore`)**: Keep and commit **only** `pnpm-lock.yaml`, and ignore `package-lock.json`, `bun.lock`, and `bun.lockb` (plus build folders `.next/`, `.open-next/`, `.wrangler/`, `.vercel/`, `.netlify/`, `*.tsbuildinfo`). After external tools modify `package.json`, run `pnpm install` locally and commit both `package.json` and `pnpm-lock.yaml` before pushing to CI.

### 1.2 `next.config.ts` for Google AI Studio & Multi-Deploy
- Configure `allowedDevOrigins` including `*.run.app`, `*.googleusercontent.com`, `*.usercontent.goog`, `*.aistudio.google.com`, `aistudio.google.com`, `localhost`, and `127.0.0.1`.
- Configure `headers()` with `Content-Security-Policy: frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com https://*.usercontent.goog https://*.run.app http://localhost:* http://127.0.0.1:*;`.
- **Do not** set `output: 'standalone'` in `next.config.ts`, so the app remains compatible with `next start`, Vercel, Netlify, and Cloudflare OpenNext and avoids `.pnpm` symlink issues on Windows.

### 1.3 Multi-Platform Deployment Configs
- **Netlify** (`netlify.toml`): `command = "npm run build"`, `publish = ".next"`, `NODE_VERSION`, plugin `@netlify/plugin-nextjs`.
- **Vercel** (`vercel.json`): `"framework": "nextjs"`.
- **Cloudflare Workers** (`open-next.config.ts` + `wrangler.jsonc`): Uses `@opennextjs/cloudflare` (`defineCloudflareConfig()`), `compatibility_flags: ["nodejs_compat"]`, and scripts `pages:build`, `cf-build`, `preview`, `deploy`.
- **ESLint** (`eslint.config.mjs`): Uses `globalIgnores(['.next/**', '.open-next/**', 'dist/**', 'build/**', 'node_modules/**', 'next-env.d.ts'])`.

---

## 2. Design System: Linear Flat Glassmorphism & Bento UI

### 2.1 Visual Principles (Dark & Light Mode)
- **Ultra-thin 1px borders**:
  - Light mode: `border: 1px solid rgba(15, 23, 42, 0.07)` (`border-slate-200/80`)
  - Dark mode: `border: 1px solid rgba(255, 255, 255, 0.065)` (`dark:border-white/[0.065]`)
- **Near-square corners**: Use `rounded-md` (6px) for buttons/inputs/items and `rounded-lg` (8px) for Bento cards/modals/popovers. Avoid `rounded-2xl` or `rounded-full` for cards and primary action buttons.
- **Buttons — NO bold weights**:
  - All buttons (`Button`, `CompactButton`, action `<button>`) use `font-normal` (`400`) — **never** `font-bold`, `font-semibold`, or `font-medium` — to preserve the crisp Linear-style aesthetic.
  - Standard sizes: `xs` (`h-6 px-2 text-[11px]`), `sm` (`h-7 px-2.5 text-xs`), `md` (`h-8 px-3 text-xs`), `icon` (`h-7 w-7`).
- **Standard padding & spacing**:
  - Main viewport container: `px-4 pt-4 pb-24 sm:px-6 sm:py-5 lg:px-8 lg:pb-6` (`max-w-[1600px]`).
  - `BentoCard`: `p-4 sm:p-5` (hero/primary cards may use `p-5 sm:p-6`); header with `noPadding` uses `px-4 pt-3.5 pb-2.5`.
  - Bento grid gap: `gap-3.5` or `gap-4`.
- **Glass tokens** (`app/globals.css`): `.glass-surface`, `.glass-bar`, `.glass-overlay`.
- **Flat glass button CSS classes** (`app/globals.css`): Use directly or via `Button` / `CompactButton`:
  - `.btn-glass`: Default frosted glass button, thin 1px border (`rgba(15,23,42,0.085)` Light / `rgba(255,255,255,0.085)` Dark), `backdrop-filter: blur(12px)`, `font-weight: 400`, `border-radius: 0.375rem`.
  - `.btn-glass-primary`: Primary frosted blue button (`rgba(37,99,235,0.24)` + border `rgba(59,130,246,0.45)` in Dark Mode).
  - `.btn-glass-danger`: Frosted red destructive/warning button.
  - `.btn-glass-ghost`: Transparent button with subtle hover tint.

### 2.2 Balanced Typography for Vietnamese (`vi`) & English (`en`)
- **UI Sans**: `Be_Vietnam_Pro` (`subsets: ['latin', 'vietnamese']`, weights `400, 500, 600, 700`) — crisp Vietnamese diacritics and balanced x-height alongside English text.
- **Mono / Numerics**: `JetBrains_Mono` (`font-mono-tabular` + `tabular-nums`).
- **Administrative Documents** (where applicable): `Lora`.
- **Typography Scale (compact, balanced, restrained bold usage)**:
  - **App Brand / Header (`TM Document`)**: `text-xs sm:text-sm font-medium tracking-tight` (secondary breadcrumb `text-xs font-normal`).
  - **Hero `h1`**: `text-base sm:text-lg font-medium tracking-tight`.
  - **Page `h1` (`PageHeader`)**: `text-sm sm:text-base font-medium tracking-tight`, subtitle `text-xs text-slate-500 dark:text-slate-400`.
  - **Section `h2`**: `text-xs sm:text-sm font-medium`.
  - **Card `h3`**: `text-xs font-medium`.
  - **Stat / Metric numbers**: `text-base font-medium font-mono-tabular`.
  - **Body / Form / Button**: `text-xs font-normal`.

---

## 3. Layout, Independent Scrolling & `min-h-0`

### 3.1 Viewport-Locked Shell & Custom Scrollbar
- Root container: `h-dvh overflow-hidden flex`.
- **`<html>` smooth scroll**: Always declare `data-scroll-behavior="smooth"` on `<html>` in `app/layout.tsx` for Next.js 15+ compatibility.
- **Custom Scrollbar (`app/globals.css`)**:
  ```css
  ::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }
  ::-webkit-scrollbar-track {
    background: transparent;
  }
  ::-webkit-scrollbar-thumb {
    background: rgba(148, 163, 184, 0.35);
    border-radius: 9999px;
  }
  ::-webkit-scrollbar-thumb:hover {
    background: rgba(100, 116, 139, 0.55);
  }
  ```
- **Sidebar (`aside`)**: `hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col h-full min-h-0 glass-bar border-r`
  - Brand Header: `shrink-0`
  - Nav list: `flex-1 min-h-0 overflow-y-auto` (scrolls independently)
  - Footer: `shrink-0`
- **Main Column**: `flex flex-1 flex-col min-w-0 min-h-0 h-full`
  - Top Header: `shrink-0 h-12`
  - Main Viewport: `flex-1 min-h-0 overflow-y-auto` (scrolls independently)
  - Content container: `mx-auto w-full max-w-[1600px] min-h-full flex flex-col`

### 3.2 `BasePage` & Reusable Components (`components/ui/BasePage.tsx`)
- `BasePage`: Wrapper `flex flex-col min-h-0 w-full gap-3.5` (supports `fillHeight` for editors/split-panes).
- `PageHeader`: `shrink-0` with `eyebrow`, `title`, `subtitle`, `actions`, `bottomSlot`.
- `BentoCard`: Standard glassmorphism Bento card (`rounded-lg`, `min-h-0`), supporting `title`, `subtitle`, `actions`, `noPadding`, and `bodyClassName`.
- `CompactButton`: Standardized button with variants `primary | secondary | ghost | danger` and sizes `xs | sm | md`.

---

## 4. Form Controls with Character Counters & Limits (`components/ui/FormControls.tsx`)

All text `<input>` and `<textarea>` controls should use `TextInput` / `TextArea`:
- Always pass an appropriate `maxLength` (e.g., `80` for search/names, `200` for titles, `300` for URLs, `2000–10000` for textareas).
- Automatically renders `CharCounter` (`current / max`), turning `amber` at >= 85% and `red` at 100%.

---

## 5. Radix UI Primitives, Portal Overlays & `ConfirmModal` (`components/ui/`)

### 5.1 Built-in UI Primitives (Radix UI + Sonner + CVA)
- `@radix-ui/react-dialog` (`components/ui/dialog.tsx`): Foundation for `Modal` and `Slideover`.
- `@radix-ui/react-popover` (`components/ui/popover.tsx`): Foundation for `Popover` and `ModelSelector`.
- `@radix-ui/react-dropdown-menu` (`components/ui/dropdown-menu.tsx`): Foundation for `DropdownActions`.
- `@radix-ui/react-select` (`components/ui/select.tsx`): Portal-backed select dropdown immune to `z-index` clipping.
- `@radix-ui/react-tabs` (`components/ui/tabs.tsx`), `@radix-ui/react-switch` (`components/ui/switch.tsx`).
- `class-variance-authority` (`components/ui/button.tsx`) and `sonner` (`<Toaster />` in `app/layout.tsx`).

### 5.2 Preventing `z-index` / Clipping Bugs Inside Bento Cards
- **Never** position dropdowns, popovers, or selects using `position: absolute` inside cards with `backdrop-blur` or `overflow-hidden`, because `backdrop-filter` creates a new stacking context that traps menus behind sibling cards.
- Every overlay in `components/ui/Overlays.tsx` renders through a Radix Portal (`z-[100]`–`z-[120]`) with collision padding, auto-flipping, focus-trapping, `Escape` handling, and accessible outside-click dismissal.

### 5.3 `ConfirmModal` for All Confirmation Actions
Use `ConfirmModal` instead of `window.confirm` or bespoke modals:
- Built-in support for 5 `variant` options with matching icons and button colors:
  - `'danger'`: `Trash2` icon + red button (deleting records or data).
  - `'warning'`: `AlertTriangle` icon + amber button (cache resets, risky actions).
  - `'info'`: `Info` icon + blue button.
  - `'success'`: `CheckCircle2` icon + emerald button.
  - `'question'`: `HelpCircle` icon + blue button.
- Automatically manages `loading` state (`Loader2` spinner + locked buttons) when `onConfirm` returns a `Promise`.

---

## 6. URL-Based Routing (Refresh Preserves Current Page)
- Never rely solely on `useState` at `/` to switch views.
- Use dynamic route `app/[view]/page.tsx` (with `generateStaticParams` and `app/not-found.tsx`) mapping modules directly (`/`, `/editor`, `/convert`, `/pdf`, `/image`, `/library`, `/profiles`, `/settings`, `/contracts`, `/bidding`, `/capacity`, `/dispatch`, etc.).
- Navigate with `router.push(...)` and synchronize `searchParams` (`?docId=...`, `?tab=...`) so pressing **F5** preserves both the page and active tab.

---

## 7. App Version, Google Cloud Console Legal Pages & Markdown Docs

### 7.1 Display Version Under App Title
- Import `pkg` directly from `@/package.json` (`resolveJsonModule: true` in `tsconfig.json`) and display `v{pkg.version}` directly below the app name in the Sidebar (`text-[10px] font-mono-tabular text-slate-400`).

### 7.2 Legal Pages for Google Cloud Console (`/privacy`, `/terms`)
- Store Markdown sources at `docs/legal/privacy.md` and `docs/legal/terms.md`.
- `app/privacy/page.tsx` and `app/terms/page.tsx` are Static Server Components loading `.md` via `lib/docs/markdown-loader.ts` (`marked`) and rendering with `MarkdownArticlePage` (`@tailwindcss/typography` prose).
- Link `/privacy` and `/terms` publicly in the footer of the main shell so Google Cloud Console OAuth Consent Screen verification succeeds.

### 7.3 User Guide from `docs/guide/` (`/guide`, `/guide/[slug]`)
- Organize `docs/` into `docs/architecture/`, `docs/guide/`, `docs/legal/`, and `docs/plans/`.
- Name guide chapters `docs/guide/01-*.md`, `02-*.md`, etc.
- `app/guide/page.tsx` and `app/guide/[slug]/page.tsx` (via `generateStaticParams()`) automatically read all `.md` files, build the sidebar TOC, and statically prerender during build.
