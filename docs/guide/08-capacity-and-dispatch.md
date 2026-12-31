# 08. Contractor Capacity, Dispatch Book & Extended Bidding Tools

Alongside the 7-stage workflow in [Bidding Tracker (`/bidding`)](/guide/07-bidding-tracker), **TM Document** provides 2 dedicated modules and 3 workflow upgrades covering E-HSDT preparation, administrative correspondence, and contract settlement.

---

## 1. Contractor Capacity Profile (`/capacity`)

Centralized repository of reusable qualification evidence across E-HSDT submissions:

- **Similar Contracts**: Store contract number, investor, sector, role (independent / lead JV / JV member / subcontractor), share `%`, value, and scanned acceptance certificates from `/library`. The app automatically calculates attributed value by share percentage.
- **Key Personnel & Certificate Alerts**: Automatically highlights professional certificates **expiring within 30 days** or **already expired** so renewals happen before bid closing.
- **Financial Capacity & Credit**: Summarize 3–5 years of revenue, net assets, after-tax profit, bank credit commitments, and tax compliance status.
- **Instant Exports**:
  - **Export E-HSDT Workbook (`.xlsx`)**: 4 sheets (*Overview*, *Similar Contracts*, *Key Personnel*, *Financial Capacity*).
  - **Export Word (`.docx`)** or **Open in Editor** to insert directly into bid submissions.

---

## 2. Incoming / Outgoing Dispatch Book (`/dispatch`)

Manage administrative correspondence and E-HSMT/E-HSDT clarification letters under **Decree 30/2020/NĐ-CP**:

- **Yearly Auto-Numbering**: Separate Incoming (`ĐẾN-01/2026`) and Outgoing (`ĐI-01/2026`) registers with suggested outgoing document numbers/symbols.
- **SLA Deadline Monitoring**: Top banner alerts highlight overdue items or letters requiring a response within 7 days.
- **3-Way Linking**: Link correspondence directly to **E-TBMT codes (`/bidding`)**, **Editor drafts (`/editor`)**, and **scanned PDFs (`/viewer`)**.
- **One-Click Reply Drafting**: Click **Reply** on any incoming letter to generate a Decree 30 reply referencing the original code and open it in `/editor`.
- **Export Dispatch Register (`.xlsx`)**: Export both Incoming and Outgoing books to Excel and save to `/library`.

---

## 3. E-HSMT vs. E-HSDT Price Table Comparison (`/excel`)

In **Excel & VN Normalization (`/excel`)**, select the **E-HSMT / E-HSDT Comparison** tab:

1. Upload the reference BOQ / bidding schedule (E-HSMT) and the bidder's pricing sheet (E-HSDT), or click **Load 2 Demo Tables** to try immediately.
2. Columns (*Code, Item Name, Unit, Quantity, Unit Price, Total*) are auto-detected and checked across 4 anomaly types:
   - `Quantity Mismatch` (`E-HSDT Qty != E-HSMT Qty`)
   - `Math Error` (`Declared Total != Qty × Unit Price`)
   - `Missing in Bid` (present in E-HSMT but omitted by bidder)
   - `Extra Row` (item outside E-HSMT scope)
3. Export a **Bid Comparison Report (`.xlsx`)** containing variance summaries and detailed row-by-row flags.

---

## 4. Disbursement, Warranty & Contract Addenda (`/contracts`)

Inside **Contract Studio (`/contracts`)**, every contract dossier includes a **Disbursement (%)** action:

- **Initialize a standard schedule (30% / 50% / 20%)** or add/edit custom advance, interim, and final settlement milestones.
- Track milestone status (`Planned` / `Invoiced` / `Paid`) to roll up disbursed amounts automatically.
- Track **Warranty duration** (months & expiry date).
- When creating an **Adjustment Addendum**, the app stores the original value to calculate the exact contract value delta.

---

## 5. Quick Bidding & Party Variable Insert in Editor (`/editor`)

On the **Document Editor (`/editor`)** toolbar, click **Insert Bidding** to select a package from `/bidding` and/or a partner from `/contracts`, auto-filling *Issuing Agency, Recipient, and Subject* and inserting a formatted package summary block into the Decree 30 document body.
