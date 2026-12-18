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
  BiddingProjectSchema,
  collectUpcomingBiddingDeadlines,
  computeBiddingGuarantees,
  computeBiddingProgress,
  computeSuggestedTaskDueDate,
  formatBiddingMoney,
  getTaskDeliverableForPackage,
  parseEtbmtTextFallback,
} = await import('../shared/bidding/schema.ts');

const {
  applyBidClosingDateToStages,
  buildBiddingDraftDocModel,
  buildStagesForProject,
  createDemoBiddingProjects,
  createNewBiddingProject,
} = await import('../shared/bidding/master-data.ts');

const { buildBiddingChecklistSheets } = await import('../shared/bidding/export-engine.ts');

const { DocModelSchema } = await import('../shared/docmodel/schema.ts');

test('standard open bidding generates full 7 stages with both Investor (INV-*) and Contractor (CON-*) tracks', () => {
  const project = createNewBiddingProject({
    packageCode: 'IB2600099900',
    packageName: 'Gói thầu mua sắm thiết bị văn phòng 2026',
    packageType: 'GOODS',
    selectionMethod: 'OPEN_BIDDING',
    shortenedProcess: false,
    contractType: 'LUMP_SUM',
    estimatedPrice: 1_200_000_000,
    bidClosingDate: '2026-06-30',
    investorName: 'Ban Quản lý Dự án A',
    contractorName: 'Công ty TNHH B',
  });

  const parsed = BiddingProjectSchema.parse(project);
  assert.equal(parsed.stages.length, 7);
  assert.equal(parsed.shortenedProcess, false);
  assert.ok(Array.isArray(parsed.auditLog) && parsed.auditLog.length >= 1);

  const allTaskIds = parsed.stages.flatMap((s) => s.tasks.map((t) => t.id));
  assert.ok(allTaskIds.includes('INV-1.1'));
  assert.ok(allTaskIds.includes('CON-1.1'));
  assert.ok(allTaskIds.includes('INV-7.4'));
  assert.ok(allTaskIds.includes('CON-7.4'));

  // Suggested due dates around bid closing date should be computed cleanly
  const con32 = parsed.stages.flatMap((s) => s.tasks).find((t) => t.id === 'CON-3.2');
  assert.equal(con32?.dueDate, '2026-06-27');
});

test('direct appointment shortened vs standard switches cleanly between 4-step and 7-stage workflows', () => {
  const shortened = buildStagesForProject('DIRECT_APPOINTMENT', true, '2026-07-15');
  assert.equal(shortened.length, 4);
  const shortIds = shortened.flatMap((s) => s.tasks.map((t) => t.id));
  assert.ok(shortIds.includes('SHORT-1.1'));
  assert.ok(shortIds.includes('SHORT-4.2'));
  assert.ok(!shortIds.includes('INV-1.1'));

  const standardDirect = buildStagesForProject('DIRECT_APPOINTMENT', false, '2026-07-15');
  assert.equal(standardDirect.length, 7);
  assert.ok(standardDirect[0].tasks.some((t) => t.id === 'INV-1.1'));
});

test('computeBiddingProgress calculates status counts, role progress, and attachments accurately', () => {
  const project = createNewBiddingProject({
    packageName: 'Gói kiểm tra tiến độ',
    packageType: 'CONSTRUCTION',
    selectionMethod: 'DIRECT_APPOINTMENT',
    shortenedProcess: true,
    contractType: 'LUMP_SUM',
    estimatedPrice: 500_000_000,
    investorName: 'Chủ đầu tư X',
    contractorName: 'Nhà thầu Y',
  });

  const tasks = project.stages.flatMap((s) => s.tasks);
  assert.equal(tasks.length, 9);

  tasks[0].status = 'COMPLETED'; // INV
  tasks[1].status = 'IN_PROGRESS'; // INV
  tasks[2].status = 'COMPLETED'; // CON
  tasks[3].status = 'REVIEWING'; // INV
  tasks[4].status = 'BLOCKED'; // BOTH
  tasks[4].attachments.push({
    id: 'att-1',
    source: 'external',
    name: 'Bien ban thuong thao',
    addedAt: new Date().toISOString(),
  });

  const progress = computeBiddingProgress(project);
  assert.equal(progress.totalTasks, 9);
  assert.equal(progress.completedTasks, 2);
  assert.equal(progress.inProgressTasks, 1);
  assert.equal(progress.reviewingTasks, 1);
  assert.equal(progress.blockedTasks, 1);
  assert.equal(progress.todoTasks, 4);
  assert.equal(progress.percent, 22);
  assert.equal(progress.attachedDeliverablesCount, 1);
  assert.equal(progress.investorDone, 1);
  assert.equal(progress.contractorDone, 1);
});

