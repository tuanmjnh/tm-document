# Contract Studio Implementation Plan (Step-by-Step Tracker)

> **Architecture Specification:** [docs/architecture/CONTRACT_STUDIO_SPEC.md](../architecture/CONTRACT_STUDIO_SPEC.md)
> **Standard Demo Template Pack:** [public/templates/contracts/mua-sam-thiet-bi-tron-goi/](../../public/templates/contracts/mua-sam-thiet-bi-tron-goi/)
> **Usage:** After completing and verifying each task, mark the corresponding checkbox `[x]`.

---

## Phase 0: Specification & Standard Demo Templates (Public-Safe)
- [x] Audit and compare 2 real reference contract dossiers to identify variable structures (6-col vs. 7-col tables, 7 vs. 14 clauses, dynamic legal citations, page-size/typo normalization).
- [x] Write detailed architecture specification: `docs/architecture/CONTRACT_STUDIO_SPEC.md`.
- [x] Standardize 5 A4 `.docx` templates (Decree 30/2020 margins), remove 100% of real party data, apply kebab-case filenames, and add `{{...}}` placeholders plus `{{#items}}` / `{{#can_cu}}` loops:
  - `public/templates/contracts/mua-sam-thiet-bi-tron-goi/01-bien-ban-thuong-thao-hop-dong.docx`
  - `public/templates/contracts/mua-sam-thiet-bi-tron-goi/02-hop-dong-kinh-te.docx`
  - `public/templates/contracts/mua-sam-thiet-bi-tron-goi/03-bien-ban-nghiem-thu-ban-giao.docx`
  - `public/templates/contracts/mua-sam-thiet-bi-tron-goi/04-bien-ban-thanh-ly-hop-dong.docx`
  - `public/templates/contracts/mua-sam-thiet-bi-tron-goi/05-bang-xac-dinh-gia-tri-hoan-thanh-mau-08a.docx`
- [x] Create synthetic `demo-data.json` (100% mock data, safe for public deployments).
- [x] Create step-by-step implementation tracker (`docs/plans/CONTRACT_STUDIO_PLAN.md`).

---

## Phase 1: Upgrade Template Engine & Contract Data Schema
- [x] **1.1. Multi-Industry Schemas & Types** (`shared/contracts/schema.ts`)
  - Define Zod schemas + TypeScript types for `PartyProfile`, `CatalogItem`, `LegalCitation`, `ClauseBlock`, `ContractPack`, `ContractCase`, and `ContractLineItem`.
  - Support self-role configuration (`selfRole: 'partyA' | 'partyB'`), automatic `thanhTien`, `tongGiaTri`, and `conPhaiThanhToan` calculations, and `vietnameseCurrencyToWords`.
- [x] **1.2. Multi-Industry System Template Library (Demo)** (`shared/contracts/presets.ts`)
  - Pack #1: *Lump-sum Goods & Equipment Procurement (5 docs)* linked to the 5 standardized `.docx` files (with *7-Clause* / *14-Clause* and *6-col* / *7-col* variants).
  - 8 additional industry packs (9 total — 100% demo data): *Services / Software*, *Construction / Minor Repairs*, *Consulting / Training*, *Labor / Contracting*, *Office / Equipment Lease*, *B2B Framework Supply*, *Business Cooperation (BCC) & NDA*, and *Periodic Maintenance & SLA*.
  - Default `ClauseBlock` & `LegalCitation` presets for initialization/demos.
- [x] **1.3. Upgrade DOCX XML Engine** (`shared/contracts/docx-bundle-engine.ts`)
  - Support `<w:tr>` table row loops (`{{#items}} ... {{/items}}`) preserving borders, fonts, alignment, and 7-col ↔ 6-col conversion (merging *Technical Specifications* into *Item Name*).
  - Support `<w:p>` paragraph loops (`{{#can_cu}} ... {{/can_cu}}`) and conditional blocks (`{{#if ...}} ... {{/if}}`).
  - Support unfilled placeholder / `…` detection prior to export + full `.zip` bundle export (`JSZip`).
- [x] **1.4. Engine Unit Tests** (`scripts/contract-engine.test.mjs`)
  - Fill all 5 standard `.docx` files using `demo-data.json`, verify outputs open cleanly in `mammoth`, confirm row/citation counts, and verify zero leftover `{{...}}` tags.

---

## Phase 2: Local Storage (`localStorage` + `IndexedDB`) & Cloud Sync (`MongoDB`)
- [x] **2.1. Lightweight Preferences in `localStorage`** (`lib/storage/contract-prefs.ts`)
  - Persist Contract Studio UI preferences, default role (`partyB`), favorite pack, default table mode (`6-col` / `7-col`), and auto-sync toggle.
