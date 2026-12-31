# Module Architecture Specification: Contract Studio (Multi-Industry Contract Pack Library & Generator)

> **Scope:** `tm-document` project (Next.js App Router + Cloudflare/Vercel/Netlify Multi-Deploy + Offline-First).
> **Public Data Principle:** All default templates and sample data in the system use **100% synthetic demo data** and must never contain real company names, personal information, tax IDs, bank accounts, or official decisions.

---

## 1. Goals & Real-World Problem Statement

### 1.1. Context from Reference Procurement Dossiers
Analysis of a 5-document public-budget procurement dossier shows that in practice a "contract" is **not a single standalone file**, but a **linked suite of documents sharing the same master data**:
1. `01-bien-ban-thuong-thao-hop-dong.docx` — Contract Negotiation Minutes
2. `02-hop-dong-kinh-te.docx` — Economic Contract
3. `03-bien-ban-nghiem-thu-ban-giao.docx` — Acceptance & Handover Minutes (+ detailed annex)
4. `04-bien-ban-thanh-ly-hop-dong.docx` — Contract Liquidation Minutes
5. `05-bang-xac-dinh-gia-tri-hoan-thanh-mau-08a.docx` — Completed Work Value Confirmation Table (Form 08a for Treasury/budget settlement)

When assembled manually via copy-paste in Word:
- It is easy to miss a file or leave stale placeholders (`…/2026/HĐKT`, signing date, old organization name in Form 08a).
- Synchronizing line-item tables is error-prone when adding/removing rows or switching between a **6-column table** (merged description) and a **7-column table** (separate *Technical Specifications* column).
- Dynamic sections such as **Legal Citations** or **Clause Sets** (e.g., switching between *Compact 7 Clauses* and *Detailed 14 Clauses*) are tedious to adjust consistently across files.
- Legacy binary `.doc` files (Word 97–2003) cannot be edited/extracted directly in the browser and often suffer from page-size mismatches (Letter vs. A4) or typos.

### 1.2. Multi-Industry Expansion Goal (Public Template Library)
The **Contract Studio** module is designed as a **multi-industry Contract Pack Library** enabling public users to:
- Select or create **multiple Contract Packs** tailored by industry:
  - Goods / equipment procurement (public budget & private enterprise)
  - Services / Software / Design / Marketing
  - Minor construction / repair works
  - Consulting / Training / Independent contractor / Labor
- **Declare their own organization (default Party B or Party A)** directly in the browser (stored locally and synced to their account when signed in), with zero hardcoded author details.

---

## 2. 4-Layer Architecture & Data Model

### Layer 1: Master Data (Reusable Records & Catalogs)
Users enter records once and reuse them across every future contract bundle:

