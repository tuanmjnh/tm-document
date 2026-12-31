# COMPREHENSIVE BIDDING WORKFLOW MASTER DATA (INVESTOR & CONTRACTOR)

> **Legal Basis:** Vietnam Law on Bidding No. 22/2023/QH15 and Decree No. 24/2024/NĐ-CP.  
> **Purpose:** Source master data for the Next.js application to visualize procurement stages, cross-check required deliverables (Checklists), and track task progress for both roles.

---

## PART 1: CORE CATALOGS (ENUMS / FILTERS)

Used for filters, classification tags, and package configuration when creating projects in the app.

### 1.1. Package Type (`package_type`)
| Code | Display Name | Key Acceptance / Deliverable Characteristics |
| :--- | :--- | :--- |
| `GOODS` | Goods Procurement | CO/CQ, Packing List, Delivery & Installation Handover Minutes, Warranty |
| `CONSTRUCTION` | Construction Works | As-built dossier, Site construction log, Input material inspection, As-built drawings |
| `CONSULTING` | Consulting Services | Technical reports, Design dossiers, Method statements, Professional practice certificates |
| `NON_CONSULTING` | Non-Consulting Services | Periodic volume confirmation minutes, SLA (Service Level Agreement) logs |
| `MIXED` | Mixed Packages (EP, EC, PC, EPC) | Combined design + goods + construction as-built dossiers |

### 1.2. Selection Method (`selection_method`)
* `OPEN_BIDDING`: Open Bidding (most common; follows full 7-stage lifecycle).
* `COMPETITIVE_OFFERING`: Competitive Offering (smaller, standardized packages).
* `DIRECT_APPOINTMENT`: Direct Appointment (standard or simplified 4-step workflow).
* `LIMITED_BIDDING`: Limited Bidding (high/specialized technical requirements).
* `DIRECT_PROCUREMENT`: Direct Procurement.

### 1.3. Contract Type (`contract_type`)
* `LUMP_SUM`: Lump-sum contract.
* `FIXED_UNIT_PRICE`: Fixed unit-price contract.
* `ADJUSTABLE_UNIT_PRICE`: Adjustable unit-price contract.
* `TIME_BASED`: Time-based contract.
* `OUTPUT_BASED`: Output-based contract.

### 1.4. Task Status (`task_status`)
* `TODO`: Not started
* `IN_PROGRESS`: In progress
* `REVIEWING`: Pending appraisal / approval
* `COMPLETED`: Completed
* `BLOCKED`: Blocked / Under clarification / Petition raised

---

## PART 2: DETAILED 7-STAGE WORKFLOW (DUAL-ROLE)

Standardized for **e-Bidding** on Vietnam's National e-Procurement System (`e-GP`).

### STAGE 1: INVESTMENT PREPARATION & CONTRACTOR SELECTION PLAN (`KHLCNT`)
* **Goal:** Lock project approval, funding source, estimated package price, and publish the procurement plan.
* **2-Side Sync Point:** Investor publishes `KHLCNT` on `e-GP` → Contractor spots upcoming opportunities and prepares early.

#### Investor Side (`INVESTOR`)
- [ ] **INV-1.1:** Prepare, appraise, and approve the Investment Project or Procurement Estimate.
  * *Deliverable:* Project Approval Decision / Procurement Estimate Approval Decision.
- [ ] **INV-1.2:** Collect quotations and perform price appraisal to establish the package estimate.
  * *Deliverable:* Valuation Certificate or Quotation Summary Minutes.
- [ ] **INV-1.3:** Prepare, appraise, and approve the Contractor Selection Plan (`KHLCNT`).
  * *Deliverable:* Submission, Appraisal Report, `KHLCNT` Approval Decision.
- [ ] **INV-1.4:** Publish `KHLCNT` on `e-GP` (within 05 business days of approval).
  * *Deliverable:* Public `KHLCNT` code on `e-GP`.

#### Contractor Side (`CONTRACTOR`)
- [ ] **CON-1.1:** Monitor `e-GP` for `KHLCNT` plans matching company capability.
  * *Deliverable:* Potential opportunity list (Pipeline).
- [ ] **CON-1.2:** Perform preliminary Go / No-Go assessment based on estimated price, funding, and timeline.
  * *Deliverable:* Opportunity screening sheet.
- [ ] **CON-1.3:** Audit and update company qualification profile on `e-GP` (financial statements, similar contracts, key personnel, equipment).
  * *Deliverable:* Valid, active `e-GP` account with no fee arrears or lock.

