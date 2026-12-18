import { z } from 'zod';

// ============================================================================
// CORE ENUMS (LUẬT ĐẤU THẦU 22/2023/QH15 & NGHỊ ĐỊNH 24/2024/NĐ-CP)
// ============================================================================

export const BiddingPackageTypeSchema = z.enum([
  'GOODS',
  'CONSTRUCTION',
  'CONSULTING',
  'NON_CONSULTING',
  'MIXED',
]);
export type BiddingPackageType = z.infer<typeof BiddingPackageTypeSchema>;

export const BiddingSelectionMethodSchema = z.enum([
  'OPEN_BIDDING',
  'COMPETITIVE_OFFERING',
  'DIRECT_APPOINTMENT',
  'LIMITED_BIDDING',
  'DIRECT_PROCUREMENT',
]);
export type BiddingSelectionMethod = z.infer<typeof BiddingSelectionMethodSchema>;

export const BiddingContractTypeSchema = z.enum([
  'LUMP_SUM',
  'FIXED_UNIT_PRICE',
  'ADJUSTABLE_UNIT_PRICE',
  'TIME_BASED',
  'OUTPUT_BASED',
]);
export type BiddingContractType = z.infer<typeof BiddingContractTypeSchema>;

export const BiddingRoleTypeSchema = z.enum(['INVESTOR', 'CONTRACTOR']);
export type BiddingRoleType = z.infer<typeof BiddingRoleTypeSchema>;

export const BiddingTaskRoleSchema = z.enum(['INVESTOR', 'CONTRACTOR', 'BOTH']);
export type BiddingTaskRole = z.infer<typeof BiddingTaskRoleSchema>;

export const BiddingViewRoleSchema = z.enum(['INVESTOR', 'CONTRACTOR', 'BOTH']);
export type BiddingViewRole = z.infer<typeof BiddingViewRoleSchema>;

export const BiddingTaskStatusSchema = z.enum([
  'TODO',
  'IN_PROGRESS',
  'REVIEWING',
  'COMPLETED',
  'BLOCKED',
]);
export type BiddingTaskStatus = z.infer<typeof BiddingTaskStatusSchema>;

export const BiddingActionHintSchema = z.enum([
  'contract-studio',
  'editor-template',
  'pdf-sign',
  'compare-diff',
  'ai-review',
]);
export type BiddingActionHint = z.infer<typeof BiddingActionHintSchema>;

// ============================================================================
// ENTITIES
// ============================================================================

export const BiddingAttachmentSchema = z.object({
  id: z.string().min(1).max(120),
  source: z.enum(['library', 'doc', 'external']),
  name: z.string().min(1).max(240),
  refId: z.string().max(160).optional(),
  url: z.string().max(1000).optional(),
  mime: z.string().max(120).optional(),
  addedAt: z.string().max(64),
});
export type BiddingAttachment = z.infer<typeof BiddingAttachmentSchema>;

export const BiddingTaskSchema = z.object({
  id: z.string().min(1).max(40),
  stageId: z.number().int().min(1).max(10),
  role: BiddingTaskRoleSchema,
  title: z.string().min(1).max(320),
  description: z.string().max(2000).optional(),
  deliverable: z.string().min(1).max(500),
  packageDeliverables: z.record(z.string(), z.string()).optional(),
  status: BiddingTaskStatusSchema.default('TODO'),
  dueDate: z.string().max(32).optional(),
  slaRule: z.string().max(320).optional(),
  slaOffsetDaysFromClosing: z.number().int().min(-365).max(365).optional(),
  assignee: z.string().max(160).optional(),
  notes: z.string().max(2000).optional(),
  actionHint: BiddingActionHintSchema.optional(),
  templatePresetKey: z.string().max(80).optional(),
  attachments: z.array(BiddingAttachmentSchema).default([]),
  updatedAt: z.string().max(64).optional(),
});
export type BiddingTask = z.infer<typeof BiddingTaskSchema>;

export const BiddingStageSchema = z.object({
  id: z.number().int().min(1).max(10),
  name: z.string().min(1).max(240),
  goal: z.string().min(1).max(500),
  syncPoint: z.string().min(1).max(500),
  slaDays: z.number().int().min(0).max(365).optional(),
  tasks: z.array(BiddingTaskSchema),
});
export type BiddingStage = z.infer<typeof BiddingStageSchema>;

export const BiddingAuditEntrySchema = z.object({
  id: z.string().min(1).max(120),
  at: z.string().max(64),
  actor: z.string().max(160).default(''),
  action: z.enum([
    'created',
    'updated',
    'task-status',
    'attachment-added',
    'draft-created',
    'contract-linked',
    'ai-review',
  ]),
  taskId: z.string().max(40).optional(),
  detail: z.string().max(400),
});
export type BiddingAuditEntry = z.infer<typeof BiddingAuditEntrySchema>;