- [x] **2.2. Directories, Catalogs & Dossiers in `IndexedDB`** (`lib/contracts/contract-store.ts`)
  - CRUD for `PartyProfile`, `CatalogItem` (with TSV/CSV/Excel import), `LegalCitation`, `ClauseBlock`, custom `ContractPack`, and `ContractCase` (with autosave drafts).
  - First-run initialization loads clean demo data only, with a demo reset action.
- [x] **2.3. Authenticated Cloud Sync to MongoDB**
  - Extend `BACKUP_SECTIONS` (`lib/backup/backup-engine.ts`), `VALID_SECTIONS` (`app/api/v1/backups/route.ts`), `TmBackupCounts` (`lib/mongo/connection.ts`), and `computeWorkspaceBackupFingerprint` (`lib/backup/auto-cloud-backup.ts`) with `contractLibrary` and `contractCases`.
  - Add user-scoped sync API (`app/api/v1/contracts/sync/route.ts`) + `tm_contract_workspaces` collection (`verifyFirebaseBearerToken`, smart merge by `updatedAt`).
- [x] **2.4. Client/Server Boundary & Backup Verification**
  - Verify API security (401 when unauthenticated, strict `uid` scoping, payload limits, Zod validation).

---

## Phase 3: Contract Studio UI (Compliant with `UI_ARCHITECTURE_GUIDE.md`)
- [x] **3.1. Route & Shell Integration**
  - Register `'contracts'` view in `components/TmDocumentShell.tsx` and `/contracts` in `app/[view]/page.tsx` (`F5` preserves page), plus sidebar, mobile sheet, and `CommandPalette.tsx`.
- [x] **3.2. Template Library, Directory & Catalog Modals** (`components/studio/contracts/`)
  - `ContractLibraryModal`: browse industries, create/duplicate packs, upload custom `.docx`.
  - `PartyDirectoryModal`: manage "My Organization" and partner profiles (search, 1-click select, CRUD).
  - `CatalogManagerModal`: manage goods/spec catalog + bulk import from Excel/CSV.
- [x] **3.3. 2-Column `BentoCard` Contract Generator Workspace**
  - **Left Column (Form & Customization):**
    - Step 1: Package metadata, contract number, date milestones, copy counts.
    - Step 2: Select Party A & Party B (1-click from directory, inline edit, swap roles).
    - Step 3: Select legal citations (preset checkboxes + custom project decisions).
    - Step 4: Goods/services table (pick from catalog, add/remove rows, toggle 6-col ↔ 7-col, auto totals & words).
    - Step 5: Customize clauses & output files (toggle 1..5 docs, pick 7/14 clauses, optional Tiptap edits).
  - **Right Column (Live Preview & Export):**
    - Parallel tabs across all component documents (`1. Negotiation`, `2. Contract`, `3. Handover`, `4. Liquidation`, `5. Form 08a`).
    - Completeness Guard missing-field badge + "Load Demo Data" button.
    - Individual `.docx` download, full `.zip` export, save to `/library`, and Cloud Sync indicator.
- [x] **3.4. Strict Design System Compliance**
  - Uses `Button` / `CompactButton`, `TextInput` / `TextArea`, `AppSelect`, `Modal` / `ConfirmModal`, and `BentoCard` per `AGENTS.md`.

---

## Phase 4: Integration Tests, User Docs & Polish
- [x] **4.1. Automated Tests**
  - Run `npm test` + `node scripts/contract-engine.test.mjs` verifying all 9 packs and 5 standard XML files.
- [x] **4.2. Live Route & Sync Checks**
  - Verify `/contracts`, `/guide/06-contract-studio`, `ContractStudioView` bundle, and `/api/v1/contracts/sync` 401 guard.
- [x] **4.3. User Documentation** (`docs/guide/06-contract-studio.md`)
  - Publish Contract Studio user guide under `/guide`.
- [x] **4.4. Split Date Inputs (`...`), Currency/Date Settings & Apache License 2.0**
  - Support split `Day / Month / Year` inputs for `dd/mm/yyyy` (default), `mm/dd/yyyy`, `yyyy-mm-dd`; blank parts automatically render as `...`.
  - Add Currency (`VND`, `USD`, `EUR`, `JPY`, custom) & Date Format settings modal persisted in `localStorage` and per contract case.
  - Add **Apache License 2.0** (`LICENSE`, `package.json`, `README.md`, `docs/legal/terms.md`).