---

### STAGE 2: SELECTION PREPARATION (`E-HSMT` DRAFTING)
* **Goal:** Build transparent, fair bidding criteria without restrictive requirements.
* **2-Side Sync Point:** No direct interaction yet (Investor prepares internally; Contractor prepares resources/consortium).

#### Investor Side (`INVESTOR`)
- [ ] **INV-2.1:** Form the Expert Evaluation Team (members holding valid procurement certificates) or retain a procurement consultant.
  * *Deliverable:* Decision forming the Expert Team / Consulting Contract.
- [ ] **INV-2.2:** Draft the Bidding Documents (`E-HSMT`) covering qualification criteria, technical requirements, bid forms, and contract conditions.
  * *Deliverable:* Draft `E-HSMT`.
- [ ] **INV-2.3:** Appraise and approve `E-HSMT`.
  * *Deliverable:* `E-HSMT` Appraisal Report and Approval Decision.

#### Contractor Side (`CONTRACTOR`)
- [ ] **CON-2.1:** Identify joint-venture partners or manufacturers/suppliers (obtain Manufacturer Authorization Letters for goods packages).
  * *Deliverable:* Preliminary JV agreement / Supplier input quotations.
- [ ] **CON-2.2:** Verify bank credit facility limits to issue the Bid Security smoothly.
  * *Deliverable:* Credit / guarantee limit confirmation.

---

### STAGE 3: SELECTION EXECUTION (PUBLICATION, SUBMISSION & BID OPENING)
* **Goal:** Publicly invite bids, receive submissions, and open bids transparently.
* **Minimum `E-HSDT` Preparation Window:** 18 days (domestic open bidding), 09 days (competitive offering / small packages).
* **2-Side Sync Point:** `E-HSMT` Q&A clarifications on `e-GP` → `E-HSDT` submission → Automated bid opening.

#### Investor Side (`INVESTOR`)
- [ ] **INV-3.1:** Publish Invitation for Bids (`E-TBMT`) and release `E-HSMT` free of charge on `e-GP`.
  * *Deliverable:* Public `E-TBMT` code.
- [ ] **INV-3.2:** Receive `E-HSMT` clarification requests and publish responses (at least 02 business days prior to bid closing).
  * *Deliverable:* Clarification Notice / `E-HSMT` Amendment Decision (if any).
- [ ] **INV-3.3:** Execute automated bid opening immediately after closing (within 02 hours).
  * *Deliverable:* Electronic Bid Opening Minutes (`E-BMT`).

#### Contractor Side (`CONTRACTOR`)
- [ ] **CON-3.1:** Download `E-HSMT` and break down legal, capacity, technical, and financial requirements.
  * *Deliverable:* Bid preparation task sheet (`E-HSDT` Checklist).
- [ ] **CON-3.2:** Submit clarification requests on `e-GP` (at least 03 business days prior to bid closing) if ambiguities exist.
  * *Deliverable:* Clarification request letter on `e-GP`.
- [ ] **CON-3.3:** Prepare Bid Security (electronic bank guarantee or bid-securing declaration depending on package value).
  * *Deliverable:* Valid Bid Security letter (correct amount and validity period).
- [ ] **CON-3.4:** Finalize and cross-check `E-HSDT` (especially bid price, discounts, and eligibility) and submit before closing deadline.
  * *Deliverable:* Successful `E-HSDT` submission receipt on `e-GP`.
- [ ] **CON-3.5:** Review bid opening minutes and archive competitor pricing positions.
  * *Deliverable:* Archived Bid Opening Minutes.

---

### STAGE 4: `E-HSDT` EVALUATION, DOCUMENT VERIFICATION & NEGOTIATION
* **Goal:** Evaluate bids objectively, verify original supporting documents, and finalize contract details.
* **2-Side Sync Point:** Investor requests `E-HSDT` clarification → Contractor responds on time → Original verification & negotiation.

#### Investor Side (`INVESTOR`)
- [ ] **INV-4.1:** Expert Team evaluates `E-HSDT` in sequence: Eligibility → Capacity & Experience → Technical → Financial (or 1-stage 2-envelope).
  * *Deliverable:* Detailed Expert Team scoring sheets.
- [ ] **INV-4.2:** Issue `E-HSDT` clarification requests on `e-GP` if evidence is missing or unclear.
  * *Deliverable:* Official `E-HSDT` Clarification Request letter.