test('getTaskDeliverableForPackage adapts output requirements by packageType (Goods vs Construction vs Consulting)', () => {
  const sampleTask = {
    deliverable: 'Biên bản nghiệm thu bàn giao',
    packageDeliverables: {
      GOODS: 'CO/CQ bản gốc, Packing List, Bảo hành',
      CONSTRUCTION: 'Hồ sơ hoàn công, Nhật ký thi công',
    },
  };

  const goodsText = getTaskDeliverableForPackage(sampleTask, 'GOODS');
  assert.ok(goodsText.includes('CO/CQ bản gốc'));

  const constructionText = getTaskDeliverableForPackage(sampleTask, 'CONSTRUCTION');
  assert.ok(constructionText.includes('Hồ sơ hoàn công'));

  const consultingText = getTaskDeliverableForPackage(sampleTask, 'CONSULTING');
  assert.equal(consultingText, 'Biên bản nghiệm thu bàn giao');
});

test('computeSuggestedTaskDueDate, applyBidClosingDateToStages, and formatBiddingMoney behave deterministically', () => {
  assert.equal(computeSuggestedTaskDueDate('2026-06-20', -3), '2026-06-17');
  assert.equal(computeSuggestedTaskDueDate('2026-06-20', 0), '2026-06-20');
  assert.equal(computeSuggestedTaskDueDate('2026-06-20', 10), '2026-06-30');
  assert.equal(computeSuggestedTaskDueDate('', 5), undefined);
  assert.equal(computeSuggestedTaskDueDate('invalid-date', 5), undefined);

  const stages = buildStagesForProject('OPEN_BIDDING', false);
  const updated = applyBidClosingDateToStages(stages, '2026-08-15');
  const stage3Inv = updated.find((s) => s.id === 3)?.tasks.find((t) => t.id === 'INV-3.1');
  assert.ok(stage3Inv?.dueDate, 'Stage 3 task should gain a dueDate when closing date is applied');

  assert.equal(formatBiddingMoney(1_500_000_000, 'VND'), '1.500.000.000 đ');
  assert.equal(formatBiddingMoney(25_000, 'USD'), '$25,000');
  assert.equal(formatBiddingMoney(0, 'VND'), '0 đ');
});

test('buildBiddingDraftDocModel outputs valid Decree 30/2020 DocModelSchema for Investor and Contractor roles', () => {
  const project = createNewBiddingProject({
    packageCode: 'IB26001234',
    packageName: 'Cung cấp hệ thống máy chủ lưu trữ',
    packageType: 'GOODS',
    selectionMethod: 'OPEN_BIDDING',
    contractType: 'LUMP_SUM',
    estimatedPrice: 950_000_000,
    investorName: 'Sở Thông tin Demo',
    contractorName: 'Công ty Công nghệ Demo',
  });

  const conTask = project.stages.flatMap((s) => s.tasks).find((t) => t.id === 'CON-2.1');
  const { title, model } = buildBiddingDraftDocModel('lam-ro-ehsmt', project, conTask);
  assert.ok(title.includes('Cung cấp hệ thống máy chủ lưu trữ'));

  const validated = DocModelSchema.parse(model);
  assert.equal(validated.meta.language, 'vi');
  assert.equal(validated.meta.vn?.tenCoQuan, 'CÔNG TY CÔNG NGHỆ DEMO');
  assert.deepEqual(validated.meta.vn?.kinhGui, ['Sở Thông tin Demo']);
  assert.ok(
    validated.meta.vn?.canCu?.some((c) => c.includes('22/2023/QH15')),
    'Legal basis should cite Law on Bidding 22/2023/QH15'
  );
});

test('createDemoBiddingProjects returns 2 schema-valid synthetic packages and /bidding route is wired across workspace', () => {
  const demos = createDemoBiddingProjects();
  assert.equal(demos.length, 2);
  for (const demo of demos) {
    const valid = BiddingProjectSchema.parse(demo);
    const prog = computeBiddingProgress(valid);
    assert.ok(prog.totalTasks > 0);
    assert.ok(prog.completedTasks > 0);
  }

  const viewPage = fs.readFileSync(path.join(ROOT, 'app/[view]/page.tsx'), 'utf8');
  assert.ok(viewPage.includes("'bidding'"), 'app/[view]/page.tsx must register bidding route');

  const shell = fs.readFileSync(path.join(ROOT, 'components/TmDocumentShell.tsx'), 'utf8');
  assert.ok(shell.includes('BiddingStudioView'), 'TmDocumentShell must render BiddingStudioView');

  const offlineMgr = fs.readFileSync(path.join(ROOT, 'lib/pwa/offline-manager.ts'), 'utf8');
  assert.ok(offlineMgr.includes("'/bidding'"), 'offline-manager.ts must cache /bidding route');
});

test('computeBiddingGuarantees computes statutory Law 22/2023 security amounts and E-HSDT + 30d expiry', () => {
  const calc = computeBiddingGuarantees({
    estimatedPrice: 2_000_000_000,
    bidSecurityRatePct: 1.5,
    performanceRatePct: 5,
    ehsdtValidityDays: 90,
    bidClosingDate: '2026-07-01',
  });

  assert.equal(calc.bidSecurityAmount, 30_000_000);
  assert.equal(calc.bidSecurityMinLegal, 20_000_000); // 1%
  assert.equal(calc.bidSecurityMaxLegal, 60_000_000); // 3%
  assert.equal(calc.performanceAmount, 100_000_000);
  assert.equal(calc.performanceMinLegal, 40_000_000); // 2%
  assert.equal(calc.performanceMaxLegal, 200_000_000); // 10%
  assert.equal(calc.requiredGuaranteeValidityDays, 120); // 90 + 30
  assert.equal(calc.guaranteeExpiryDate, '2026-10-29');
});

