import type { DocModel } from '@/shared/docmodel/schema';

export type DocxPresetId = 'original' | 'quotation' | 'official_vn' | 'modern_table';

export interface DocxLayoutPreset {
  id: DocxPresetId;
  nameVi: string;
  nameEn: string;
  descVi: string;
  descEn: string;
  xlsxLayout: 'smart' | 'table';
  tableStyle: 'original' | 'styled';
  orientation: 'auto' | 'portrait' | 'landscape';
  applyVnProfile: boolean;
  /** Visual miniature preview hints */
  hasHeaderFill: boolean;
  hasVnHeader: boolean;
  isTableFirst: boolean;
}

export const DOCX_LAYOUT_PRESETS: DocxLayoutPreset[] = [
  {
    id: 'original',
    nameVi: 'Theo bản gốc',
    nameEn: 'Original Plain',
    descVi: 'Không tô màu, viền đen mảnh, giữ nguyên nội dung',
    descEn: 'No color fill, crisp borders, faithful to source',
    xlsxLayout: 'smart',
    tableStyle: 'original',
    orientation: 'auto',
    applyVnProfile: false,
    hasHeaderFill: false,
    hasVnHeader: false,
    isTableFirst: false,
  },
  {
    id: 'quotation',
    nameVi: 'Phiếu báo giá',
    nameEn: 'Quotation / Invoice',
    descVi: 'Tách thông tin công ty, bảng giá có màu tiêu đề nhẹ',
    descEn: 'Company header, subtle colored table headers',
    xlsxLayout: 'smart',
    tableStyle: 'styled',
    orientation: 'auto',
    applyVnProfile: false,
    hasHeaderFill: true,
    hasVnHeader: false,
    isTableFirst: false,
  },
  {
    id: 'official_vn',
    nameVi: 'Chuẩn NĐ 30/2020',
    nameEn: 'VN Official NĐ 30',
    descVi: 'Times New Roman 14pt, căn lề chuẩn văn bản VN',
    descEn: 'Times New Roman 14pt, standard VN margins',
    xlsxLayout: 'smart',
    tableStyle: 'original',
    orientation: 'portrait',
    applyVnProfile: true,
    hasHeaderFill: false,
    hasVnHeader: true,
    isTableFirst: false,
  },
  {
    id: 'modern_table',
    nameVi: 'Bảng tổng hợp',
    nameEn: 'Data Table',
    descVi: 'Giữ nguyên toàn bộ bảng Excel, tự xoay ngang nếu rộng',
    descEn: 'Keep full Excel table, auto-landscape if wide',
    xlsxLayout: 'table',
    tableStyle: 'styled',
    orientation: 'auto',
    applyVnProfile: false,
    hasHeaderFill: true,
    hasVnHeader: false,
    isTableFirst: true,
  },
];

export function getDocxPreset(id: string | undefined): DocxLayoutPreset {
  return DOCX_LAYOUT_PRESETS.find((p) => p.id === id) || DOCX_LAYOUT_PRESETS[0];
}

export function detectRecommendedDocxPreset(
  fileName?: string,
  model?: DocModel
): DocxPresetId {
  const lower = (fileName || '').toLowerCase();
  if (/bao.?gia|chao.?gia|invoice|quote|sen.?tuan|bang.?gia/.test(lower)) {
    return 'original';
  }
  if (/cong.?van|quyet.?dinh|to.?trinh|thong.?bao|bien.?ban/.test(lower)) {
    return 'official_vn';
  }
  if (model?.meta?.vn) {
    return 'official_vn';
  }
  if (/\.(xlsx|csv)$/i.test(lower)) {
    return 'original';
  }
  return 'original';
}