- [ ] **INV-4.3:** Invite the first-ranked bidder to present original documents for verification (original similar contracts, diplomas, financial statements).
  * *Deliverable:* Document Verification Minutes.
- [ ] **INV-4.4:** Conduct contract negotiation (mandatory for consulting/mixed; optional for goods/works).
  * *Deliverable:* Contract Negotiation Minutes.
- [ ] **INV-4.5:** Finalize the `E-HSDT` Evaluation Report for approval.
  * *Deliverable:* `E-HSDT` Evaluation Report.

#### Contractor Side (`CONTRACTOR`)
- [ ] **CON-4.1:** Check `e-GP` notifications daily and answer clarification requests within the prescribed window (typically at least 03 business days).
  * *Deliverable:* Explanatory response and supplemental files on `e-GP`.
- [ ] **CON-4.2:** Prepare all originals / notarized copies for document verification per the invitation letter.
  * *Deliverable:* Original verification dossier + signed Verification Minutes.
- [ ] **CON-4.3:** Participate in contract negotiation (confirm schedule, payment terms, personnel, warranty without altering winning price).
  * *Deliverable:* Signed Contract Negotiation Minutes.

---

### STAGE 5: APPRAISAL, APPROVAL & PUBLICATION OF AWARD RESULTS (`KQLCNT`)
* **Goal:** Officially announce the winning bidder and handle petitions (if any).
* **2-Side Sync Point:** Investor publishes `KQLCNT` → Winning contractor accepts award (or unsuccessful bidders submit petitions).

#### Investor Side (`INVESTOR`)
- [ ] **INV-5.1:** Appraise Contractor Selection Results (`KQLCNT`).
  * *Deliverable:* `KQLCNT` Appraisal Report.
- [ ] **INV-5.2:** Approve Contractor Selection Results (`KQLCNT`).
  * *Deliverable:* `KQLCNT` Approval Decision.
- [ ] **INV-5.3:** Publish `KQLCNT` on `e-GP` (within 05 business days) and issue the Notification of Acceptance & Award.
  * *Deliverable:* Award Notice on `e-GP`.
- [ ] **INV-5.4:** Resolve petitions from unsuccessful bidders (if raised within 10 days of `KQLCNT` publication).
  * *Deliverable:* Petition response letter.

#### Contractor Side (`CONTRACTOR`)
- [ ] **CON-5.1:** *(If awarded)* Submit written acceptance of contract award on time.
  * *Deliverable:* Letter of Award Acceptance.
- [ ] **CON-5.2:** *(If unsuccessful)* Review award rationale; submit petition if warranted and request release of Bid Security.
  * *Deliverable:* Petition letter (if any) / Bid Security release confirmation.

---

### STAGE 6: CONTRACT FINALIZATION, SIGNING & EXECUTION
* **Goal:** Execute the binding contract and deliver on schedule and quality.
* **2-Side Sync Point:** Performance Security submission → Contract signing → Coordinated execution, progress reporting & addenda.

#### Investor Side (`INVESTOR`)
- [ ] **INV-6.1:** Verify validity of Contractor's Performance Security (2%–10% of contract value).
  * *Deliverable:* Original Performance Security letter.
- [ ] **INV-6.2:** Finalize and sign the formal Contract; publish contract info on `e-GP`.
  * *Deliverable:* Signed & stamped Economic Contract.
- [ ] **INV-6.3:** Disburse advance payment (if specified and backed by Advance Payment Guarantee).
  * *Deliverable:* Advance payment bank transfer order.
- [ ] **INV-6.4:** Supervise progress and quality (in-house or via Supervision Consultant) and process addenda if needed.
  * *Deliverable:* Supervision log, periodic inspection minutes, Contract Addendum (if any).

#### Contractor Side (`CONTRACTOR`)
- [ ] **CON-6.1:** Arrange bank Performance Security (and Advance Guarantee if applicable) before contract effective date.
  * *Deliverable:* Performance Security letter.
- [ ] **CON-6.2:** Review penalty, acceptance, and payment clauses carefully and sign the formal Contract.
  * *Deliverable:* Executed Contract copy.
- [ ] **CON-6.3:** Execute deliverables (procurement, installation, construction, consulting reports) per committed schedule.
  * *Deliverable:* Periodic progress reports, CO/CQ certificates, field minutes.

---

