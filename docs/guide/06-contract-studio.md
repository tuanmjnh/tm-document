# 06. Contract Studio (Automated Contract Bundles)

The **Contract Studio** module (`/contracts`) lets you enter data once and automatically generate a complete suite of 3–5 linked documents (Negotiation Minutes, Economic Contract, Handover & Acceptance Minutes, Liquidation Minutes, Form 08a Value Confirmation / Annexes) as A4 `.docx` files (Decree 30/2020/NĐ-CP) or a single `.zip` archive.

## 1. Library of 9 Multi-Industry Contract Packs (37 A4 `.docx` Templates)
Click **Template Library** in the toolbar (or open **Contract Studio** from the Dashboard) to pick an industry pack — all 9 ship with standardized A4 Word XML templates and clean synthetic demo data:
- **Lump-sum Goods & Equipment Procurement (5 docs):** *01. Negotiation, 02. Economic Contract, 03. Handover, 04. Liquidation, 05. Form 08a*, supporting **7-col ↔ 6-col** table switching (auto-merging Technical Specs into Item Name) and **7-Clause / 14-Clause** variants.
- **B2B Framework Supply Contract (4 docs):** Framework agreement, price/PO annex, delivery receipt, and debt reconciliation.
- **Services, Software & Design (4 docs):** Scope agreement, service contract, acceptance handover, and liquidation.
- **Construction, Repair & Minor Works (5 docs):** Site negotiation, construction contract, quantity acceptance, liquidation, and A–B settlement.
- **Professional Consulting & Training (4 docs):** Program agreement, consulting/training contract, acceptance, and liquidation.
- **Labor & Specialist Contracting (3 docs):** Contractor agreement, KPI annex, and liquidation minutes.
- **Office, Space & Equipment Lease (4 docs):** Lease agreement, condition handover, renewal annex, and deposit refund liquidation.
- **Business Cooperation (BCC) & NDA (4 docs):** NDA, BCC agreement, revenue-share annex, and settlement.
- **Periodic Maintenance & SLA (4 docs):** Maintenance contract, SLA annex, periodic acceptance, and liquidation.

You can also **duplicate any pack** or **upload your own `.docx` templates** containing `{{...}}` placeholders to run directly inside the engine.

## 2. 5-Step Quick Generation Workflow & Legal AI Assistant
1. **Step 1 — General Info, Dates & Formats (Currency / Dates):** Enter contract number, package/project name, location, and split `Day / Month / Year` dates — any omitted segment automatically renders as `...` (e.g., `ngày ... tháng 12 năm 2026` or `.../.../...`). Click **Format / Currency** to select date format (`dd/mm/yyyy`, `mm/dd/yyyy`, `yyyy-mm-dd`) and currency (`VND`, `USD`, `EUR`, `JPY`, or custom).
2. **Step 2 — Party A & Party B:** Select in 1 click from the **Partner Directory** (mark *My Organization* to auto-fill future contracts, with a Party A ↔ Party B swap button).
3. **Step 3 — Legal Citations:** Toggle standard Laws and Decrees via checkboxes or add project-specific approval decisions.
4. **Step 4 — Goods / Services Table:** Pick items from the **Catalog** (supports bulk Excel/CSV paste), toggle **7-col ↔ 6-col** layout, and compute line totals, grand totals, and amount-in-words automatically.
5. **Step 5 — Clauses, Legal AI Assistant & Output Docs:** Choose compact or detailed clauses, run the **Legal AI Assistant** to review risks or draft/polish clauses with your configured AI provider, and optionally fine-tune individual files in **Tiptap**.

## 3. Live Preview, Completeness Guard & Export (`.docx` / `.zip` / Signed PDF)
- The right pane renders a live **A4 Preview** for each component document.
- **Completeness Guard** warns immediately about missing contract numbers, party names, tax IDs, or empty item rows.
- Click **Download `.docx`** or **Export Full `.zip`**: all files generate client-side and automatically save a copy to the **Library** (`/library`).
- Click **PDF & Sign/Stamp**: exports an A4 PDF with full Vietnamese diacritics, saves it to the Library, and opens **PDF Studio → Sign & Stamp** (`/pdf?tab=sign-stamp`) preloaded for handwritten signatures, red seals, or verification QR codes.

## 4. Local Storage & Cloud Sync
- **Offline-First (No Sign-In):** Directories, catalogs, custom packs, and contract dossiers save automatically in the browser (`IndexedDB` & `localStorage`), surviving page reloads.
- **Signed In with Google:** Click **Cloud Sync** (or enable auto-backup under `/settings?tab=backup`) to securely synchronize your contract workspace across devices.
