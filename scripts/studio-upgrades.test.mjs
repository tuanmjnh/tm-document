import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const base = path.join(ROOT, specifier.slice(2));
      for (const candidate of [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
        if (fs.existsSync(candidate)) {
          return { url: pathToFileURL(candidate).href, shortCircuit: true };
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  parseBidNumeric,
  compareBidPriceSheets,
  buildBidComparisonSheets,
  createDemoBidComparisonSpreadsheets,
} = await import('../shared/excel/bid-compare.ts');

const {
  ContractCaseSchema,
  buildDefaultContractMilestones,
  computeContractSettlementSummary,
} = await import('../shared/contracts/schema.ts');

const {
  createDemoCapacityProfile,
  computeCapacitySummary,
  getPersonnelCertExpiryStatus,
  buildEhsmtCapacityExportSheets,
  buildEhsmtCapacityDocModel,
} = await import('../shared/capacity/schema.ts');

const {
  createDemoDispatchRecords,
  formatNextDispatchNumber,
  collectDispatchDeadlines,
  computeDispatchSummary,
  buildDispatchBookSheets,
  buildReplyDocModelFromDispatch,
} = await import('../shared/dispatch/schema.ts');

const { DocModelSchema } = await import('../shared/docmodel/schema.ts');

// ============================================================================
// 1. EXCEL BID COMPARISON TESTS
// ============================================================================

test('parseBidNumeric handles Vietnamese thousand dots and commas cleanly', () => {
  assert.equal(parseBidNumeric('1.250.000'), 1250000);
  assert.equal(parseBidNumeric('1,250,000 VND'), 1250000);
  assert.equal(parseBidNumeric('12,5'), 12.5);
  assert.equal(parseBidNumeric(''), 0);
});

test('compareBidPriceSheets flags QTY_MISMATCH, MATH_ERROR, MISSING_IN_BID, and EXTRA_IN_BID', async () => {
  const { ehsmt, ehsdt } = await createDemoBidComparisonSpreadsheets();
  const result = compareBidPriceSheets(ehsmt.sheets[0], ehsdt.sheets[0]);

  assert.equal(result.summary.totalRefRows, 4);
  assert.equal(result.summary.totalBidRows, 4);
  assert.equal(result.summary.matchedCount, 1);
  assert.equal(result.summary.qtyMismatchCount, 1);
  assert.equal(result.summary.mathErrorCount, 1);
  assert.equal(result.summary.missingCount, 1);
  assert.equal(result.summary.extraCount, 1);
  assert.ok(result.summary.varianceAmount !== 0);

  const exportSheets = buildBidComparisonSheets(result);
  assert.equal(exportSheets.length, 2);
  assert.equal(exportSheets[0].name, 'Tong_Hop_Doi_Chieu');
  assert.equal(exportSheets[1].name, 'Chi_Tiet_Sai_Lech');
});

// ============================================================================
// 2. CONTRACT SETTLEMENT, WARRANTY & ADDENDUM DELTA TESTS
// ============================================================================

test('buildDefaultContractMilestones creates 30/50/20 schedule totaling grossTotal', () => {
  const milestones = buildDefaultContractMilestones(1_000_000_000);
  assert.equal(milestones.length, 3);
  const sum = milestones.reduce((acc, m) => acc + m.amount, 0);
  assert.equal(sum, 1_000_000_000);
  assert.equal(milestones[0].percent, 30);
  assert.equal(milestones[2].percent, 20);
});

test('computeContractSettlementSummary computes disbursement %, remaining amount & addendum delta', () => {
  const sample = ContractCaseSchema.parse({
    id: 'case-test-settle',
    packId: 'pack-demo',
    title: 'Hợp đồng mua sắm thử nghiệm',
    meta: {
      contractNumber: '10/2026/HĐ',
      location: 'Hà Nội',
      paidAmount: 0,
      dateFormat: 'dd/mm/yyyy',
      numberFormat: 'auto',
      currencyCode: 'VND',
      currencyUnitLabel: 'đồng',
      currencyShortSymbol: 'đ',
      currencyWordUnit: 'đồng',
    },
    partyA: { id: 'a', role: 'client', name: 'Bên A' },
    partyB: { id: 'b', role: 'self', name: 'Bên B' },
    items: [
      { id: 'i1', stt: 1, name: 'Thiết bị X', unit: 'Bộ', quantity: 10, unitPrice: 100_000_000 },
    ],
    dates: { signDate: '2026-03-01' },
    adjustmentOriginalTotal: 800_000_000,
    warrantyMonths: 24,
    paymentMilestones: [
      { id: 'm1', title: 'Đợt 1', percent: 30, amount: 300_000_000, status: 'paid' },
      { id: 'm2', title: 'Đợt 2', percent: 50, amount: 500_000_000, status: 'invoiced' },
      { id: 'm3', title: 'Đợt 3', percent: 20, amount: 200_000_000, status: 'planned' },
    ],
    createdAt: '2026-03-01T00:00:00Z',
    updatedAt: '2026-03-01T00:00:00Z',
  });

  const summary = computeContractSettlementSummary(sample);
  assert.equal(summary.totalValue, 1_000_000_000);
  assert.equal(summary.paidAmount, 300_000_000);
  assert.equal(summary.invoicedAmount, 500_000_000);
  assert.equal(summary.remainingAmount, 700_000_000);
  assert.equal(summary.paidPercent, 30);
  assert.equal(summary.adjustmentDelta, 200_000_000);
  assert.equal(summary.adjustmentDeltaPct, 25);
  assert.ok(summary.warrantyEndDate);
});

// ============================================================================
// 3. CONTRACTOR CAPACITY TESTS
// ============================================================================

test('contractor capacity summary, cert expiry alerts & E-HSDT export schemas work accurately', () => {
  const profile = createDemoCapacityProfile();
  const summary = computeCapacitySummary(profile);

  assert.equal(summary.totalContracts, 3);
  assert.equal(summary.completedContracts, 2);
  assert.equal(summary.totalPersonnel, 3);
  assert.equal(summary.expiringCertCount, 1); // Lê Thị Thu Hà expires in 14 days
  assert.equal(summary.fiscalYearsCount, 3);
  assert.ok(summary.maxSingleContractVnd >= 2_350_000_000);

  const expiredCheck = getPersonnelCertExpiryStatus(
    { expiryDate: '2020-01-01' },
    new Date('2026-06-01T00:00:00Z')
  );
  assert.equal(expiredCheck.status, 'expired');

  const sheets = buildEhsmtCapacityExportSheets(profile);
  assert.equal(sheets.length, 4);
  assert.deepEqual(
    sheets.map((s) => s.name),
    ['Tong_Quan_Nang_Luc', 'Hop_Dong_Tuong_Tu', 'Nhan_Su_Chu_Chot', 'Nang_Luc_Tai_Chinh']
  );

  const docModel = buildEhsmtCapacityDocModel(profile);
  assert.doesNotThrow(() => DocModelSchema.parse(docModel));
});

// ============================================================================
// 4. DISPATCH BOOK TESTS
// ============================================================================

test('dispatch auto-numbering, deadline alerts, reply DocModel, and Excel sheets work properly', () => {
  const fixedNow = new Date('2027-06-15T08:00:00Z');
  const year = 2027;
  const records = createDemoDispatchRecords(fixedNow);

  const nextIn = formatNextDispatchNumber(records, 'incoming', year, 'MK');
  assert.equal(nextIn.nextSeq, 4);
  assert.equal(nextIn.registerCode, `ĐẾN-04/${year}`);

  const nextOut = formatNextDispatchNumber(records, 'outgoing', year, 'MK');
  assert.equal(nextOut.nextSeq, 3);
  assert.equal(nextOut.suggestedSymbol, `03/${year}/CV-MK`);

  const summary = computeDispatchSummary(records, fixedNow);
  assert.equal(summary.incomingCount, 3);
  assert.equal(summary.outgoingCount, 2);
  assert.equal(summary.overdueCount, 1);

  const deadlines = collectDispatchDeadlines(records, fixedNow);
  assert.ok(deadlines.length >= 2);
  assert.equal(deadlines[0].isOverdue, true);

  const sheets = buildDispatchBookSheets(records);
  assert.equal(sheets.length, 2);
  assert.equal(sheets[0].rows.length, 4); // header + 3 incoming
  assert.equal(sheets[1].rows.length, 3); // header + 2 outgoing

  const replyDraft = buildReplyDocModelFromDispatch(records[0], nextOut.suggestedSymbol);
  assert.doesNotThrow(() => DocModelSchema.parse(replyDraft.model));
  assert.equal(replyDraft.model.meta.vn?.soKyHieu, nextOut.suggestedSymbol);
});

test('dispatch demo records and auto-numbering stay consistent across year boundaries', () => {
  // Case 1: Early January (2027-01-02) where all offsets (-2 to -18 days) fall in December 2026
  const jan2 = new Date('2027-01-02T08:00:00Z');
  const jan2Records = createDemoDispatchRecords(jan2);
  for (const r of jan2Records) {
    assert.ok(
      r.registerCode.endsWith(`/${r.receivedOrSentDate.slice(0, 4)}`),
      `registerCode ${r.registerCode} should match year of ${r.receivedOrSentDate}`
    );
    if (r.direction === 'outgoing') {
      assert.ok(r.documentSymbol.includes(`/${r.receivedOrSentDate.slice(0, 4)}/`));
    }
  }
  assert.equal(formatNextDispatchNumber(jan2Records, 'incoming', 2026, 'MK').nextSeq, 4);
  assert.equal(formatNextDispatchNumber(jan2Records, 'incoming', 2027, 'MK').nextSeq, 1);
  assert.equal(formatNextDispatchNumber(jan2Records, 'outgoing', 2026, 'MK').nextSeq, 3);
  assert.equal(formatNextDispatchNumber(jan2Records, 'outgoing', 2027, 'MK').nextSeq, 1);

  // Case 2: Mid-early January (2027-01-05) splitting records across 2026 and 2027
  const jan5 = new Date('2027-01-05T08:00:00Z');
  const jan5Records = createDemoDispatchRecords(jan5);
  for (const r of jan5Records) {
    assert.ok(r.registerCode.endsWith(`/${r.receivedOrSentDate.slice(0, 4)}`));
  }
  // incoming: -18 (2026-12-18), -9 (2026-12-27), -4 (2027-01-01)
  assert.equal(formatNextDispatchNumber(jan5Records, 'incoming', 2026, 'MK').nextSeq, 3);
  assert.equal(formatNextDispatchNumber(jan5Records, 'incoming', 2027, 'MK').nextSeq, 2);
  // outgoing: -7 (2026-12-29), -2 (2027-01-03)
  assert.equal(formatNextDispatchNumber(jan5Records, 'outgoing', 2026, 'MK').nextSeq, 2);
  assert.equal(formatNextDispatchNumber(jan5Records, 'outgoing', 2027, 'MK').nextSeq, 2);

  // No duplicate register codes across the generated set
  const codes = jan5Records.map((r) => r.registerCode);
  assert.equal(new Set(codes).size, codes.length);
});
