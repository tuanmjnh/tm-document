# TM Studio Adaptive UI Shell Architecture (Desktop & Mobile)

Specification for the overall application shell architecture (**AppShell**, **Header**, **3-Mode Sidebar + Hover Flyout**, **Layered Content Width**, **Quick Settings SlideOver**, **One-Hand Mobile Bottom Bar & Bottom Sheets**) applied in `tm-studio-gemini` and used as a reference standard across web/PWA apps in the ecosystem (`tm-document`, `tm-admin`, etc.).

---

## 1. Viewport Layout Overview

The application uses a full-viewport shell `h-[100dvh] w-full overflow-hidden flex` with its primary responsive split at **`lg` (`1024px`)**:

- **Desktop (`>= 1024px`):** Left sidebar (3 modes) + main column containing the global top header and an independently scrolling viewport (`main`).
- **Mobile / Tablet (`< 1024px`):** Completely hides the left sidebar and removes the top-left hamburger button; navigation and page actions move down to a **one-hand-optimized Bottom Bar** with slide-up **Bottom Sheets**.

```mermaid
flowchart LR
  Shell["Studio Shell (h-100dvh, overflow-hidden)"]
  Shell --> Sidebar["Desktop Sidebar (lg+ only, 3 modes)"]
  Shell --> Col["Main Column (flex-1 min-w-0 flex-col)"]
  Col --> Header["Global Header (h-14, 2-line Title + Desc)"]
  Col --> Viewport["Main Viewport (min-h-0 flex-1 overflow-x-hidden)"]
  Col --> MobileBar["Mobile Bottom Bar (lt lg, pb-safe, 1-hand L/R)"]
  Shell --> Overlays["QuickSettings SlideOver / Auth Modal / MobileBottomSheets"]
```

---

## 2. Global Header Structure (`<header>`)

The header has a fixed height of **`h-14` (`56px`)**, divided into **2 regions** (`justify-between gap-2 px-3 sm:px-4`):

### 2.1. Left — Page Identity (2 Lines)
- **Do not** place a mobile hamburger button in the top-left corner (`lg:hidden`).
- When the Desktop sidebar is in **hidden (`hidden`)** mode, show only the `PanelLeft` button (`hidden lg:flex`, shortcut `Ctrl+B`) to restore the sidebar.
- **Title + Description (`min-w-0 flex-1`):**
  1. **Line 1 (`<h1>`):** Page title (`titles.<view>`), truncated to 1 line. On `md+` screens, an optional active project/episode chip may appear (`hidden md:flex`).
  2. **Line 2 (`<p>`):** Concise page description (`viewDescriptions.<view>`), `11px`, truncated to 1 line on both mobile and desktop.

### 2.2. Right — Utility & Account Cluster (Far Right)
- **Removed from the Header:**
  - `Export` button (belongs to page context — moved to Page Actions / Bottom Sheet).
  - Verbose `Connected` / MCP status pill (moved into the Quick Settings SlideOver).
  - Standalone Language globe & PWA Install buttons (moved into Quick Settings SlideOver to preserve mobile title space).
- **Retained elements (left to right):**
  1. Contextual warnings when present (`Stale Gates`, `Rendering %`).
  2. Desktop/Tablet quick tools (`Search Ctrl+K`, `Shortcuts ?`, `Activity`, `AI Director`, `Undo/Redo/Save` when a project is open — collapsed on `< sm` or `< md`).
  3. **Quick Settings button (`<Settings />`):** Always visible on every viewport, showing a **status dot** in the top-right corner of the icon:
     - Green (`bg-emerald-400`): Healthy connection.
     - Pulsing blue (`bg-sky-400 animate-pulse`): MCP task running.
     - Red (`bg-red-500`): Disconnected / needs attention.
  4. **Google Account / Avatar button (far right):** Always visible on Desktop & Mobile (`rounded-full`):
     - Signed out: `UserRound` icon.
     - Signed in: Google profile avatar (`photoURL` or initial) + green status dot at bottom right.

---

## 3. 3-Mode Navigation Sidebar (Desktop `lg+`) & Hover Flyout Popover

