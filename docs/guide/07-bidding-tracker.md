# 07. Bidding Lifecycle Tracker & Checklist (e-GP)

The **Bidding Tracker** module (`/bidding`) helps both **Investors / Procuring Entities** and **Contractors** track the complete procurement lifecycle under **Vietnam's Law on Bidding 22/2023/QH15** and **Decree 24/2024/NĐ-CP**, connected directly to Decree 30 editing, PDF digital signing, and Contract Studio.

## 1. Two Workflow Modes & Package Types
- **Standard 7-Stage Workflow (Open Bidding / Competitive Offering / Limited Bidding / Direct Procurement):**
  1. *Stage 1:* Investment preparation & Contractor Selection Plan (`KHLCNT`)
  2. *Stage 2:* Selection preparation (drafting, appraising, approving `E-HSMT` / consortium & credit prep)
  3. *Stage 3:* Selection execution (`E-TBMT` notice, clarifications, bid security, `E-HSDT` submission & opening)
  4. *Stage 4:* `E-HSDT` evaluation, original document verification & negotiation
  5. *Stage 5:* Appraisal, approval & publication of Award Results (`KQLCNT`)
  6. *Stage 6:* Performance security, finalization & electronic contract signing
  7. *Stage 7:* Execution, acceptance, payment & liquidation
- **Simplified 4-Step Workflow (Direct Appointment):** Automatically applied when choosing **Direct Appointment** with simplified mode enabled (suitable for threshold packages under Decree 24/2024/NĐ-CP).
- **Package-Adapted Deliverable Checklists:** Automatically tailors required evidence by package type (`GOODS` — CO/CQ, Packing List, Warranty; `CONSTRUCTION` — site logs, as-built drawings; `CONSULTING` — professional licenses, technical reports; `NON_CONSULTING` — periodic SLA records; `MIXED` — EPC).

## 2. Three Ways to Create a Package
1. **Import E-TBMT / E-HSMT (`Import E-TBMT`):** Paste notice text from the national e-GP portal or upload `.docx` / `.pdf` / `.txt`.
   - Online with an AI provider enabled: click **Extract with AI** to parse `IB...`, `PL...`, package name, investor, estimated price, bid closing date, selection method, and contract type.
   - Offline or without AI: click **Quick Parse (Offline)** for instant rule-based extraction.
2. **Create Manually (`New Package`):** Pick Investor / Contractor from the Partner Directory, enter estimated price and **bid closing date** to automatically compute key SLA deadlines (clarification requests 3 business days prior, responses 2 business days prior, opening within 2 hours, award publication, etc.).
3. **Sample Data:** Ships with 2 synthetic packages (*7-stage IT Equipment Procurement* and *4-step Simplified Direct Appointment*), restorable anytime via **Export Dossier → Restore Demo Data**.

## 3. Dual-Role View & Task Details
- **Instant role filter:** Switch between **Both Roles**, **Investor**, or **Contractor** in the package header to show only tasks assigned to your side (`Both` tasks always remain visible).
- **4 deep management tabs:**
  - **7-Stage Roadmap:** Stage-grouped tasks with *2-Side Sync Points* and inline quick actions.
  - **Deliverable Checklist:** Consolidated list of required documents and attachment counts per step.
  - **SLA Deadlines & Guarantees:**
    - *Law 22/2023 Guarantee Calculator:* Computes **Bid Security** (1%–3%), **Performance Security** (2%–10%), and **minimum expiry date** (`E-HSDT Validity + 30 days` from closing date).
    - *SLA Countdown Table:* Highlights overdue (red) and due-soon (≤ 3 days, amber), with **Send SLA Reminder** to the PWA Notification Center and **Dashboard (`/`)**.
  - **History:** Real-time audit log of package edits, status changes, attachments, contract links, and AI reviews.

## 4. Connected Drafting, PDF Signing & Contract Studio
Click any task to open its detail **Slideover** with integrated actions:
- **Draft Decree 30 Documents:** Click **Draft** on template-enabled steps (E-HSMT clarification requests, reply letters, KQLCNT submissions, guarantee letters, negotiation minutes, etc.) to generate a formatted draft directly in **Editor (`/editor`)** and auto-attach it.
- **Attach & Digitally Sign PDF (`/viewer`):** Attach files from **Library (`/library`)**, **Editor**, or **e-GP URLs**. Click **Sign** on PDFs or Editor drafts (auto-converted to A4 PDF) to jump into **USB Token / `.p12` signing** (`/viewer`).
- **Hand off to Contract Studio (`/contracts`):** On negotiation/signing tasks (`INV-6.1`, `CON-6.1`, `SHORT-4.1`), click **Create / Open Contract Bundle** to transfer package info, price, and both parties into a full contract dossier.
- **AI E-HSMT / Risk Review:** Generate cross-check checklists, draft clarification questions, or summarize negotiation risks and save notes directly to the package.

## 5. Exports, Bundle Packaging & Cloud Sync
- **Excel Progress Report (`.xlsx`):** Creates a 2-sheet workbook (*Package Overview* and *Package-Adapted Checklist*) and saves a copy to `/library`.
- **Full Dossier Bundle (`.zip`):** Packages all `.docx` files, stage-sorted attachments (`01-...`, `02-...`), e-GP links, and AI review notes into one `.zip`.
- **Offline Storage & Cloud Sync:** Stored locally in `IndexedDB`. When signed in with Google, click **Cloud Sync** to merge history across devices.