export const BiddingProjectSchema = z.object({
  id: z.string().min(1).max(120),
  packageCode: z.string().max(120).default(''),
  khlcntCode: z.string().max(120).optional(),
  packageName: z.string().min(1).max(320),
  packageType: BiddingPackageTypeSchema,
  selectionMethod: BiddingSelectionMethodSchema,
  shortenedProcess: z.boolean().default(false),
  contractType: BiddingContractTypeSchema,
  estimatedPrice: z.number().min(0).default(0),
  currencyCode: z.enum(['VND', 'USD']).default('VND'),
  bidClosingDate: z.string().max(32).optional(),
  investorName: z.string().max(240).default(''),
  contractorName: z.string().max(240).default(''),
  investorPartyId: z.string().max(120).optional(),
  contractorPartyId: z.string().max(120).optional(),
  linkedContractCaseId: z.string().max(120).optional(),
  currentViewRole: BiddingViewRoleSchema.default('BOTH'),
  stages: z.array(BiddingStageSchema).min(1),
  aiReviewNotes: z.string().max(8000).optional(),
  auditLog: z.array(BiddingAuditEntrySchema).max(200).default([]),
  createdAt: z.string().max(64),
  updatedAt: z.string().max(64),
  deletedAt: z.string().nullable().optional(),
});
export type BiddingProject = z.infer<typeof BiddingProjectSchema>;

// ============================================================================
// PURE CALCULATION & DISPLAY HELPERS
// ============================================================================

export interface BiddingProgressSummary {
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  reviewingTasks: number;
  blockedTasks: number;
  todoTasks: number;
  percent: number;
  investorTotal: number;
  investorDone: number;
  contractorTotal: number;
  contractorDone: number;
  attachedDeliverablesCount: number;
}

export function computeBiddingProgress(project: BiddingProject): BiddingProgressSummary {
  let totalTasks = 0;
  let completedTasks = 0;
  let inProgressTasks = 0;
  let reviewingTasks = 0;
  let blockedTasks = 0;
  let todoTasks = 0;
  let investorTotal = 0;
  let investorDone = 0;
  let contractorTotal = 0;
  let contractorDone = 0;
  let attachedDeliverablesCount = 0;

  for (const stage of project.stages) {
    for (const task of stage.tasks) {
      totalTasks++;
      if (task.status === 'COMPLETED') completedTasks++;
      else if (task.status === 'IN_PROGRESS') inProgressTasks++;
      else if (task.status === 'REVIEWING') reviewingTasks++;
      else if (task.status === 'BLOCKED') blockedTasks++;
      else todoTasks++;

      if (task.role === 'INVESTOR' || task.role === 'BOTH') {
        investorTotal++;
        if (task.status === 'COMPLETED') investorDone++;
      }
      if (task.role === 'CONTRACTOR' || task.role === 'BOTH') {
        contractorTotal++;
        if (task.status === 'COMPLETED') contractorDone++;
      }
      if (task.attachments && task.attachments.length > 0) {
        attachedDeliverablesCount++;
      }
    }
  }

  const percent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  return {
    totalTasks,
    completedTasks,
    inProgressTasks,
    reviewingTasks,
    blockedTasks,
    todoTasks,
    percent,
    investorTotal,
    investorDone,
    contractorTotal,
    contractorDone,
    attachedDeliverablesCount,
  };
}

export function getTaskDeliverableForPackage(
  task: Pick<BiddingTask, 'deliverable' | 'packageDeliverables'>,
  packageType: BiddingPackageType
): string {
  const extra = task.packageDeliverables?.[packageType];
  if (!extra) return task.deliverable;
  return `${task.deliverable} · Đặc thù gói: ${extra}`;
}

export function computeSuggestedTaskDueDate(
  bidClosingDate: string | undefined,
  offsetDays: number | undefined
): string | undefined {
  if (!bidClosingDate || typeof offsetDays !== 'number') return undefined;
  const parsed = new Date(`${bidClosingDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return undefined;
  parsed.setDate(parsed.getDate() + offsetDays);
  const yyyy = parsed.getFullYear();
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const dd = String(parsed.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatBiddingMoney(amount: number, currency: 'VND' | 'USD' = 'VND'): string {
  if (!Number.isFinite(amount) || amount <= 0) return currency === 'USD' ? '$0' : '0 đ';
  if (currency === 'USD') {
    return `$${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  }
  return `${Math.round(amount).toLocaleString('vi-VN')} đ`;
}

export function getDaysRemainingUntil(isoDate: string | undefined): number | null {
  if (!isoDate) return null;
  const target = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 86_400_000);
}