Preferences persist in `localStorage` (`tm_studio_ui_prefs_v1` -> `sidebarMode`), cycled via the sidebar button or `Ctrl+B`:

| Mode (`SidebarMode`) | Width | Desktop Appearance | Interaction |
| --- | --- | --- | --- |
| `expanded` | `244px` | Logo + app name + group headings + icons, route labels & counter badges | Free vertical scroll when many routes exist |
| `rail` (Icon-only) | `60px` | Rail logo + quick search (`Ctrl+K`) + **1 icon per navigation group** + notification dot | **Hover / Focus group icon** opens a **Floating Flyout Popover** (`position: fixed`) to the right (`left: rect.right + 8px`), listing the group name and all child routes |
| `hidden` | `0px` (`<aside>` unmounted) | Frees 100% horizontal space for primary canvas/timeline | Restore via Header `PanelLeft` button (`lg+`), `Ctrl+B`, or Quick Settings |

### Technical Standard for Hover Flyout Popovers (`rail` Mode)
- **Never** use `position: absolute` inside `<nav className="overflow-y-auto">`, because horizontal overflow clips the flyout. Measure `getBoundingClientRect()` and render with **`position: fixed; z-index: 50`**.
- **Prevent bottom-edge clipping:** Compute `clampedTop = Math.max(8, Math.min(rect.top, window.innerHeight - estimatedHeight - 12))`.
- **Prevent hover flicker:** Use a close debounce timer (`~130ms`) on `onMouseLeave` from the rail icon, and `clearTimeout` immediately on `onMouseEnter` inside the popover.

---

## 4. Layered Max-Width System for Large Displays (`ContentWidthMode`)

Rather than removing width constraints (which harms readability on 2K/4K monitors), apply 2 CSS variables on the shell root (`--studio-page-max-w` and `--studio-prose-max-w`):

| Mode (`ContentWidthMode`) | Dashboard / Grid / Table (`--studio-page-max-w`) | Form / Review / Reading (`--studio-prose-max-w`) |
| --- | --- | --- |
| `standard` | `1280px` | `1024px` |
| `wide` (**Default**) | `1800px` | `1280px` |
| `full` | `100%` | `100%` |

- Full-bleed workspace pages (Timeline Editor, AI Cut, Compositions, Voice Studio) always use all available viewport space.
- All child views apply `w-full min-w-0 max-w-[var(--studio-page-max-w,1800px)]` (or `--studio-prose-max-w`).

---

## 5. Zero Horizontal Overflow on Mobile

To guarantee no `320px–430px` viewport ever shifts horizontally or shows a page-level horizontal scrollbar:

1. **Viewport Container (`AppShell`):**
   - `<main className="relative flex min-h-0 w-full flex-1 overflow-hidden">`
   - The `{children}` wrapper always includes `h-full w-full min-w-0 flex-1 overflow-x-hidden overflow-y-hidden`.
2. **Page View Scroll Container:**
   - Every vertical scroll container (`overflow-y-auto`) **must** also specify **`min-w-0 overflow-x-hidden`** (CSS otherwise coerces `overflow-x: visible` to `auto` when `overflow-y: auto` is set).
   - Responsive padding: `p-3.5 sm:p-6` instead of fixed `p-6`.
3. **Flex & CSS Grid Children:**
   - Every CSS Grid column (`lg:col-span-*`, `md:col-span-*`) **must** include `min-w-0` (grid items default to `min-width: auto`).
   - Multi-button tab strips or `whitespace-nowrap` button rows must wrap with `flex-wrap max-w-full min-w-0` or `overflow-x-auto no-scrollbar max-w-full`.
   - Search inputs must use `w-full min-w-0 sm:w-auto sm:min-w-[240px]` instead of a hard `min-w-[240px]`.
   - **No raw HTML `<table>`:** Data lists/tables use **`StudioGridList` (`StudioDataTable.tsx`)** — CSS Grid rows on desktop (`viewMode === 'list'`), **responsive card grid** on mobile (`< breakpoint`) or `viewMode === 'grid'`, paired with `StudioViewModeToggle` and `StudioModal` detail views.
   - **Card headers with action clusters:** Use `flex-col gap-3 lg:flex-row lg:items-start lg:justify-between` (avoid placing `min-w-0 flex-1` next to `shrink-0` inside `flex-wrap`, which can crush headings into narrow vertical columns on mobile).