1. **`PartyProfile` (Partner / Organization Profile)**
   - `id`, `role`: `'self' | 'client' | 'contractor'` (`self` = the user's default organization, typically Party B or Party A).
   - `name`, `shortName`, `address`, `taxCode`, `phone`, `email`.
   - `representativeName`, `representativeTitle` (e.g., Director, Principal, Department Head, Chairperson).
   - `bankAccount`, `bankName`, `treasuryUnitCode` (State Treasury unit code), `budgetSourceCode`, `programCode`.
   - `businessLicense` (business registration number, issuer, issue/amendment date), `additionalAttendees` (default handover attendees).
   - `isDefaultSelf`: automatically populates the matching role when creating a new contract.

2. **`CatalogItem` (Goods / Services Catalog)**
   - `id`, `category`, `sku`, `name`.
   - `spec` (technical specifications / standards / ISO / dimensions).
   - `unit` (e.g., Unit, Set, Meter, Package, Month).
   - `defaultPrice`, `vatRate`, `notes`.
   - Supports bulk paste/import from Excel/CSV (reusing parsers in `shared/templates/template-engine.ts`).

3. **`LegalCitation` (Legal Citations Library)**
   - Grouped into `chung` (Laws, Decrees, Circulars — quickly toggled via checkboxes) and `du-an` (project-specific investment approval, estimate, procurement plan, award decision).
   - Allows updating legal references centrally without manually editing each Word file.

4. **`ClauseBlock` (Customizable Clause Block Library)**
   - Each block contains `id`, `industryTag`, `title` (e.g., *Article 2: Specifications and Quality*), `bodyHtml` / `bodyText` (supporting `{{variables}}`), and `variantGroup` (e.g., `compact-7` vs. `detailed-14`).
   - Users can **toggle**, **reorder**, **switch clause variants**, or **customize wording per contract** directly inside the editor.

### Layer 2: `ContractPack` (Industry Template Bundle Definition)
Each industry template is represented as a `ContractPack`:
- `id`, `slug`, `name`, `industry` (`mua-sam`, `dich-vu`, `xay-lap`, `tu-van`, `nhan-su`, `tuy-chinh`), `description`, `isSystem`.
- `defaultRoleOfSelf`: `'partyA' | 'partyB'` (suppliers pick `partyB`; investors/buyers pick `partyA`).
- `fieldSchema`: pack-specific extra fields (beyond standard Party A, Party B, Items, Citations, Dates).
- `tablePreset`: default line-item table configuration:
  - `mode: '6-col' | '7-col' | 'custom'` (6-col merged description or 7-col separate *Technical Specifications* column).
  - Visible/hidden columns, custom headers, optional VAT/discount/advance rows.
- `clausePresets`: suggested clause sets (e.g., *Compact 7 Clauses* and *Detailed 14 Clauses*).
- `documents`: ordered list of `1..N` component documents (`ContractDocTemplate`):
  - `id`, `order`, `code` (`bbtt`, `hop-dong`, `bbnt`, `thanh-ly`, `mau-08a`, ...), `fileNamePattern` (e.g., `02-hop-dong-kinh-te-{{so_hop_dong_slug}}.docx`).
  - `enabledByDefault`: boolean allowing users to export only selected documents.
  - `engineMode`: `'docx-xml' | 'tiptap-blocks'`:
    - `docx-xml`: Uses the original system or user-uploaded `.docx` (preserving 100% of Word layout, complex tables, headers/footers) while replacing variables, cloning table rows, and repeating citation paragraphs.
    - `tiptap-blocks`: Generates documents from structured blocks + Decree 30/2020 A4 Tiptap HTML for maximum clause customization.

### Layer 3: `ContractCase` (Active Contract Dossier)
Each created contract bundle becomes a `ContractCase`:
- `id`, `packId`, `title`, `status` (`draft` | `ready` | `exported`), `createdAt`, `updatedAt`.
- `partyA`, `partyB` (snapshotted from `PartyProfile` so later directory edits do not unexpectedly mutate historical contracts, paired with a "Sync from Directory" button).
- `dates` & `meta`: contract number, negotiation date, end time, sign date, execution duration (auto-calculates expected completion date), handover date, liquidation date, copy counts & distribution.
- `citations`: selected legal citations plus package-specific decisions (with per-document visibility flags).
- `items[]`: line items automatically computing `thanhTien = soLuong * donGia`, `tongCong`, `conPhaiThanhToan = tongCong - daThanhToan`, and `tongGiaTriBangChu` via `vietnameseCurrencyToWords` (`shared/templates/vn-number-words.ts`).
- `tableLayoutMode`: `'6-col' | '7-col'` (1-click toggle).
- `selectedClausePreset` & `docOverrides`: manual edits to any single document in a dossier are saved locally in `docOverrides[docId]` without mutating the base template.

### Layer 4: Upgraded Template Engine (`shared/templates/template-engine.ts`)
Extends the flat `{{key}}` replacement engine to support full multi-document contract bundles:
1. **Preserved & extended `replacePlaceholdersAcrossXmlNodes`**: Replaces placeholders even when Word splits them across multiple `<w:t>` runs.
2. **Word table row loops (`{{#items}} ... {{/items}}`)**:
   - Finds `<w:tr>` elements containing `{{#items}}` and `{{/items}}` in `word/document.xml`.
   - Clones `<w:tr>` for each element in `items[]`, preserving borders/fonts/alignment/column widths, substitutes row variables (`{{stt}}`, `{{ten_hang_hoa}}`, `{{thong_so_ky_thuat}}`, `{{dvt}}`, `{{so_luong}}`, `{{don_gia}}`, `{{thanh_tien}}`), and strips loop markers.
   - Automatically merges/hides the *Technical Specifications* column in `6-col` mode.
3. **Paragraph/block loops (`{{#can_cu}} ... {{/can_cu}}`) & conditionals (`{{#if key}} ... {{/if}}`)**:
   - Clones `<w:p>` blocks for legal citations or clause lists.
   - Removes paragraphs/blocks when a condition evaluates to `false` or empty string.
4. **Completeness Guard & Decree 30/2020 Normalization**:
   - Scans generated outputs to warn about unfilled placeholders or leftover `…` / `...` markers.
   - Reuses `shared/profiles/vn-profiles.ts` (A4, 20/20/30/15mm margins, `Times New Roman`) and `shared/spellcheck/` before export.
5. **1-Click Export**:
   - Download individual `.docx` files or a single `.zip` containing the full bundle, recording history in `LibraryActivityView` (`saveJob` / `saveLibraryFile`).

---

## 3. Local Storage (`localStorage` / `IndexedDB`) & Authenticated Cloud Sync

To work immediately without requiring sign-in (including offline PWA use) and automatically sync when signed in with Google:

### 3.1. Client-Side Storage (Offline-First)
* **`localStorage`** (fast, lightweight < 5MB):
  - Stores **quick organization preferences (`selfProfile`)** and **Contract Studio UI preferences** (preferred pack, default 6/7-column mode, industry filter, auto-sync toggle).
  - Key: `tm_doc_contract_prefs_v1` (matching `lib/storage/page-options.ts`).
* **`IndexedDB` (`tm-document-db`, via `lib/cache/offline-db.ts`)**:
  - Stores larger business data:
    - `contract_packs_v1`: Custom contract packs + uploaded `.docx` base64 payloads.
    - `contract_parties_v1`: Party A / Party B directory.
    - `contract_catalog_v1`: Goods catalog, specs, and default unit prices.
    - `contract_citations_v1`: Legal citation and clause libraries.
    - `contract_cases_v1`: Created contract dossiers + 30s autosave draft history (`lib/storage/autosave-drafts.ts`).

### 3.2. Database Sync (`MongoDB`) When Signed In
Reuses the existing **Firebase Google Auth (`components/auth/FirebaseAuthProvider.tsx`)** + **MongoDB (`lib/mongo/connection.ts`)** infrastructure:
1. **Option 1 (Extend existing Cloud Backup):**
   - Add sections to `VALID_SECTIONS` in `app/api/v1/backups/route.ts`, `lib/mongo/connection.ts` (`TmBackupCounts`), and `lib/backup/backup-engine.ts` (`BACKUP_SECTIONS`):
     - `contractLibrary` (`parties`, `catalog`, `citations`, custom `packs`)
     - `contractCases` (list of created contracts)
   - `runAutoCloudBackupIfNeeded` in `lib/backup/auto-cloud-backup.ts` automatically includes Contract Studio data in the sync fingerprint.
2. **Option 2 (Dedicated record-level Sync API — recommended for multi-device collaboration):**
   - Expose `/api/v1/contracts/sync` (authenticated with `verifyFirebaseBearerToken`), storing records in the `tm_contract_workspaces` collection keyed by `{ uid, entityType, entityId, updatedAt, deletedAt, payload }` using *Last-Write-Wins (`updatedAt`)* + *Soft-Delete (`deletedAt`)*.
   - **Data Safety:** All synced records are strictly scoped to the server-verified Firebase ID token `uid`; default/reset datasets are always synthetic demo data.

---

## 4. UI Standards & Integration Inside `tm-document`

Strictly follows `AGENTS.md` and `docs/architecture/UI_ARCHITECTURE_GUIDE.md`:
- **Dedicated route:** `/contracts` (`ViewId = 'contracts'` in `components/TmDocumentShell.tsx` and `app/[view]/page.tsx`, so refreshing preserves the page).
- **2-Column `BentoCard` Workspace:**
  - **Left column / Step wizard:**
    1. Select Contract Pack (multi-industry library)
    2. Select/Edit Party A & Party B (1-click from directory)
    3. Enter package metadata & legal citations
    4. Goods / Services table (pick from catalog, toggle 6/7-col layout, auto totals & words)
    5. Customize clauses & output files (toggle 1..5 docs, switch 7/14 clauses, edit in Tiptap)
  - **Right column / Live Preview & Export:** Quick tabs across the 5 documents (`1. Negotiation`, `2. Contract`, `3. Handover`, `4. Liquidation`, `5. Form 08a`), completeness warnings, single `.docx` or full `.zip` export.
- **Required UI Components:** `Button` / `CompactButton` (`.btn-glass*`, `font-normal`), `TextInput` / `TextArea` (`components/ui/FormControls.tsx`), `AppSelect` (`components/ui/select.tsx`), `Modal` / `ConfirmModal` (`components/ui/Overlays.tsx`), `Be Vietnam Pro` + `JetBrains Mono` for amounts, tax IDs, and contract numbers.

---

## 5. Standard Demo Dataset (No Real Information)

All 5 base templates in `public/templates/contracts/mua-sam-thiet-bi-tron-goi/` contain only `{{...}}` placeholders and normalized layout markup. Clicking **"Load Demo Data"** populates synthetic values from `demo-data.json`:
- **Party A (Demo):** `Phòng Văn hóa - Thông tin Huyện Demo`, synthetic address, tax ID `0100000001`, representative `Nguyễn Văn A` — Department Head, synthetic State Treasury account.
- **Party B (Demo):** `Công ty TNHH Giải pháp Thiết bị Minh Khang`, synthetic address, tax ID `0200000002`, representative `Trần Thị B` — Director, synthetic bank account.
- **Items (Demo):** 2–3 office furniture / IT equipment items with round prices to make multiplication and Vietnamese currency-to-words output easy to verify.