test('collectUpcomingBiddingDeadlines prioritizes overdue/urgent alerts and ignores completed or deleted items', () => {
  const today = new Date();
  const isoOffset = (days) => {
    const d = new Date(today);
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const active = createNewBiddingProject({
    id: 'bid-sla-active',
    packageCode: 'IB26001001',
    packageName: 'Gói kiểm tra SLA',
    packageType: 'GOODS',
    selectionMethod: 'DIRECT_APPOINTMENT',
    shortenedProcess: true,
    contractType: 'LUMP_SUM',
    estimatedPrice: 300_000_000,
    bidClosingDate: isoOffset(2),
    investorName: 'Chủ đầu tư SLA',
    contractorName: 'Nhà thầu SLA',
  });
  active.stages[0].tasks[0].dueDate = isoOffset(-2); // overdue
  active.stages[0].tasks[0].status = 'IN_PROGRESS';
  active.stages[0].tasks[1].dueDate = isoOffset(-5); // completed -> should be ignored
  active.stages[0].tasks[1].status = 'COMPLETED';

  const deleted = createNewBiddingProject({
    id: 'bid-sla-deleted',
    packageCode: 'IB26009999',
    packageName: 'Gói đã xóa',
    packageType: 'GOODS',
    selectionMethod: 'OPEN_BIDDING',
    contractType: 'LUMP_SUM',
    estimatedPrice: 100_000_000,
    bidClosingDate: isoOffset(1),
    investorName: 'Chủ đầu tư xóa',
    contractorName: 'Nhà thầu xóa',
  });
  deleted.deletedAt = new Date().toISOString();

  const alerts = collectUpcomingBiddingDeadlines([deleted, active], 10);
  assert.ok(alerts.length >= 2);
  assert.equal(alerts[0].severity, 'overdue');
  assert.equal(alerts[0].taskId, active.stages[0].tasks[0].id);
  assert.ok(alerts.some((a) => a.kind === 'closing' && a.severity === 'urgent'));
  assert.ok(!alerts.some((a) => a.taskId === active.stages[0].tasks[1].id));
  assert.ok(!alerts.some((a) => a.projectId === deleted.id));
});

test('parseEtbmtTextFallback extracts package metadata, VND price, DD/MM/YYYY date, and procurement method offline', () => {
  const sample = `
    THÔNG BÁO MỜI THẦU
    Mã TBMT: IB2600889911 | Mã KHLCNT: PL2600112233
    Tên gói thầu: Thi công cải tạo trụ sở làm việc Sở Tài chính
    Bên mời thầu: Ban Quản lý dự án Đầu tư Xây dựng tỉnh X
    Giá gói thầu: 4.250.000.000 VNĐ
    Hình thức: Đấu thầu rộng rãi trong nước · Hợp đồng đơn giá cố định
    Thời điểm đóng thầu: 15/08/2026
  `;

  const parsed = parseEtbmtTextFallback(sample);
  assert.equal(parsed.packageCode, 'IB2600889911');
  assert.equal(parsed.khlcntCode, 'PL2600112233');
  assert.equal(parsed.packageName, 'Thi công cải tạo trụ sở làm việc Sở Tài chính');
  assert.equal(parsed.investorName, 'Ban Quản lý dự án Đầu tư Xây dựng tỉnh X');
  assert.equal(parsed.estimatedPrice, 4_250_000_000);
  assert.equal(parsed.bidClosingDate, '2026-08-15');
  assert.equal(parsed.packageType, 'CONSTRUCTION');
  assert.equal(parsed.selectionMethod, 'OPEN_BIDDING');
  assert.equal(parsed.contractType, 'FIXED_UNIT_PRICE');
});

test('buildBiddingChecklistSheets creates overview and package-adapted checklist worksheets', () => {
  const project = createNewBiddingProject({
    packageCode: 'IB26005555',
    packageName: 'Xây lắp nhà văn hóa',
    packageType: 'CONSTRUCTION',
    selectionMethod: 'DIRECT_APPOINTMENT',
    shortenedProcess: true,
    contractType: 'LUMP_SUM',
    estimatedPrice: 800_000_000,
    bidClosingDate: '2026-09-01',
    investorName: 'UBND Phường A',
    contractorName: 'Công ty Xây dựng B',
  });

  const sheets = buildBiddingChecklistSheets(project);
  assert.equal(sheets.length, 2);
  assert.equal(sheets[0].name, 'Tong_Quan_Goi_Thau');
  assert.equal(sheets[1].name, 'Checklist_Tien_Do');
  assert.ok(sheets[0].rows.some((r) => r[0] === 'Mã E-TBMT' && r[1] === 'IB26005555'));
  // Header + 9 shortened tasks = 10 rows
  assert.equal(sheets[1].rows.length, 10);
});
