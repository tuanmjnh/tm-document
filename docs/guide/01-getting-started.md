# 01. Overview & Quick Start

Welcome to **TM Document** — a document studio for Vietnamese administrative formatting, multi-format document conversion, contract & bidding workflows, and PDF/Image tools that works smoothly even offline (PWA).

## Core Modules

| Module | Route | Main Capabilities |
| :--- | :--- | :--- |
| **Dashboard** | `/` | Quick launcher, bidding/SLA deadline tracker, active AI model selector, and global search |
| **Document Editor & Formatting** | `/editor` | Block-based editing with automated Decree 30/2020 compliance checks & fixes |
| **Viewer, Editor & PDF Signing** | `/viewer` | Open and edit PDF, DOCX, XLSX, Markdown, and HTML files, plus USB Token / `.p12` digital signing |
| **Contract Studio** | `/contracts` | Generate complete 3–5 document `.docx`/`.zip` bundles, track payment milestones, warranties & addenda |
| **Bidding Tracker** | `/bidding` | Track 7-stage standard / 4-step simplified workflows (Law 22/2023), guarantee calculators, Excel & ZIP exports |
| **Contractor Capacity** | `/capacity` | Manage similar contracts, personnel certificate expiry alerts, 3-year financials & E-HSDT exports |
| **Dispatch Book (In / Out)** | `/dispatch` | Decree 30 auto-numbering, SLA reply reminders, bidding links & one-click reply drafting |
| **Compare & Diff** | `/compare` | Compare wording and clause differences across document or contract versions |
| **Excel & E-HSMT Comparison** | `/excel` | Merge `.xlsx`/`.csv`, apply VN normalization, and compare E-HSMT vs. E-HSDT pricing tables |
| **Document Converter** | `/convert` | Convert between DOCX, Markdown, HTML, CSV, JSON, XML, PDF & AI OCR |
| **PDF & DOCX Tools** | `/pdf` | Merge, split, rotate, sign, stamp, add QR codes, and convert images to PDF |
| **Image & Icon Studio** | `/image` | Crop, resize, remove backgrounds, and generate PWA/Favicon/ICO icon packs |
| **Utilities** | `/utilities` | VI/EN spellcheck, text helpers, encoding, Hash/JWT tools, and icon library |
| **Library & Activity Log** | `/library` | Manage input/output files, restore from trash, and review task history |
| **Vietnamese Style Profiles** | `/profiles` | Manage formatting rule sets (Decree 30/2020, 05-HD/VPTW) and create custom profiles |
| **AI, Storage & PWA** | `/settings` | Configure AI/Storage providers, cloud backups, quota checks & PWA offline caching |

## Navigation & State Persistence
- Every module has its own dedicated URL route (e.g., `/editor`, `/convert`, `/settings`).
- Pressing **F5** (refresh) keeps you on the exact page and tab you were working on.
- **Light / Dark / System** theme and **Tiếng Việt / English** language settings are saved automatically from **Quick System Settings** in the top-right header.