// ============================================================================
// STATUTORY GUARANTEE CALCULATOR (LUẬT ĐẤU THẦU 22/2023/QH15)
// ============================================================================

export interface BiddingGuaranteeCalculation {
  estimatedPrice: number;
  bidSecurityRatePct: number;
  bidSecurityAmount: number;
  bidSecurityMinLegal: number;
  bidSecurityMaxLegal: number;
  performanceRatePct: number;
  performanceAmount: number;
  performanceMinLegal: number;
  performanceMaxLegal: number;
  ehsdtValidityDays: number;
  requiredGuaranteeValidityDays: number;
  guaranteeExpiryDate?: string;
}

export function computeBiddingGuarantees(input: {
  estimatedPrice: number;
  bidSecurityRatePct?: number;
  performanceRatePct?: number;
  ehsdtValidityDays?: number;
  bidClosingDate?: string;
}): BiddingGuaranteeCalculation {
  const base = Math.max(0, Number(input.estimatedPrice) || 0);
  const bidSecurityRatePct = Math.min(3, Math.max(0.5, Number(input.bidSecurityRatePct ?? 1.5)));
  const performanceRatePct = Math.min(10, Math.max(2, Number(input.performanceRatePct ?? 3)));
  const ehsdtValidityDays = Math.min(365, Math.max(30, Math.round(Number(input.ehsdtValidityDays ?? 90))));
  // Per Law 22/2023: validity of bid security = E-HSDT validity + 30 days
  const requiredGuaranteeValidityDays = ehsdtValidityDays + 30;
  const guaranteeExpiryDate = computeSuggestedTaskDueDate(
    input.bidClosingDate,
    requiredGuaranteeValidityDays
  );

  return {
    estimatedPrice: base,
    bidSecurityRatePct,
    bidSecurityAmount: Math.round((base * bidSecurityRatePct) / 100),
    bidSecurityMinLegal: Math.round(base * 0.01),
    bidSecurityMaxLegal: Math.round(base * 0.03),
    performanceRatePct,
    performanceAmount: Math.round((base * performanceRatePct) / 100),
    performanceMinLegal: Math.round(base * 0.02),
    performanceMaxLegal: Math.round(base * 0.1),
    ehsdtValidityDays,
    requiredGuaranteeValidityDays,
    guaranteeExpiryDate,
  };
}

// ============================================================================
// SLA & BID CLOSING DEADLINE AGGREGATOR (DASHBOARD + NOTIFICATIONS)
// ============================================================================

export interface BiddingDeadlineAlert {
  id: string;
  kind: 'closing' | 'task';
  projectId: string;
  packageCode: string;
  packageName: string;
  taskId?: string;
  role?: BiddingTaskRole;
  title: string;
  dueDate: string;
  daysLeft: number;
  severity: 'overdue' | 'urgent' | 'upcoming';
}

export function collectUpcomingBiddingDeadlines(
  projects: BiddingProject[],
  limit = 10
): BiddingDeadlineAlert[] {
  const alerts: BiddingDeadlineAlert[] = [];

  for (const project of projects) {
    if (project.deletedAt) continue;

    if (project.bidClosingDate) {
      const daysLeft = getDaysRemainingUntil(project.bidClosingDate);
      if (daysLeft !== null && daysLeft <= 30) {
        alerts.push({
          id: `closing:${project.id}`,
          kind: 'closing',
          projectId: project.id,
          packageCode: project.packageCode,
          packageName: project.packageName,
          title: `Đóng thầu gói ${project.packageCode || project.packageName}`,
          dueDate: project.bidClosingDate,
          daysLeft,
          severity: daysLeft < 0 ? 'overdue' : daysLeft <= 3 ? 'urgent' : 'upcoming',
        });
      }
    }

    for (const stage of project.stages) {
      for (const task of stage.tasks) {
        if (task.status === 'COMPLETED' || !task.dueDate) continue;
        const daysLeft = getDaysRemainingUntil(task.dueDate);
        if (daysLeft === null || daysLeft > 21) continue;
        alerts.push({
          id: `task:${project.id}:${task.id}`,
          kind: 'task',
          projectId: project.id,
          packageCode: project.packageCode,
          packageName: project.packageName,
          taskId: task.id,
          role: task.role,
          title: `[${task.id}] ${task.title}`,
          dueDate: task.dueDate,
          daysLeft,
          severity: daysLeft < 0 ? 'overdue' : daysLeft <= 3 ? 'urgent' : 'upcoming',
        });
      }
    }
  }

  alerts.sort((a, b) => a.daysLeft - b.daysLeft);
  return alerts.slice(0, limit);
}

// ============================================================================
// E-TBMT DETERMINISTIC PARSER FALLBACK (OFFLINE / NO-AI EXTRACTION)
// ============================================================================