---

## 6. One-Hand Mobile Bottom Bar & Bottom Sheets (`< 1024px`)

The bottom navigation bar includes `pb-safe` (`padding-bottom: env(safe-area-inset-bottom, 0px)`). Supports mirroring between **Left-hand (`left` — default)** and **Right-hand (`right`)** via `flex-row` / `flex-row-reverse`:

```text
Left-hand (default):
[ ☰ Menu ] [ Home ] [ AI Studio ] [ Timeline ]  |  [ Primary Action / ⋯ Actions ]

Right-hand (mirrored):
[ Primary Action / ⋯ Actions ]  |  [ Timeline ] [ AI Studio ] [ Home ] [ ☰ Menu ]
```

1. **Minimal Navigation Cluster (max 4 buttons):**
   - First button is always **`☰ Menu`**, opening the **Navigation Bottom Sheet** (`MobileBottomSheet`) with a thumb-friendly 2-column grid of all modules plus quick actions (Undo/Redo, Save).
   - **Thumb-zone Back button at bottom of Bottom Sheet:**
     - **Do not** render a top-right `X` close button on `MobileBottomSheet` (`showHeaderClose = false`), which is hard to reach one-handed on large phones.
     - Place the **Back (`ArrowLeft`)** button in the Bottom Sheet footer immediately **before the Google Sign-In button**, mirroring automatically with `mobileHandMode` (`left` / `right`): `[ ← ] [ Sign in with Google ] [ Settings ]` on left-hand mode, or `[ Settings ] [ Sign in with Google ] [ → ]` on right-hand mode.
   - Adjacent slots hold the 3 most-used routes: `Home`, `AI Studio`, `Timeline`.
2. **Page Actions Cluster (opposite outer edge):**
   - Views with **1 primary action** (e.g., `Providers`, `Settings`): display 1 direct CTA button.
   - Views with **2+ contextual actions** (e.g., `Editor`, `Export`, `Home`, `Projects`): show compact info (`Rev #...`) + **`⋯ Actions`** opening the **Actions Bottom Sheet**.

---

## 7. Responsive Overlays Standard (`StudioModal` & `StudioSlideOver`)

All modals and slide-overs share unified components for natural one-handed mobile ergonomics and familiar desktop interaction:

### 7.1. Shared Modal (`StudioModal.tsx`, including `StudioConfirmDialog` & `GoogleAuthModal`)
```text
Mobile (< 1024px):   [ ← Back ]  Title + Subtitle           (icon hidden, X hidden)
Desktop (>= 1024px): [ Icon ]    Title + Subtitle       [ X ] (Back button hidden)
```
- **Mobile (`< lg`):** Render **Back (`ArrowLeft`) immediately before the title**, **hide decorative `icon`** (`hidden lg:block`), and **hide top-right `X`** (`hidden lg:flex`). When locked (`disableBackdropClose`), the Back button locks automatically.
- **Desktop (`>= lg`):** Keep `icon`, `title`, `subtitle`, and top-right `X` (`hidden lg:flex`); hide Back button.

### 7.2. Shared SlideOver (`StudioSlideOver.tsx`, including `QuickSettingsSlideover` & all drawers)
```text
Desktop (>= 1024px):
  Header: [ Icon ] Title + Subtitle                   [ X ]
  Footer: [ CTA / Action (optional) ]                          (bottom Back hidden)

Mobile (< 1024px — header X hidden):
  Left-hand (left):   Footer: [ ← ] [ CTA (flex-1) ]  (or [ ← Back ])
  Right-hand (right): Footer: [ CTA (flex-1) ] [ → ]  (or [ Back → ])
```
- **Mobile (`< lg`):** **Hide top header `X`** (`hidden lg:flex`); by default (`mobileBackButton = true`), render a `pb-safe` footer containing a **Back (`ArrowLeft`)** button mirrored automatically for `mobileHandMode`.
- **Desktop (`>= lg`):** Show top-right `X` and completely **hide the bottom Back button** (`lg:hidden`).