### STAGE 7: ACCEPTANCE, SETTLEMENT & CONTRACT LIQUIDATION
* **Goal:** Confirm fulfillment of obligations, disburse 100% of value, and transition to warranty phase.
* **2-Side Sync Point:** Joint acceptance → Invoicing & payment → Liquidation → Warranty tracking.

#### Investor Side (`INVESTOR`)
- [ ] **INV-7.1:** Conduct quantity/quality acceptance (staged or final) and accept handover of assets/works.
  * *Deliverable:* Acceptance & Handover Minutes.
- [ ] **INV-7.2:** Verify settlement dossier and disburse payment within contractual terms.
  * *Deliverable:* Settlement package and bank transfer receipts.
- [ ] **INV-7.3:** Sign Contract Liquidation Minutes and release Performance Security (once warranty obligations commence).
  * *Deliverable:* Liquidation Minutes and Guarantee Release letter.
- [ ] **INV-7.4:** Evaluate contractor performance and publish contract completion details on `e-GP` (where applicable).
  * *Deliverable:* Archived project dossier.

#### Contractor Side (`CONTRACTOR`)
- [ ] **CON-7.1:** Compile quality documentation (CO/CQ, as-built drawings, manuals, training records) and request acceptance.
  * *Deliverable:* Complete handover / as-built dossier.
- [ ] **CON-7.2:** Submit payment request and issue valid electronic VAT invoice.
  * *Deliverable:* Payment request and VAT invoice.
- [ ] **CON-7.3:** Submit Warranty Guarantee (or retainage) and sign Contract Liquidation Minutes.
  * *Deliverable:* Warranty Guarantee letter and Liquidation Minutes.
- [ ] **CON-7.4:** Track scheduled warranty service and resolve defects until expiry to recover the guarantee/retainage.
  * *Deliverable:* Warranty Expiry Confirmation Minutes.

---

## PART 3: SIMPLIFIED WORKFLOW (SIMPLIFIED DIRECT APPOINTMENT)

Used when `selection_method = DIRECT_APPOINTMENT` for eligible small-threshold packages under current regulations. Reduced to **4 steps**:

1. **Step 1 (Investor):** Prepare & approve Estimate and `KHLCNT` → Identify 1 qualified contractor.
2. **Step 2 (Both Sides):** Investor sends draft contract → Both parties negotiate scope, price, and schedule.
3. **Step 3 (Investor):** Approve Direct Appointment Result → Publish result on `e-GP`.
4. **Step 4 (Both Sides):** Sign contract → Execute → Accept, pay, and liquidate.

---

## PART 4: SUGGESTED NEXT.JS DATA MODEL (TYPESCRIPT SCHEMA)

This master data maps directly into TypeScript/JSON to drive a **dual-role Swimlane Timeline** or **Kanban Board** in Next.js:

```typescript
export type RoleType = 'INVESTOR' | 'CONTRACTOR';
export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'REVIEWING' | 'COMPLETED' | 'BLOCKED';

export interface BiddingTask {
  id: string;                 // e.g., "INV-3.1", "CON-3.4"
  stageId: number;            // 1 to 7
  role: RoleType;             // Investor or Contractor
  title: string;              // Task title
  description?: string;       // Detailed notes / legal guidance
  deliverable: string;        // Mandatory output artifact
  status: TaskStatus;         // Progress status in app
  dueDate?: string;           // Deadline (ISO Date)
  assignee?: string;          // Responsible owner
  attachments?: string[];     // Attached file links (PDF, DOCX)
}

export interface BiddingStage {
  id: number;                 // 1 to 7
  name: string;               // Stage name
  goal: string;               // Stage objective
  syncPoint: string;          // 2-side interaction point
  slaDays?: number;           // Statutory duration (if any)
  tasks: BiddingTask[];       // Tasks for both roles
}

export interface BiddingProject {
  id: string;
  packageCode: string;        // E-TBMT or package code
  packageName: string;
  packageType: 'GOODS' | 'CONSTRUCTION' | 'CONSULTING' | 'NON_CONSULTING' | 'MIXED';
  selectionMethod: 'OPEN_BIDDING' | 'COMPETITIVE_OFFERING' | 'DIRECT_APPOINTMENT' | 'LIMITED_BIDDING';
  contractType: 'LUMP_SUM' | 'FIXED_UNIT_PRICE' | 'ADJUSTABLE_UNIT_PRICE' | 'TIME_BASED';
  estimatedPrice: number;     // Estimated package value (VND)
  currentViewRole: RoleType | 'BOTH'; // Active UI filter
  stages: BiddingStage[];
}
```