export interface ParsedEtbmtFields {
  packageCode: string;
  khlcntCode: string;
  packageName: string;
  packageType: BiddingPackageType;
  selectionMethod: BiddingSelectionMethod;
  contractType: BiddingContractType;
  estimatedPrice: number;
  bidClosingDate: string;
  investorName: string;
}

export function parseEtbmtTextFallback(rawText: string): ParsedEtbmtFields {
  const text = rawText.replace(/\r/g, '');
  const pkgCodeMatch = text.match(/\b(IB\d{8,14}|CD\d{8,14})\b/i);
  const khlcntMatch = text.match(/\b(PL\d{8,14})\b/i);

  const nameMatch =
    text.match(/(?:Tên gói thầu|Gói thầu)\s*[:\-–]\s*([^\n]{4,240})/i) ||
    text.match(/^\s*([^\n]{8,180})/);

  const investorMatch = text.match(
    /(?:Bên mời thầu|Chủ đầu tư|Đơn vị mua sắm)\s*[:\-–]\s*([^\n]{4,200})/i
  );

  // Price e.g. "1.850.000.000 VNĐ" or "500,000,000 đồng"
  let estimatedPrice = 0;
  const priceMatch = text.match(
    /(?:Giá gói thầu|Dự toán gói thầu|Tổng mức đầu tư|Giá dự toán)\s*[:\-–]?\s*([0-9][0-9.,\s]{3,22})\s*(?:đ|đồng|vnđ|vnd)?/i
  );
  if (priceMatch?.[1]) {
    const digitsOnly = priceMatch[1].replace(/[^0-9]/g, '');
    const parsedNum = Number(digitsOnly);
    if (Number.isFinite(parsedNum) && parsedNum > 0) estimatedPrice = parsedNum;
  }

  // Date DD/MM/YYYY or YYYY-MM-DD near đóng thầu
  let bidClosingDate = '';
  const closingMatch = text.match(
    /(?:đóng thầu|mở thầu|hết hạn nộp)[^\n]{0,40}?(\d{2}[\/\-]\d{2}[\/\-]\d{4}|\d{4}-\d{2}-\d{2})/i
  );
  if (closingMatch?.[1]) {
    const rawDate = closingMatch[1];
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      bidClosingDate = rawDate;
    } else {
      const m = rawDate.match(/^(\d{2})[\/\-](\d{2})[\/\-](\d{4})$/);
      if (m) bidClosingDate = `${m[3]}-${m[2]}-${m[1]}`;
    }
  }

  const lower = text.toLowerCase();
  let packageType: BiddingPackageType = 'GOODS';
  if (/xây lắp|thi công|cải tạo|sửa chữa|công trình/i.test(lower)) {
    packageType = 'CONSTRUCTION';
  } else if (/tư vấn|thiết kế|giám sát|khảo sát/i.test(lower)) {
    packageType = lower.includes('phi tư vấn') ? 'NON_CONSULTING' : 'CONSULTING';
  } else if (/phi tư vấn|vệ sinh|bảo vệ|bảo trì/i.test(lower)) {
    packageType = 'NON_CONSULTING';
  } else if (/hỗn hợp|epc|chìa khóa trao tay/i.test(lower)) {
    packageType = 'MIXED';
  }

  let selectionMethod: BiddingSelectionMethod = 'OPEN_BIDDING';
  if (/chỉ định thầu/i.test(lower)) selectionMethod = 'DIRECT_APPOINTMENT';
  else if (/chào hàng cạnh tranh/i.test(lower)) selectionMethod = 'COMPETITIVE_OFFERING';
  else if (/đấu thầu hạn chế/i.test(lower)) selectionMethod = 'LIMITED_BIDDING';
  else if (/mua sắm trực tiếp/i.test(lower)) selectionMethod = 'DIRECT_PROCUREMENT';

  let contractType: BiddingContractType = 'LUMP_SUM';
  if (/đơn giá điều chỉnh/i.test(lower)) contractType = 'ADJUSTABLE_UNIT_PRICE';
  else if (/đơn giá cố định/i.test(lower)) contractType = 'FIXED_UNIT_PRICE';
  else if (/theo thời gian/i.test(lower)) contractType = 'TIME_BASED';
  else if (/kết quả đầu ra/i.test(lower)) contractType = 'OUTPUT_BASED';

  return {
    packageCode: pkgCodeMatch?.[1]?.toUpperCase() || '',
    khlcntCode: khlcntMatch?.[1]?.toUpperCase() || '',
    packageName: nameMatch?.[1]?.trim() || '',
    packageType,
    selectionMethod,
    contractType,
    estimatedPrice,
    bidClosingDate,
    investorName: investorMatch?.[1]?.trim() || '',
  };
}

