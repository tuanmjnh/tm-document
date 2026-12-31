# AGENTS.md — Mandatory Standards for TM Document

Every AI coding agent working on this project **MUST** comply with the UI, Layout, Form, Overlays, and Multi-Cloud Deploy architecture defined in:

- [docs/architecture/UI_ARCHITECTURE_GUIDE.md](docs/architecture/UI_ARCHITECTURE_GUIDE.md)

## Summary of Core Mandatory Rules

1. **Buttons — Centralized Configuration**:
   - **MUST** use the `Button` component (`components/ui/button.tsx`), `CompactButton` (`components/ui/BasePage.tsx`), or directly the `.btn-glass`, `.btn-glass-primary`, `.btn-glass-danger`, `.btn-glass-ghost` classes in `app/globals.css`.
   - **DO NOT** write ad-hoc buttons using `bg-blue-600`, `bg-slate-900`, `rounded-xl`, `font-bold`, `font-semibold`, or `font-medium`. All buttons use `font-weight: 400` (`font-normal`), near-square corners (`0.375rem` / `rounded-md`), and height `h-7` or `h-8`.
2. **Typography & Standard Padding**:
   - UI font: `Be Vietnam Pro` (`vi` + `en`); numbers/codes: `JetBrains Mono` (`font-mono-tabular`).
   - App Brand Header: `text-xs sm:text-sm font-medium` + `v{pkg.version}` underneath.
   - Hero `h1`: `text-base sm:text-lg font-medium`; Page `h1`: `text-sm sm:text-base font-medium`; Section `h2`: `text-xs sm:text-sm font-medium`; Card `h3`: `text-xs font-medium`.
   - BentoCard padding: `p-4 sm:p-5` (Hero `p-5 sm:p-6`); always pass flex layout classes (`justify-between gap-*`) to the `bodyClassName` prop of `BentoCard`, never to `className`.
3. **Layout, Independent Scrolling & Custom Scrollbar**:
   - The app shell uses `h-dvh overflow-hidden flex`, with sidebar and main content scrolling independently using `min-h-0`; body container max width is `max-w-[1600px]`.
   - `<html>` must always include `data-scroll-behavior="smooth"`, using the thin custom scrollbar (`6px`) defined in `app/globals.css`.
4. **Form Controls, Select & Overlays**:
   - Every text `<input>`/`<textarea>` must use `TextInput` / `TextArea` (`components/ui/FormControls.tsx`) with `maxLength` and a live character counter.
   - Every `<select>` must use `AppSelect` (`components/ui/select.tsx`, Radix Select + Portal); **do not** use native `<select>` elements.
   - Every `Modal`, `Slideover`, `Popover`, `DropdownActions`, and `ConfirmModal` must use Radix UI Portals (`components/ui/Overlays.tsx`); do not use `position: absolute` menus that get trapped by `z-index` or `overflow-hidden`.
   - Every action requiring confirmation must use `ConfirmModal` (with built-in icons per `variant`).
5. **Routing, Docs & Multi-Deploy**:
   - Each module must have its own URL route (`/editor`, `/convert`, `/settings`, `/guide`, `/privacy`, `/terms`, etc.) so refreshing (`F5`) preserves the current page.
   - Do not set `output: 'standalone'` or `transpilePackages: ['motion']` in `next.config.ts`.
6. **Package Management & Single Lockfile (`pnpm-lock.yaml`)**:
   - Keep and commit **only** `pnpm-lock.yaml`; never commit `package-lock.json` (nor `bun.lock` / `bun.lockb`).
   - Every change to `package.json` must synchronize `pnpm-lock.yaml` via `pnpm install` (or `pnpm install --lockfile-only`) in the same change/commit.
   - If an external tool (such as AI Studio using `npm`) modifies `package.json`, run `pnpm install` locally and commit both `package.json` and `pnpm-lock.yaml` before pushing to GitHub CI.
