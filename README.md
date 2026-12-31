# TM Document

**TM Document** is a web-first & PWA document studio for Vietnamese administrative formatting (Decree 30/2020/NĐ-CP & Guideline 05-HD/VPTW), multi-format document conversion, contract & bidding workflows, PDF/Image/Icon tools, and AI writing assistance — designed to work smoothly even offline.

---

## Key Features

- **Document Editor & VN Formatting (`/editor`)**: Block-based document editing with Vietnamese administrative metadata (governing agency, issuing agency, document code/symbol, place & date, subject, signature blocks), automated formatting checks & normalization, and export to DOCX/HTML/Markdown/JSON.
- **Document Viewer & PDF Signing (`/viewer`)**: Open and inspect PDF, DOCX, XLSX, Markdown, and HTML files, plus digital signature workflows with USB Token / `.p12`.
- **Contract Studio (`/contracts`)**: Generate complete multi-document contract bundles (`.docx` / `.zip` / signed PDF), track payment milestones, warranty dates, and addendum value deltas, with custom date formats (`dd/mm/yyyy`), multi-currency support (`VND`, `USD`, `EUR`, `JPY`, etc.), and blank date parts rendered as `...`.
- **Bidding Tracker (`/bidding`)**: Track the 7-stage standard or 4-step simplified procurement lifecycle (Law on Bidding 22/2023/QH15 & Decree 24/2024/NĐ-CP), compute statutory guarantees, track SLA deadlines, and export Excel checklists & `.zip` dossiers.
- **Contractor Capacity Profile (`/capacity`)**: Maintain reusable similar contracts, key personnel with certificate expiry alerts, 3-year financial summaries, and export E-HSDT-ready `.xlsx` / `.docx` files.
- **Incoming / Outgoing Dispatch Book (`/dispatch`)**: Decree 30 auto-numbering, SLA deadline alerts, links to bidding/editor/viewer records, one-click reply drafting in `/editor`, and Excel register exports.
- **Document Comparison (`/compare`)**: Diff wording and clause changes across versions of documents and contracts.
- **Excel Tools & E-HSMT/E-HSDT Comparison (`/excel`)**: Merge `.xlsx`/`.csv`, apply Vietnamese normalization, and compare E-HSMT vs. E-HSDT pricing tables to flag quantity mismatches, math errors, missing items, and extra rows.
- **Document Converter (`/convert`)**: Client-side conversion between DOCX, XLSX/CSV, Markdown, HTML, JSON, XML, PDF, and AI OCR with optional Vietnamese Style Profiles.
- **PDF & DOCX Tools (`/pdf`)**: Merge PDFs, split page ranges, rotate (`0°–270°`), watermark/stamp, add page numbers, add QR codes, and convert images to PDF.
- **Image & Icon Studio (`/image`)**: Crop, resize, convert formats (PNG/JPEG/WebP), remove backgrounds locally, and export PWA/Favicon icon packs (`.zip`).
- **Utilities (`/utilities`)**: VI/EN spellcheck, text processing, encoding, Hash/JWT helpers, and an icon library.
- **Library & Activity Log (`/library`)**: Manage input/output files, restore from trash, and inspect processing history.
- **Vietnamese Style Profiles (`/profiles`)**: Manage built-in JSON formatting rule sets and duplicate them into custom profiles.
- **AI, Storage & PWA (`/settings`)**: Manage multiple AI providers (Google Gemini Server, Chrome Built-in AI offline, OpenAI-compatible, Anthropic, local Ollama), test latency & quota (`HTTP 429`), configure storage (IndexedDB / S3 / R2), push notifications, and cloud/JSON backups.
- **User Guide (`/guide`) & Legal Pages (`/privacy`, `/terms`)**: Rendered directly from Markdown sources inside `docs/`.

---

## Tech Stack

- **Framework**: Next.js 15 (App Router), React 19, TypeScript 5
- **UI & Styling**: Tailwind CSS v4, `@tailwindcss/typography`, Radix UI (`Dialog`, `Popover`, `DropdownMenu`, `Select`, `Tabs`, `Switch`), `class-variance-authority`, `sonner`, `lucide-react`, `motion`
- **Client-Side Document & Media Processing**: `docx`, `mammoth`, `pdf-lib`, `pdfjs-dist`, `jszip`, `marked`, `fast-xml-parser`, `idb`, `tinymce`, `@tiptap/*`
- **AI & Cloud**: `@google/genai` (server route `/api/v1/ai/tasks`), `@tuanmjnh/tm-ai-client`, OpenAI-compatible, Anthropic, Ollama, Firebase Auth, MongoDB (`mongoose`)