### 7.3. User-Friendly UI Copy (Do Not Expose Internal Stack Names)
- End-user headings, descriptions, badges, and notices (especially Account, Sync, Settings, and Confirmation dialogs) must **not** expose internal backend/auth names like `MongoDB`, `(Firebase Auth)`, `NEXT_PUBLIC_FIREBASE_*`, `Node.js`, or database collection names; use natural phrasing (*"Google Account"*, *"Cloud Sync"*, *"Stored locally on this device"*).

---

## 8. Quick Settings SlideOver Structure (`QuickSettingsSlideover.tsx`)

Unified right-hand drawer consolidating system settings and browser storage management (following the mobile no-`X` + bottom one-hand Back rule of `StudioSlideOver`):

1. **Connectivity & Sync:** `Online/Offline` status, MCP details (`Connected / Executing / Disconnected`, `/api/mcp`, `Live Relay`), Test / Reconnect button, and **Google Account & Cloud Sync** link.
2. **Appearance & Display:** Toggle **3-Mode Sidebar**, **Content Width (Standard / Wide / Full)**, and **Mobile One-Hand Mode (Left / Right)**.
3. **Browser Data Management (`LocalStorage` + `IndexedDB` + `PWA Cache`):**
   - Measure real quota via `navigator.storage.estimate()` with a usage bar.
   - Show entry counts + bytes per store (`IndexedDB`, `LocalStorage`, `CacheStorage`).
   - Selective or full wipe actions guarded by **2-step confirmation** via `StudioConfirmDialog` (with extra warnings for projects/media/API keys).
   - **Export / Import `.json` Backup**.
4. **PWA & Offline:** App install status, Install button / iOS instructions, Offline cache pre-warming (`warmOfflineCache`), Service Worker update check (`reg.update()`).
5. **Language:** Instant toggle between `Tiếng Việt (VI)` and `English (EN)`.

---

## 9. Shared Confirmation Dialog (`StudioConfirmDialog.tsx`)

Every destructive or high-impact action (deleting projects, media/exports, cloud backups, removing AI/Storage providers, clearing local API keys, wiping browser cache, resetting shortcuts, deleting episodes/characters/scenes) uses the single shared component `StudioConfirmDialog` (aliased as `ConfirmModal`), built on `StudioModal` (`size="sm"`):

- **5 Semantic Variants (`StudioConfirmVariant`):** `danger` (`Trash2` / red), `warning` (`AlertTriangle` / amber), `info` (`Info` / blue), `success` (`CheckCircle2` / emerald), `question` (`HelpCircle` / indigo).
- **Contextual Customization:** Accepts a custom Lucide `icon` (`KeyRound`, `Database`, `HardDrive`, `RotateCcw`, `Cloud`), renders details in a callout box, and locks Cancel + backdrop + mobile Back while an async `onConfirm` Promise is pending (`Loader2`).

---

## 10. Reference Files in `tm-studio-gemini`

- Shell, Header, 3-Mode Sidebar + Hover Popover, Mobile Bottom Bar: `src/components/AppShell.tsx`
- Reusable Mobile Bottom Sheet: `src/components/ui/MobileBottomSheet.tsx`
- Shared Modal (mobile Back before title / desktop X): `src/components/ui/StudioModal.tsx`
- Shared SlideOver (mobile one-hand bottom Back / desktop X): `src/components/ui/StudioSlideOver.tsx`
- Shared Table-Free GridList (Responsive Cards + CSS Grid List + Detail Modal): `src/components/ui/StudioDataTable.tsx`
- ViewMode Toggle (`List` / `Grid` + Tooltip): `src/components/ui/StudioViewModeToggle.tsx`
- Shared Confirmation Dialog: `src/components/ui/StudioConfirmDialog.tsx`
- Google Account & Cloud Sync: `src/components/GoogleAuthModal.tsx`
- Quick Settings SlideOver: `src/components/QuickSettingsSlideover.tsx`
- Preferences & CSS Width Variables: `src/lib/ui-preferences.ts`
- Storage Stats, Backup & Cleanup: `src/lib/offline-db.ts`
- Global Layout Store: `src/store/studioStore.ts`
