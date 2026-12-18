import JSZip from 'jszip';
import type { LibraryFileRecord, StoredDoc } from '@/lib/cache/offline-db';
import {
  BIDDING_CONTRACT_TYPE_META,
  BIDDING_PACKAGE_TYPE_META,
  BIDDING_ROLE_META,
  BIDDING_SELECTION_METHOD_META,
  BIDDING_TASK_STATUS_META,
} from '@/shared/bidding/master-data';
import {
  computeBiddingProgress,
  formatBiddingMoney,
  getTaskDeliverableForPackage,
  type BiddingProject,
} from '@/shared/bidding/schema';
import { renderDocModel } from '@/shared/engine/renderers';
import { exportSheetsToXlsx } from '@/shared/excel/excel-tools';
import type { SpreadsheetTemplateSheet } from '@/shared/templates/template-engine';

function toSafeSlug(raw: string, fallback = 'goi-thau'): string {
  const normalized = (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized.slice(0, 48) || fallback;
}

export function buildBiddingChecklistSheets(
  project: BiddingProject
): SpreadsheetTemplateSheet[] {
  const progress = computeBiddingProgress(project);
  const pkgMeta = BIDDING_PACKAGE_TYPE_META[project.packageType];
  const methodMeta = BIDDING_SELECTION_METHOD_META[project.selectionMethod];
  const contractMeta = BIDDING_CONTRACT_TYPE_META[project.contractType];

  const overviewRows: string[][] = [
    ['THÔNG TIN TỔNG QUAN GÓI THẦU (LUẬT ĐẤU THẦU 22/2023/QH15)', 'Giá trị'],
    ['Tên gói thầu', project.packageName],
    ['Mã E-TBMT', project.packageCode || 'Chưa cập nhật'],
    ['Mã KHLCNT', project.khlcntCode || 'Chưa cập nhật'],
    ['Lĩnh vực gói thầu', `${pkgMeta.labelVi} (${pkgMeta.acceptanceHintVi})`],
    [
      'Hình thức LCNT',
      `${methodMeta.labelVi}${project.shortenedProcess ? ' — Quy trình rút gọn 4 bước' : ' — Quy trình 7 giai đoạn'}`,
    ],
    ['Loại hợp đồng', contractMeta.labelVi],
    ['Giá gói thầu', formatBiddingMoney(project.estimatedPrice, project.currencyCode)],
    ['Ngày đóng thầu', project.bidClosingDate || 'Chưa thiết lập'],
    ['Chủ đầu tư / Bên mời thầu', project.investorName || 'Chưa nhập'],
    ['Nhà thầu tham dự', project.contractorName || 'Chưa nhập'],
    [
      'Tiến độ tổng thể',
      `${progress.completedTasks}/${progress.totalTasks} đầu việc (${progress.percent}%)`,
    ],
    [
      'Chủ đầu tư hoàn thành',
      `${progress.investorDone}/${progress.investorTotal}`,
    ],
    [
      'Nhà thầu hoàn thành',
      `${progress.contractorDone}/${progress.contractorTotal}`,
    ],
    ['Số đầu việc đã gắn hồ sơ', String(progress.attachedDeliverablesCount)],
    ['Ngày xuất báo cáo', new Date().toISOString().slice(0, 10)],
  ];

  const taskRows: string[][] = [
    [
      'STT',
      'Giai đoạn',
      'Mã đầu việc',
      'Vai trò',
      'Tên công việc',
      'Hồ sơ đầu ra bắt buộc (Theo loại gói)',
      'Trạng thái',
      'Hạn chót',
      'Quy tắc SLA',
      'Người phụ trách',
      'Tài liệu đính kèm',
      'Ghi chú',
    ],
  ];

  let stt = 1;
  for (const stage of project.stages) {
    for (const task of stage.tasks) {
      const deliverable = getTaskDeliverableForPackage(task, project.packageType);
      const attachmentsText = task.attachments
        .map((a) => (a.url ? `${a.name} (${a.url})` : a.name))
        .join('; ');
      taskRows.push([
        String(stt++),
        stage.name,
        task.id,
        BIDDING_ROLE_META[task.role].labelVi,
        task.title,
        deliverable,
        BIDDING_TASK_STATUS_META[task.status].labelVi,
        task.dueDate || '',
        task.slaRule || '',
        task.assignee || '',
        attachmentsText,
        task.notes || '',
      ]);
    }
  }

  return [
    { name: 'Tong_Quan_Goi_Thau', rows: overviewRows },
    { name: 'Checklist_Tien_Do', rows: taskRows },
  ];
}

export async function exportBiddingChecklistToXlsx(
  project: BiddingProject
): Promise<{ blob: Blob; filename: string }> {
  const sheets = buildBiddingChecklistSheets(project);
  const blob = await exportSheetsToXlsx(sheets);
  const slug = toSafeSlug(project.packageCode || project.packageName);
  return {
    blob,
    filename: `Checklist-Dau-Thau-${slug}.xlsx`,
  };
}

export async function exportBiddingBundleZip(
  project: BiddingProject,
  sources: {
    docs: StoredDoc[];
    libraryFiles: LibraryFileRecord[];
  }
): Promise<{
  zipBlob: Blob;
  filename: string;
  fileCount: number;
  docCount: number;
}> {
  const zip = new JSZip();
  const slug = toSafeSlug(project.packageCode || project.packageName);

  // 1. Add summary Excel workbook at root of ZIP
  const { blob: xlsxBlob, filename: xlsxName } =
    await exportBiddingChecklistToXlsx(project);
  zip.file(`00-${xlsxName}`, await xlsxBlob.arrayBuffer());

  const docsMap = new Map(sources.docs.map((d) => [d.id, d]));
  const libMap = new Map(sources.libraryFiles.map((f) => [f.id, f]));
  const externalLinks: string[] = [];

  let fileCount = 1; // checklist xlsx
  let docCount = 0;

  for (const stage of project.stages) {
    const stageFolder = `${String(stage.id).padStart(2, '0')}-${toSafeSlug(stage.name, `giai-doan-${stage.id}`)}`;

    for (const task of stage.tasks) {
      for (const att of task.attachments) {
        if (att.source === 'doc' && att.refId) {
          const storedDoc = docsMap.get(att.refId);
          if (storedDoc) {
            try {
              const out = await renderDocModel(storedDoc.model, 'docx');
              const ab = await out.blob.arrayBuffer();
              const docSlug = toSafeSlug(storedDoc.title, task.id);
              zip.file(`${stageFolder}/${task.id}-${docSlug}.docx`, ab);
              fileCount++;
              docCount++;
            } catch {
              // Skip unreadable draft without breaking entire ZIP bundle
            }
          }
        } else if (att.source === 'library' && att.refId) {
          const libFile = libMap.get(att.refId);
          if (libFile && libFile.blob) {
            const ab = await libFile.blob.arrayBuffer();
            const cleanName = libFile.name.replace(/[\\/:*?"<>|]/g, '_');
            zip.file(`${stageFolder}/${task.id}-${cleanName}`, ab);
            fileCount++;
          }
        } else if (att.source === 'external') {
          externalLinks.push(
            `[${task.id}] ${task.title} -> ${att.name}: ${att.url || '(Không có URL)'}`
          );
        }
      }
    }
  }

  if (externalLinks.length > 0) {
    zip.file(
      '00-Lien-Ket-eGP-Va-Tai-Lieu-Ngoai.txt',
      [
        `DANH SÁCH LIÊN KẾT TÀI LIỆU NGOẠI VI / e-GP`,
        `Gói thầu: ${project.packageName} (${project.packageCode || 'Chưa có mã'})`,
        `--------------------------------------------------------`,
        ...externalLinks,
      ].join('\r\n')
    );
    fileCount++;
  }

  if (project.aiReviewNotes?.trim()) {
    zip.file('00-Ghi-Chu-Ra-Soat-AI.md', project.aiReviewNotes.trim());
    fileCount++;
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return {
    zipBlob,
    filename: `Ho-So-Dau-Thau-${slug}.zip`,
    fileCount,
    docCount,
  };
}