---

## Getting Started

### 1. Local Development (`pnpm`)

```bash
# 1. Install dependencies
pnpm install --frozen-lockfile

# 2. Configure environment variables (optional for server-side AI / auth / backups)
cp .env.example .env

# 3. Start the development server
pnpm dev
```

Useful verification and build commands:

```bash
pnpm run check:boundary   # Verify client/server import boundaries
pnpm run typecheck        # Run TypeScript checks
pnpm run lint             # Run ESLint
pnpm test                 # Run unit test suite
pnpm run build            # Build production bundle
pnpm start                # Start production server
```

### 2. Google AI Studio (`npm` / `bun`) & Lockfile Policy
The repository includes `.npmrc` (`legacy-peer-deps=true`), `bunfig.toml`, `allowedDevOrigins`, and `Content-Security-Policy` (`frame-ancestors`) in `next.config.ts` so it runs seamlessly in [Google AI Studio](https://aistudio.google.com/) and locally with `pnpm`.

Per `AGENTS.md`, **`pnpm-lock.yaml` is the single committed lockfile** (`package-lock.json`, `bun.lock`, and `bun.lockb` are gitignored). If an external tool updates `package.json`, run `pnpm install` locally and commit both `package.json` and `pnpm-lock.yaml` before pushing to GitHub CI.

---

## Multi-Cloud Deployment

| Platform | Config File | Notes |
| :--- | :--- | :--- |
| **Vercel** | `vercel.json` | Framework `nextjs`, full `outputFileTracingIncludes` for PDF/TinyMCE/Icons/Docs |
| **Netlify** | `netlify.toml` | `npm run build`, Node 22+, `NPM_FLAGS="--legacy-peer-deps"`, plugin `@netlify/plugin-nextjs` |
| **Cloudflare Workers** | `open-next.config.ts`, `wrangler.jsonc` | Run `pnpm run cf-build` or `npm run cf-build` (invokes `@opennextjs/cloudflare` & `wrangler` on demand) |

---

## Google Cloud Console OAuth Setup

When configuring the **OAuth Consent Screen** in the [Google Cloud Console](https://console.cloud.google.com/apis/dashboard), use the built-in public routes:

- **Application home page**: `https://<domain>/`
- **Application privacy policy link**: `https://<domain>/privacy` (source: `docs/legal/privacy.md`)
- **Application terms of service link**: `https://<domain>/terms` (source: `docs/legal/terms.md`)

---

## Documentation Structure (`docs/`)

```text
docs/
├── architecture/
│   ├── CONTRACT_STUDIO_SPEC.md    # Contract Studio multi-industry specification
│   └── UI_ARCHITECTURE_GUIDE.md   # UI, Layout, Radix, Flat Glass CSS & Deploy standards
├── guide/
│   ├── 01-getting-started.md      # Overview & quick start
│   ├── 02-document-editor.md      # Document editor & Decree 30/2020 formatting
│   ├── 03-converter-and-pdf.md    # Document converter & PDF tools
│   ├── 04-image-studio.md         # Image Studio & icon generator
│   ├── 05-ai-and-storage.md       # AI providers, Chrome AI, Storage & PWA
│   ├── 06-contract-studio.md      # Contract Studio (/contracts)
│   ├── 07-bidding-tracker.md      # Bidding lifecycle tracker (/bidding)
│   └── 08-capacity-and-dispatch.md # Contractor capacity, dispatch book & bid tools
├── legal/
│   ├── privacy.md                 # Privacy Policy (/privacy)
│   └── terms.md                   # Terms of Service (/terms)
├── plans/
│   └── CONTRACT_STUDIO_PLAN.md    # Contract Studio implementation checklist
├── FIREBASE GOOGLE OAUTH & PWA ĐA NỀN TẢNG.md
├── UI_SHELL_ARCHITECTURE.md       # Adaptive desktop/mobile shell architecture
└── quy-trinh-dau-thau-master-data.md # Bidding workflow master data (Law 22/2023)
```

---

## License

**TM Document** is released under the **Apache License 2.0** — see [LICENSE](LICENSE) for details.
