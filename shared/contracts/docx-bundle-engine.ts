import JSZip from 'jszip';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  buildContractRenderPayload,
  type ContractCase,
  type ContractDocTemplate,
  type ContractPack,
  type ContractRenderPayload,
  type TableLayoutMode,
} from '@/shared/contracts/schema';

// ============================================================================
// XML UTILITIES FOR .DOCX TEMPLATE MANIPULATION
// ============================================================================

function escapeXml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(str: string): string {
  return String(str ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function stripXmlTags(xml: string): string {
  return unescapeXml(xml.replace(/<[^>]+>/g, ''));
}

/**
 * Replaces `{{key}}` placeholders across split `<w:t>` runs inside an XML fragment
 * without breaking Word formatting (`<w:rPr>`).
 */
export function replaceXmlPlaceholders(
  xml: string,
  values: Record<string, string>
): string {
  const tokenRegex = /(<w:t(?:\s[^>]*)?>)([\s\S]*?)(<\/w:t>)/g;
  interface Segment {
    openTag: string;
    text: string;
    closeTag: string;
    start: number;
    end: number;
  }

  const segments: Segment[] = [];
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(xml)) !== null) {
    segments.push({
      openTag: match[1],
      text: unescapeXml(match[2]),
      closeTag: match[3],
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  if (segments.length === 0) return xml;

  // Build combined plain string and char-to-segment index map
  let combined = '';
  const charSegIndex: number[] = [];
  const charLocalOffset: number[] = [];
  for (let i = 0; i < segments.length; i++) {
    const t = segments[i].text;
    for (let j = 0; j < t.length; j++) {
      combined += t[j];
      charSegIndex.push(i);
      charLocalOffset.push(j);
    }
  }

  const placeholderRegex = /\{\{\s*([^{}]+?)\s*\}\}/g;
  const edits: Array<{ startIdx: number; endIdx: number; replacement: string }> = [];
  let pm: RegExpExecArray | null;
  while ((pm = placeholderRegex.exec(combined)) !== null) {
    const rawKey = pm[1].trim();
    if (Object.prototype.hasOwnProperty.call(values, rawKey)) {
      edits.push({
        startIdx: pm.index,
        endIdx: pm.index + pm[0].length,
        replacement: values[rawKey] ?? '',
      });
    }
  }
  if (edits.length === 0) return xml;

  const updatedTexts = segments.map((s) => s.text);
  // Apply from end to start so indices remain exact
  for (let eIdx = edits.length - 1; eIdx >= 0; eIdx--) {
    const { startIdx, endIdx, replacement } = edits[eIdx];
    const firstSeg = charSegIndex[startIdx];
    const firstOffset = charLocalOffset[startIdx];
    const lastSeg = charSegIndex[endIdx - 1];
    const lastOffset = charLocalOffset[endIdx - 1];

    if (firstSeg === lastSeg) {
      const orig = updatedTexts[firstSeg];
      updatedTexts[firstSeg] = orig.slice(0, firstOffset) + replacement + orig.slice(lastOffset + 1);
    } else {
      const firstOrig = updatedTexts[firstSeg];
      const lastOrig = updatedTexts[lastSeg];
      updatedTexts[firstSeg] = firstOrig.slice(0, firstOffset) + replacement;
      for (let s = firstSeg + 1; s < lastSeg; s++) {
        updatedTexts[s] = '';
      }
      updatedTexts[lastSeg] = lastOrig.slice(lastOffset + 1);
    }
  }

  let rebuilt = '';
  let cursor = 0;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    rebuilt += xml.slice(cursor, seg.start);
    const nextText = updatedTexts[i];
    let openTag = seg.openTag;
    if ((nextText.startsWith(' ') || nextText.endsWith(' ')) && !openTag.includes('xml:space')) {
      openTag = openTag.replace('<w:t', '<w:t xml:space="preserve"');
    }
    rebuilt += `${openTag}${escapeXml(nextText)}${seg.closeTag}`;
    cursor = seg.end;
  }
  rebuilt += xml.slice(cursor);
  return rebuilt;
}

/**
 * Strips raw mustache marker tokens like `{{#items}}`, `{{/items}}`, `{{#can_cu}}`, `{{/can_cu}}`
 * cleanly even when split across multiple `<w:t>` runs.
 */
function removeXmlMarkerTokens(xml: string, markers: string[]): string {
  const map: Record<string, string> = {};
  for (const m of markers) {
    const inner = m.replace(/^\{\{/, '').replace(/\}\}$/, '').trim();
    map[inner] = '';
  }
  return replaceXmlPlaceholders(xml, map);
}

/**
 * Expands `<w:p>` paragraph loops such as `{{#can_cu}} ... {{/can_cu}}`.
 */
function expandParagraphLoop(
  xml: string,
  loopName: string,
  rows: Array<Record<string, string>>
): string {
  const openMarker = `{{#${loopName}}}`;
  const closeMarker = `{{/${loopName}}}`;
  return xml.replace(/<w:p\b[\s\S]*?<\/w:p>/g, (pXml) => {
    const plain = stripXmlTags(pXml);
    if (!plain.includes(openMarker) || !plain.includes(closeMarker)) {
      return pXml;
    }
    if (rows.length === 0) return '';
    const cleanTemplate = removeXmlMarkerTokens(pXml, [openMarker, closeMarker]);
    return rows.map((row) => replaceXmlPlaceholders(cleanTemplate, row)).join('');
  });
}

/**
 * Expands conditional blocks `{{#if key}} ... {{/if}}` inside `<w:p>` paragraphs.
 */
function evaluateParagraphConditionals(
  xml: string,
  scalars: Record<string, string>
): string {
  return xml.replace(/<w:p\b[\s\S]*?<\/w:p>/g, (pXml) => {
    const plain = stripXmlTags(pXml);
    const m = /\{\{#if\s+([a-zA-Z0-9_]+)\}\}/.exec(plain);
    if (!m) return pXml;
    const key = m[1];
    const truthy = Boolean((scalars[key] || '').trim() && scalars[key] !== '0' && scalars[key] !== 'false');
    if (!truthy) return '';
    return removeXmlMarkerTokens(pXml, [`{{#if ${key}}}`, '{{/if}}']);
  });
}

/**
 * Converts a 7-column item table (`STT | Tên | Thông số KT | ĐVT | SL | Đơn giá | Thành tiền`)
 * cleanly into a 6-column table (merging Thông số KT into Tên hàng hóa, deleting col #3,
 * widening col #2 in `<w:tblGrid>`, and decrementing `<w:gridSpan>` on summary rows).
 */
function convertItemTableTo6Columns(tblXml: string): string {
  // 1. Update <w:tblGrid> by merging gridCol[2] width into gridCol[1] and removing gridCol[2]
  let updated = tblXml.replace(/<w:tblGrid>([\s\S]*?)<\/w:tblGrid>/, (full, inner: string) => {
    const cols = inner.match(/<w:gridCol\b[^>]*\/>/g);
    if (!cols || cols.length !== 7) return full;
    const getW = (c: string) => Number(/w:w="(\d+)"/.exec(c)?.[1] || 0);
    const mergedW = getW(cols[1]) + getW(cols[2]);
    const newCol1 = mergedW > 0 ? cols[1].replace(/w:w="\d+"/, `w:w="${mergedW}"`) : cols[1];
    const nextCols = [cols[0], newCol1, cols[3], cols[4], cols[5], cols[6]];
    return `<w:tblGrid>${nextCols.join('')}</w:tblGrid>`;
  });

  // 2. Process every <w:tr> inside this table
  updated = updated.replace(/<w:tr\b[\s\S]*?<\/w:tr>/g, (trXml) => {
    const cells = trXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g);
    if (!cells) return trXml;

    if (cells.length === 7) {
      // Merge width of cell[2] into cell[1] and remove cell[2]
      const w1 = Number(/<w:tcW[^>]*w:w="(\d+)"/.exec(cells[1])?.[1] || 0);
      const w2 = Number(/<w:tcW[^>]*w:w="(\d+)"/.exec(cells[2])?.[1] || 0);
      let nextCell1 = cells[1];
      if (w1 > 0 && w2 > 0) {
        nextCell1 = nextCell1.replace(
          /(<w:tcW[^>]*w:w=")(\d+)(")/,
          `$1${w1 + w2}$3`
        );
      }
      // Replace cell[1] with nextCell1 and drop cell[2]
      let replaced = trXml.replace(cells[1], nextCell1);
      replaced = replaced.replace(cells[2], '');
      return replaced;
    }

    // Summary row (e.g. "Tổng cộng" with gridSpan=6 -> reduce gridSpan by 1)
    const spanMatch = /<w:gridSpan\s+w:val="(\d+)"\s*\/>/.exec(trXml);
    if (spanMatch) {
      const spanVal = Number(spanMatch[1]);
      if (spanVal >= 3) {
        return trXml.replace(
          /<w:gridSpan\s+w:val="\d+"\s*\/>/,
          `<w:gridSpan w:val="${spanVal - 1}"/>`
        );
      }
    }
    return trXml;
  });

  return updated;
}

/**
 * Expands `<w:tr>` row loops (`{{#items}} ... {{/items}}`) inside every `<w:tbl>`,
 * and optionally converts 7-column tables to 6-column layout when `tableLayoutMode === '6-col'`.
 */
function expandTableItemLoops(
  xml: string,
  items: ContractRenderPayload['items'],
  tableLayoutMode: TableLayoutMode
): string {
  const openMarker = '{{#items}}';
  const closeMarker = '{{/items}}';

  return xml.replace(/<w:tbl\b[\s\S]*?<\/w:tbl>/g, (tblXml) => {
    const plainTbl = stripXmlTags(tblXml);
    if (!plainTbl.includes(openMarker) || !plainTbl.includes(closeMarker)) {
      return tblXml;
    }

    const preparedItems =
      tableLayoutMode === '6-col'
        ? items.map((it) => ({
            ...it,
            ten_hang_hoa: it.thong_so_ky_thuat
              ? `${it.ten_hang_hoa} (${it.thong_so_ky_thuat})`
              : it.ten_hang_hoa,
            thong_so_ky_thuat: '',
          }))
        : items;

    let expandedTbl = tblXml.replace(/<w:tr\b[\s\S]*?<\/w:tr>/g, (trXml) => {
      const plainTr = stripXmlTags(trXml);
      if (!plainTr.includes(openMarker) || !plainTr.includes(closeMarker)) {
        return trXml;
      }
      if (preparedItems.length === 0) return '';
      const cleanRowTpl = removeXmlMarkerTokens(trXml, [openMarker, closeMarker]);
      return preparedItems.map((row) => replaceXmlPlaceholders(cleanRowTpl, row)).join('');
    });

    if (tableLayoutMode === '6-col') {
      expandedTbl = convertItemTableTo6Columns(expandedTbl);
    }

    return expandedTbl;
  });
}

// ============================================================================
// FILL EXISTING .DOCX TEMPLATE (XML-PRESERVING MODE)
// ============================================================================

export async function fillContractDocxXml(
  templateBuffer: ArrayBuffer | Uint8Array,
  payload: ContractRenderPayload
): Promise<{
  bytes: Uint8Array;
  remainingPlaceholders: string[];
  hasEllipsisWarning: boolean;
}> {
  const zip = await JSZip.loadAsync(templateBuffer);
  const xmlPaths = Object.keys(zip.files).filter(
    (name) =>
      name === 'word/document.xml' ||
      /^word\/header\d*\.xml$/.test(name) ||
      /^word\/footer\d*\.xml$/.test(name)
  );

  const remainingSet = new Set<string>();
  let hasEllipsisWarning = false;

  for (const xmlPath of xmlPaths) {
    const entry = zip.file(xmlPath);
    if (!entry) continue;
    let xml = await entry.async('string');

    // 1. Expand table row loops (`{{#items}}`) + optional 6-col layout transform
    xml = expandTableItemLoops(xml, payload.items, payload.tableLayoutMode);
    // 2. Expand paragraph loops (`{{#can_cu}}`)
    xml = expandParagraphLoop(xml, 'can_cu', payload.can_cu);
    // 3. Evaluate conditional paragraphs (`{{#if ...}}`)
    xml = evaluateParagraphConditionals(xml, payload.scalars);
    // 4. Replace scalar variables (`{{key}}`)
    xml = replaceXmlPlaceholders(xml, payload.scalars);

    // 5. Adapt currency unit labels in XML templates if user chose a currency other than "đồng"
    const customUnit = payload.scalars.don_vi_tien_te;
    if (customUnit && customUnit !== 'đồng') {
      xml = xml.replace(/(<w:t(?:\s[^>]*)?>)([\s\S]*?)(<\/w:t>)/g, (full, open, inner, close) => {
        const nextInner = inner
          .replace(/ĐVT:\s*đồng/gi, `ĐVT: ${escapeXml(customUnit)}`)
          .replace(/(\d[\d.,]*\s*)đồng(\b|[.)])/gi, `$1${escapeXml(customUnit)}$2`);
        return nextInner === inner ? full : `${open}${nextInner}${close}`;
      });
    }

    const plain = stripXmlTags(xml);
    const leftovers = plain.match(/\{\{[^{}]+\}\}/g) || [];
    for (const token of leftovers) remainingSet.add(token);
    if (/(?:\.{3,}|…)/.test(plain.replace(/\.\.\./g, ''))) {
      hasEllipsisWarning = true;
    }

    zip.file(xmlPath, xml);
  }

  const bytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    bytes,
    remainingPlaceholders: Array.from(remainingSet),
    hasEllipsisWarning,
  };
}

// ============================================================================
// STRUCTURED / TIPTAP-BLOCKS HTML & DOCX GENERATOR (ALL INDUSTRIES + CUSTOM CLAUSES)
// ============================================================================

function interpolateText(template: string, scalars: Record<string, string>): string {
  return String(template || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key: string) =>
    Object.prototype.hasOwnProperty.call(scalars, key) ? scalars[key] ?? '' : full
  );
}

function stripHtmlToPlain(html: string): string {
  return html
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildItemsHtmlTable(payload: ContractRenderPayload): string {
  const is6 = payload.tableLayoutMode === '6-col';
  const curSym = escapeHtml(payload.scalars.ky_hieu_tien_te || 'đ');
  const headers = is6
    ? ['STT', 'Tên hàng hóa / Hạng mục công việc', 'ĐVT', 'SL', `Đơn giá (${curSym})`, `Thành tiền (${curSym})`]
    : [
        'STT',
        'Tên hàng hóa / Hạng mục',
        'Thông số kỹ thuật / Mô tả',
        'ĐVT',
        'SL',
        `Đơn giá (${curSym})`,
        `Thành tiền (${curSym})`,
      ];

  const rowsHtml = payload.items
    .map((it) => {
      if (is6) {
        const mergedName = it.thong_so_ky_thuat
          ? `${escapeHtml(it.ten_hang_hoa)} <span style="color:#475569">(${escapeHtml(it.thong_so_ky_thuat)})</span>`
          : escapeHtml(it.ten_hang_hoa);
        return `<tr>
          <td style="text-align:center">${escapeHtml(it.stt)}</td>
          <td>${mergedName}</td>
          <td style="text-align:center">${escapeHtml(it.dvt)}</td>
          <td style="text-align:right">${escapeHtml(it.so_luong)}</td>
          <td style="text-align:right">${escapeHtml(it.don_gia)}</td>
          <td style="text-align:right">${escapeHtml(it.thanh_tien)}</td>
        </tr>`;
      }
      return `<tr>
        <td style="text-align:center">${escapeHtml(it.stt)}</td>
        <td>${escapeHtml(it.ten_hang_hoa)}</td>
        <td>${escapeHtml(it.thong_so_ky_thuat)}</td>
        <td style="text-align:center">${escapeHtml(it.dvt)}</td>
        <td style="text-align:right">${escapeHtml(it.so_luong)}</td>
        <td style="text-align:right">${escapeHtml(it.don_gia)}</td>
        <td style="text-align:right">${escapeHtml(it.thanh_tien)}</td>
      </tr>`;
    })
    .join('');

  const span = is6 ? 5 : 6;
  return `<table style="width:100%;border-collapse:collapse;margin:10px 0;font-size:13px">
    <thead>
      <tr>${headers.map((h) => `<th style="border:1px solid #334155;padding:6px;background:#f1f5f9;text-align:center">${h}</th>`).join('')}</tr>
    </thead>
    <tbody>
      ${rowsHtml}
      <tr>
        <td colspan="${span}" style="border:1px solid #334155;padding:6px;text-align:right;font-weight:700">Tổng cộng giá trị</td>
        <td style="border:1px solid #334155;padding:6px;text-align:right;font-weight:700">${escapeHtml(payload.scalars.tong_gia_tri)}</td>
      </tr>
    </tbody>
  </table>
  <p><em>(Bằng chữ: ${escapeHtml(payload.scalars.tong_gia_tri_bang_chu)}.)</em></p>`;
}

/**
 * Generates clean A4 HTML preview (also used for Tiptap per-document overrides and structured DOCX export).
 */
export function buildContractDocumentPreviewHtml(
  docTpl: ContractDocTemplate,
  contractCase: ContractCase
): string {
  const override = contractCase.docOverrides?.[docTpl.code];
  const payload = buildContractRenderPayload(contractCase);
  if (override && override.trim()) {
    return interpolateText(override, payload.scalars);
  }

  const s = payload.scalars;
  const quocHieu = `<div style="text-align:center;margin-bottom:14px">
    <div style="font-weight:700;text-transform:uppercase;font-size:13px">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
    <div style="font-weight:700;font-size:13px;text-decoration:underline;margin-bottom:10px">Độc lập - Tự do - Hạnh phúc</div>
  </div>`;

  const partiesHtml = `
    <p><strong>BÊN A (Bên giao / Bên mua): ${escapeHtml(s.ben_a_ten_upper)}</strong></p>
    <p>- Địa chỉ: ${escapeHtml(s.ben_a_dia_chi)} | MST: ${escapeHtml(s.ben_a_mst)}</p>
    <p>- Đại diện: <strong>${escapeHtml(s.ben_a_dai_dien)}</strong> — Chức vụ: ${escapeHtml(s.ben_a_chuc_vu)} | ĐT: ${escapeHtml(s.ben_a_dien_thoai)}</p>
    <p>- Tài khoản: ${escapeHtml(s.ben_a_stk)} tại ${escapeHtml(s.ben_a_ngan_hang)}</p>
    <p style="margin-top:8px"><strong>BÊN B (Bên nhận / Bên cung cấp): ${escapeHtml(s.ben_b_ten_upper)}</strong></p>
    <p>- Địa chỉ: ${escapeHtml(s.ben_b_dia_chi)} | MST: ${escapeHtml(s.ben_b_mst)}</p>
    <p>- Đại diện: <strong>${escapeHtml(s.ben_b_dai_dien)}</strong> — Chức vụ: ${escapeHtml(s.ben_b_chuc_vu)} | ĐT: ${escapeHtml(s.ben_b_dien_thoai)}</p>
    <p>- Tài khoản: ${escapeHtml(s.ben_b_stk)} tại ${escapeHtml(s.ben_b_ngan_hang)}</p>
    ${s.ben_b_gpkd ? `<p>- GPKD/ĐKDN: ${escapeHtml(s.ben_b_gpkd)}</p>` : ''}
  `;

  const citationsHtml = payload.can_cu
    .map((c) => `<p><em>- Căn cứ ${escapeHtml(c.noi_dung_can_cu)};</em></p>`)
    .join('');

  const signatureHtml = `<table style="width:100%;border:none;margin-top:24px;text-align:center">
    <tr>
      <td style="width:50%;vertical-align:top;border:none">
        <div style="font-weight:700">ĐẠI DIỆN BÊN A</div>
        <div style="font-weight:700">${escapeHtml(s.ben_a_chuc_vu_upper)}</div>
        <div style="font-style:italic;font-size:12px">(Ký, ghi rõ họ tên và đóng dấu)</div>
        <div style="height:56px"></div>
        <div style="font-weight:700">${escapeHtml(s.ben_a_dai_dien)}</div>
      </td>
      <td style="width:50%;vertical-align:top;border:none">
        <div style="font-weight:700">ĐẠI DIỆN BÊN B</div>
        <div style="font-weight:700">${escapeHtml(s.ben_b_chuc_vu_upper)}</div>
        <div style="font-style:italic;font-size:12px">(Ký, ghi rõ họ tên và đóng dấu)</div>
        <div style="height:56px"></div>
        <div style="font-weight:700">${escapeHtml(s.ben_b_dai_dien)}</div>
      </td>
    </tr>
  </table>`;

  if (docTpl.archetype === 'negotiation') {
    return `${quocHieu}
      <h2 style="text-align:center;text-transform:uppercase">${escapeHtml(docTpl.title)}</h2>
      <p style="text-align:center"><em>Gói công việc: ${escapeHtml(s.ten_goi_thau)}</em></p>
      <p>Hôm nay, ngày ${escapeHtml(s.ngay_bbtt_ngay)} tháng ${escapeHtml(s.ngay_bbtt_thang)} năm ${escapeHtml(s.ngay_bbtt_nam)}, tại ${escapeHtml(s.dia_diem_thuc_hien)}, hai bên gồm:</p>
      ${citationsHtml}
      ${partiesHtml}
      <p><strong>Nội dung thương thảo thống nhất:</strong></p>
      ${buildItemsHtmlTable(payload)}
      <p>Thời gian thực hiện: <strong>${escapeHtml(s.thoi_gian_thuc_hien_ngay)} ngày</strong> (từ ${escapeHtml(s.ngay_bat_dau_full)} đến ${escapeHtml(s.ngay_hoan_thanh_full)}). Hình thức hợp đồng: ${escapeHtml(s.hinh_thuc_hop_dong)}. Phương thức thanh toán: ${escapeHtml(s.phuong_thuc_thanh_toan)}.</p>
      <p>Biên bản kết thúc lúc ${escapeHtml(s.gio_ket_thuc_bbtt)} cùng ngày, lập thành ${escapeHtml(s.so_ban_bbtt)} bản (Bên A giữ ${escapeHtml(s.so_ban_bbtt_ben_a)} bản, Bên B giữ ${escapeHtml(s.so_ban_bbtt_ben_b)} bản).</p>
      ${signatureHtml}`;
  }

  if (docTpl.archetype === 'handover') {
    return `${quocHieu}
      <h2 style="text-align:center;text-transform:uppercase">${escapeHtml(docTpl.title)}</h2>
      <p style="text-align:center"><em>(Kèm theo Hợp đồng số: ${escapeHtml(s.so_hop_dong)} ngày ${escapeHtml(s.ngay_ky_full)})</em></p>
      <p>Hôm nay, ngày ${escapeHtml(s.ngay_bbnt_ngay)} tháng ${escapeHtml(s.ngay_bbnt_thang)} năm ${escapeHtml(s.ngay_bbnt_nam)}, tại ${escapeHtml(s.dia_diem_thuc_hien)}, hai bên tiến hành nghiệm thu, bàn giao gói công việc <strong>${escapeHtml(s.ten_goi_thau)}</strong>.</p>
      ${partiesHtml}
      <p><strong>Thành phần tham gia bên giao:</strong> ${escapeHtml(s.ben_b_thanh_phan_tham_gia)}</p>
      <p><strong>Khối lượng, danh mục nghiệm thu bàn giao:</strong></p>
      ${buildItemsHtmlTable(payload)}
      <p><strong>Kết luận:</strong> Hai bên thống nhất nghiệm thu toàn bộ khối lượng đạt yêu cầu kỹ thuật, chất lượng theo đúng Hợp đồng số ${escapeHtml(s.so_hop_dong)} và đồng ý đưa vào sử dụng. Biên bản lập thành ${escapeHtml(s.so_ban_bbnt)} bản (Bên A giữ ${escapeHtml(s.so_ban_bbnt_ben_a)} bản, Bên B giữ ${escapeHtml(s.so_ban_bbnt_ben_b)} bản).</p>
      ${signatureHtml}`;
  }

  if (docTpl.archetype === 'liquidation') {
    return `${quocHieu}
      <h2 style="text-align:center;text-transform:uppercase">${escapeHtml(docTpl.title)}</h2>
      <p style="text-align:center"><em>(Theo Hợp đồng số: ${escapeHtml(s.so_hop_dong)} ký ngày ${escapeHtml(s.ngay_ky_full)})</em></p>
      <p>Hôm nay, ngày ${escapeHtml(s.ngay_thanh_ly_ngay)} tháng ${escapeHtml(s.ngay_thanh_ly_thang)} năm ${escapeHtml(s.ngay_thanh_ly_nam)}, tại ${escapeHtml(s.dia_diem_thuc_hien)}, hai bên gồm:</p>
      ${partiesHtml}
      <p><strong>Điều 1. Giá trị thực hiện và thanh toán:</strong></p>
      <p>- Tổng giá trị hợp đồng đã nghiệm thu hoàn thành: <strong>${escapeHtml(s.tong_gia_tri)} ${escapeHtml(s.don_vi_tien_te || 'đồng')}</strong> (<em>${escapeHtml(s.tong_gia_tri_bang_chu)}</em>).</p>
      <p>- Giá trị Bên A đã thanh toán cho Bên B: <strong>${escapeHtml(s.da_thanh_toan)} ${escapeHtml(s.don_vi_tien_te || 'đồng')}</strong>.</p>
      <p>- Giá trị Bên A còn phải thanh toán cho Bên B: <strong>${escapeHtml(s.con_phai_thanh_toan)} ${escapeHtml(s.don_vi_tien_te || 'đồng')}</strong> (<em>${escapeHtml(s.con_phai_thanh_toan_bang_chu)}</em>).</p>
      <p><strong>Điều 2. Kết luận thanh lý:</strong> Sau khi Bên A thanh toán đầy đủ số tiền còn lại nêu trên, Hợp đồng số ${escapeHtml(s.so_hop_dong)} coi như được thanh lý hoàn toàn; Bên B vẫn tiếp tục thực hiện nghĩa vụ bảo hành theo quy định. Biên bản lập thành ${escapeHtml(s.so_ban_thanh_ly)} bản, mỗi bên giữ ${escapeHtml(s.so_ban_thanh_ly_moi_ben)} bản.</p>
      ${signatureHtml}`;
  }

  if (docTpl.archetype === 'payment-08a') {
    return `${quocHieu}
      <h2 style="text-align:center;text-transform:uppercase">${escapeHtml(docTpl.title)}</h2>
      <p style="text-align:center"><em>Mẫu số: ${escapeHtml(s.mau_08a_ma_hieu)} — Số: ${escapeHtml(s.mau_08a_so)} | Ngày ${escapeHtml(s.ngay_08a_full)}</em></p>
      <p><strong>Đơn vị thụ hưởng / Chủ đầu tư:</strong> ${escapeHtml(s.ben_a_ten)} (Mã ĐVQHNS: ${escapeHtml(s.ma_don_vi_kbnn)} | Mã nguồn: ${escapeHtml(s.ma_nguon_ns)} | CTMTQG: ${escapeHtml(s.ma_ctmtqg)})</p>
      <p><strong>Đơn vị thực hiện:</strong> ${escapeHtml(s.ben_b_ten)} | Hợp đồng số: ${escapeHtml(s.so_hop_dong)} ngày ${escapeHtml(s.ngay_ky_full)}</p>
      ${buildItemsHtmlTable(payload)}
      <p>- Giá trị lũy kế thanh toán kỳ trước: <strong>${escapeHtml(s.luy_ke_ky_truoc)} ${escapeHtml(s.don_vi_tien_te || 'đồng')}</strong> | Số dư tạm ứng: <strong>${escapeHtml(s.so_du_tam_ung)} ${escapeHtml(s.don_vi_tien_te || 'đồng')}</strong></p>
      <p>- <strong>Đề nghị thanh toán kỳ này: ${escapeHtml(s.de_nghi_thanh_toan_ky_nay)} ${escapeHtml(s.don_vi_tien_te || 'đồng')}</strong> (Trong đó thanh toán trực tiếp: ${escapeHtml(s.de_nghi_truc_tiep)} ${escapeHtml(s.don_vi_tien_te || 'đồng')}, thu hồi/tạm ứng: ${escapeHtml(s.de_nghi_tam_ung)} ${escapeHtml(s.don_vi_tien_te || 'đồng')}).</p>
      ${signatureHtml}`;
  }

  if (docTpl.archetype === 'appendix') {
    return `${quocHieu}
      <h2 style="text-align:center;text-transform:uppercase">${escapeHtml(docTpl.title)}</h2>
      <p style="text-align:center"><em>(Đính kèm Hợp đồng số: ${escapeHtml(s.so_hop_dong)} ngày ${escapeHtml(s.ngay_ky_full)})</em></p>
      ${partiesHtml}
      <p><strong>Danh mục hạng mục, tiêu chuẩn bàn giao & KPI:</strong></p>
      ${buildItemsHtmlTable(payload)}
      <p>Phụ lục này là một bộ phận không tách rời của Hợp đồng số ${escapeHtml(s.so_hop_dong)} và có hiệu lực kể từ ngày ký.</p>
      ${signatureHtml}`;
  }

  // Default: Main Contract (`archetype === 'contract'`)
  const clausesHtml = payload.clauses
    .map(
      (cl, idx) =>
        `<p style="margin-top:8px"><strong>${escapeHtml(
          cl.title.replace(/^Điều\s+\d+\./i, `Điều ${idx + 1}.`)
        )}</strong></p>${interpolateText(cl.bodyHtml, s)}`
    )
    .join('');

  return `${quocHieu}
    <h2 style="text-align:center;text-transform:uppercase">${escapeHtml(docTpl.title)}</h2>
    <p style="text-align:center"><strong>Số: ${escapeHtml(s.so_hop_dong)}</strong></p>
    <p style="text-align:center"><em>Về việc: ${escapeHtml(s.ten_goi_thau)}</em></p>
    ${citationsHtml}
    <p>Hôm nay, lúc ${escapeHtml(s.gio_ky_hop_dong)}, ngày ${escapeHtml(s.ngay_ky_ngay)} tháng ${escapeHtml(s.ngay_ky_thang)} năm ${escapeHtml(s.ngay_ky_nam)}, tại ${escapeHtml(s.dia_diem_thuc_hien)}, chúng tôi gồm:</p>
    ${partiesHtml}
    <p style="margin-top:8px">Hai bên thống nhất ký kết hợp đồng với bảng chi tiết hạng mục và các điều khoản sau:</p>
    ${buildItemsHtmlTable(payload)}
    ${clausesHtml}
    ${signatureHtml}`;
}

/**
 * Generates a pristine A4 Decree 30/2020 `.docx` file from structured ContractCase data
 * (used for non-XML packs, custom 7/14 clause overrides, or Tiptap-edited documents).
 */
export async function buildStructuredContractDocx(
  docTpl: ContractDocTemplate,
  contractCase: ContractCase
): Promise<Uint8Array> {
  const payload = buildContractRenderPayload(contractCase);
  const s = payload.scalars;
  const is6 = payload.tableLayoutMode === '6-col';

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',
          bold: true,
          font: 'Times New Roman',
          size: 26,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: 'Độc lập - Tự do - Hạnh phúc',
          bold: true,
          underline: {},
          font: 'Times New Roman',
          size: 26,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 80 },
      children: [
        new TextRun({
          text: docTpl.title.toUpperCase(),
          bold: true,
          font: 'Times New Roman',
          size: 28,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
      children: [
        new TextRun({
          text: `Số: ${s.so_hop_dong} — ${s.ten_goi_thau}`,
          italics: true,
          font: 'Times New Roman',
          size: 24,
        }),
      ],
    }),
  ];

  // If user wrote a custom Tiptap override for this specific document, render its clean paragraphs
  const customOverride = contractCase.docOverrides?.[docTpl.code];
  if (customOverride && customOverride.trim()) {
    const plain = stripHtmlToPlain(interpolateText(customOverride, s));
    for (const line of plain.split('\n').filter((l) => l.trim())) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { after: 100 },
          children: [new TextRun({ text: line.trim(), font: 'Times New Roman', size: 26 })],
        })
      );
    }
  } else {
    // Legal citations (on negotiation & main contract)
    if (docTpl.archetype === 'negotiation' || docTpl.archetype === 'contract') {
      for (const cit of payload.can_cu) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: `- Căn cứ ${cit.noi_dung_can_cu};`,
                italics: true,
                font: 'Times New Roman',
                size: 26,
              }),
            ],
          })
        );
      }
    }

    // Parties block
    const partyLines = [
      `BÊN A: ${s.ben_a_ten_upper}`,
      `Địa chỉ: ${s.ben_a_dia_chi} | Mã số thuế: ${s.ben_a_mst}`,
      `Đại diện: ${s.ben_a_dai_dien} — Chức vụ: ${s.ben_a_chuc_vu} | Điện thoại: ${s.ben_a_dien_thoai}`,
      `Tài khoản: ${s.ben_a_stk} tại ${s.ben_a_ngan_hang}`,
      `BÊN B: ${s.ben_b_ten_upper}`,
      `Địa chỉ: ${s.ben_b_dia_chi} | Mã số thuế: ${s.ben_b_mst}`,
      `Đại diện: ${s.ben_b_dai_dien} — Chức vụ: ${s.ben_b_chuc_vu} | Điện thoại: ${s.ben_b_dien_thoai}`,
      `Tài khoản: ${s.ben_b_stk} tại ${s.ben_b_ngan_hang}`,
    ];
    for (const line of partyLines) {
      const isHeading = line.startsWith('BÊN A:') || line.startsWith('BÊN B:');
      children.push(
        new Paragraph({
          spacing: { before: isHeading ? 120 : 20, after: 40 },
          children: [
            new TextRun({
              text: line,
              bold: isHeading,
              font: 'Times New Roman',
              size: 26,
            }),
          ],
        })
      );
    }

    // Items table (except liquidation which prints financial summary)
    if (docTpl.archetype !== 'liquidation' && payload.items.length > 0) {
      const colHeaders = is6
        ? ['STT', 'Tên hàng hóa / Hạng mục', 'ĐVT', 'SL', 'Đơn giá', 'Thành tiền']
        : ['STT', 'Tên hàng hóa / Hạng mục', 'Thông số kỹ thuật', 'ĐVT', 'SL', 'Đơn giá', 'Thành tiền'];

      const headerRow = new TableRow({
        tableHeader: true,
        children: colHeaders.map(
          (h) =>
            new TableCell({
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: h, bold: true, font: 'Times New Roman', size: 22 })],
                }),
              ],
            })
        ),
      });

      const dataRows = payload.items.map((it) => {
        const vals = is6
          ? [
              it.stt,
              it.thong_so_ky_thuat ? `${it.ten_hang_hoa} (${it.thong_so_ky_thuat})` : it.ten_hang_hoa,
              it.dvt,
              it.so_luong,
              it.don_gia,
              it.thanh_tien,
            ]
          : [
              it.stt,
              it.ten_hang_hoa,
              it.thong_so_ky_thuat,
              it.dvt,
              it.so_luong,
              it.don_gia,
              it.thanh_tien,
            ];
        return new TableRow({
          children: vals.map(
            (val, idx) =>
              new TableCell({
                children: [
                  new Paragraph({
                    alignment:
                      idx === 0 || idx === (is6 ? 2 : 3)
                        ? AlignmentType.CENTER
                        : idx >= (is6 ? 3 : 4)
                        ? AlignmentType.RIGHT
                        : AlignmentType.LEFT,
                    children: [new TextRun({ text: val, font: 'Times New Roman', size: 22 })],
                  }),
                ],
              })
          ),
        });
      });

      const totalRow = new TableRow({
        children: [
          new TableCell({
            columnSpan: is6 ? 5 : 6,
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: 'Tổng cộng giá trị', bold: true, font: 'Times New Roman', size: 22 }),
                ],
              }),
            ],
          }),
          new TableCell({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: s.tong_gia_tri, bold: true, font: 'Times New Roman', size: 22 }),
                ],
              }),
            ],
          }),
        ],
      });

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [headerRow, ...dataRows, totalRow],
        })
      );

      children.push(
        new Paragraph({
          spacing: { before: 80, after: 120 },
          children: [
            new TextRun({
              text: `(Bằng chữ: ${s.tong_gia_tri_bang_chu}.)`,
              italics: true,
              font: 'Times New Roman',
              size: 24,
            }),
          ],
        })
      );
    }

    // Clauses / Archetype body
    if (docTpl.archetype === 'contract') {
      payload.clauses.forEach((cl, idx) => {
        const heading = cl.title.replace(/^Điều\s+\d+\./i, `Điều ${idx + 1}.`);
        children.push(
          new Paragraph({
            spacing: { before: 120, after: 40 },
            children: [new TextRun({ text: heading, bold: true, font: 'Times New Roman', size: 26 })],
          })
        );
        const bodyPlain = stripHtmlToPlain(interpolateText(cl.bodyHtml, s));
        for (const para of bodyPlain.split('\n').filter((p) => p.trim())) {
          children.push(
            new Paragraph({
              alignment: AlignmentType.JUSTIFIED,
              spacing: { after: 80 },
              children: [new TextRun({ text: para.trim(), font: 'Times New Roman', size: 26 })],
            })
          );
        }
      });
    } else if (docTpl.archetype === 'liquidation') {
      const unitLbl = s.don_vi_tien_te || 'đồng';
      const liqLines = [
        `Tổng giá trị hợp đồng đã nghiệm thu hoàn thành: ${s.tong_gia_tri} ${unitLbl} (${s.tong_gia_tri_bang_chu}).`,
        `Giá trị Bên A đã thanh toán: ${s.da_thanh_toan} ${unitLbl}.`,
        `Giá trị Bên A còn phải thanh toán: ${s.con_phai_thanh_toan} ${unitLbl} (${s.con_phai_thanh_toan_bang_chu}).`,
        `Hai bên thống nhất thanh lý Hợp đồng số ${s.so_hop_dong} lập ngày ${s.ngay_ky_full}. Biên bản lập thành ${s.so_ban_thanh_ly} bản, mỗi bên giữ ${s.so_ban_thanh_ly_moi_ben} bản.`,
      ];
      for (const l of liqLines) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 80 },
            children: [new TextRun({ text: l, font: 'Times New Roman', size: 26 })],
          })
        );
      }
    } else if (docTpl.archetype === 'payment-08a') {
      const unitLbl = s.don_vi_tien_te || 'đồng';
      const payLines = [
        `Mã hiệu biểu mẫu: ${s.mau_08a_ma_hieu} — Số: ${s.mau_08a_so} (Ngày ${s.ngay_08a_full}).`,
        `Lũy kế thanh toán kỳ trước: ${s.luy_ke_ky_truoc} ${unitLbl} | Số dư tạm ứng: ${s.so_du_tam_ung} ${unitLbl}.`,
        `Đề nghị thanh toán kỳ này: ${s.de_nghi_thanh_toan_ky_nay} ${unitLbl} (Thanh toán trực tiếp: ${s.de_nghi_truc_tiep} ${unitLbl}; Tạm ứng: ${s.de_nghi_tam_ung} ${unitLbl}).`,
      ];
      for (const l of payLines) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 80 },
            children: [new TextRun({ text: l, font: 'Times New Roman', size: 26 })],
          })
        );
      }
    } else {
      const summary =
        docTpl.archetype === 'negotiation'
          ? `Thời gian thực hiện: ${s.thoi_gian_thuc_hien_ngay} ngày (từ ${s.ngay_bat_dau_full} đến ${s.ngay_hoan_thanh_full}). Biên bản kết thúc lúc ${s.gio_ket_thuc_bbtt}, lập thành ${s.so_ban_bbtt} bản (Bên A giữ ${s.so_ban_bbtt_ben_a} bản, Bên B giữ ${s.so_ban_bbtt_ben_b} bản).`
          : `Hai bên thống nhất nghiệm thu, bàn giao toàn bộ khối lượng đạt yêu cầu theo Hợp đồng số ${s.so_hop_dong}. Biên bản lập thành ${s.so_ban_bbnt} bản có giá trị pháp lý ngang nhau.`;
      children.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { after: 100 },
          children: [new TextRun({ text: summary, font: 'Times New Roman', size: 26 })],
        })
      );
    }

    // Two-column signature block (no border)
    const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: noBorder,
          bottom: noBorder,
          left: noBorder,
          right: noBorder,
          insideHorizontal: noBorder,
          insideVertical: noBorder,
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new TextRun({ text: 'ĐẠI DIỆN BÊN A', bold: true, font: 'Times New Roman', size: 26 })],
                  }),
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new TextRun({ text: s.ben_a_chuc_vu_upper, bold: true, font: 'Times New Roman', size: 24 })],
                  }),
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { after: 720 },
                    children: [new TextRun({ text: '(Ký, ghi rõ họ tên và đóng dấu)', italics: true, font: 'Times New Roman', size: 22 })],
                  }),
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new TextRun({ text: s.ben_a_dai_dien, bold: true, font: 'Times New Roman', size: 26 })],
                  }),
                ],
              }),
              new TableCell({
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new TextRun({ text: 'ĐẠI DIỆN BÊN B', bold: true, font: 'Times New Roman', size: 26 })],
                  }),
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new TextRun({ text: s.ben_b_chuc_vu_upper, bold: true, font: 'Times New Roman', size: 24 })],
                  }),
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { after: 720 },
                    children: [new TextRun({ text: '(Ký, ghi rõ họ tên và đóng dấu)', italics: true, font: 'Times New Roman', size: 22 })],
                  }),
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new TextRun({ text: s.ben_b_dai_dien, bold: true, font: 'Times New Roman', size: 26 })],
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 }, // A4
            margin: { top: 1134, bottom: 1134, left: 1701, right: 850 }, // 20/20/30/15mm NĐ 30/2020
          },
        },
        children,
      },
    ],
  });

  return new Uint8Array(await Packer.toBuffer(doc));
}

// ============================================================================
// COMPLETENESS GUARD & FULL BUNDLE EXPORT (.DOCX / .ZIP)
// ============================================================================

export interface CompletenessWarning {
  field: string;
  labelVi: string;
  labelEn: string;
  severity: 'error' | 'warning';
}

export function checkContractCompleteness(contractCase: ContractCase): CompletenessWarning[] {
  const warnings: CompletenessWarning[] = [];
  if (!contractCase.meta.contractNumber.trim()) {
    warnings.push({ field: 'contractNumber', labelVi: 'Thiếu số hợp đồng', labelEn: 'Missing contract number', severity: 'error' });
  }
  if (!contractCase.meta.packageName.trim()) {
    warnings.push({ field: 'packageName', labelVi: 'Thiếu tên gói thầu / công việc', labelEn: 'Missing package/project name', severity: 'error' });
  }
  if (!contractCase.partyA.name.trim()) {
    warnings.push({ field: 'partyA.name', labelVi: 'Thiếu tên đơn vị Bên A', labelEn: 'Missing Party A name', severity: 'error' });
  }
  if (!contractCase.partyB.name.trim()) {
    warnings.push({ field: 'partyB.name', labelVi: 'Thiếu tên đơn vị Bên B', labelEn: 'Missing Party B name', severity: 'error' });
  }
  if (contractCase.items.length === 0) {
    warnings.push({ field: 'items', labelVi: 'Chưa có dòng hàng hóa / hạng mục nào', labelEn: 'No line items added', severity: 'error' });
  } else {
    const emptyName = contractCase.items.some((i) => !i.name.trim());
    if (emptyName) {
      warnings.push({ field: 'items.name', labelVi: 'Có dòng hàng hóa chưa nhập tên', labelEn: 'Line item missing name', severity: 'warning' });
    }
  }
  if (!contractCase.partyA.representativeName?.trim() || !contractCase.partyB.representativeName?.trim()) {
    warnings.push({ field: 'representatives', labelVi: 'Thiếu tên người đại diện ký kết', labelEn: 'Missing signatory name', severity: 'warning' });
  }
  return warnings;
}

export interface GeneratedContractDoc {
  code: string;
  title: string;
  filename: string;
  bytes: Uint8Array;
  remainingPlaceholders: string[];
}

function base64ToUint8Array(base64: string): Uint8Array {
  if (typeof window !== 'undefined' && typeof window.atob === 'function') {
    const bin = window.atob(base64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

export async function generateSingleContractDoc(
  docTpl: ContractDocTemplate,
  contractCase: ContractCase,
  fetchTemplateBytes?: (url: string) => Promise<ArrayBuffer>
): Promise<GeneratedContractDoc> {
  const payload = buildContractRenderPayload(contractCase);
  const filename = interpolateText(docTpl.fileNamePattern, payload.scalars);
  const hasPerDocOverride = Boolean(contractCase.docOverrides?.[docTpl.code]?.trim());
  const forceStructuredForCustomClauses =
    docTpl.archetype === 'contract' && contractCase.useCustomClausesInWord;

  let bytes: Uint8Array;
  let remainingPlaceholders: string[] = [];

  if (
    docTpl.engineMode === 'docx-xml' &&
    !hasPerDocOverride &&
    !forceStructuredForCustomClauses &&
    (docTpl.customDocxBase64 || docTpl.templateUrl)
  ) {
    let rawBuf: ArrayBuffer | Uint8Array;
    if (docTpl.customDocxBase64) {
      rawBuf = base64ToUint8Array(docTpl.customDocxBase64);
    } else {
      const url = docTpl.templateUrl!;
      if (fetchTemplateBytes) {
        rawBuf = await fetchTemplateBytes(url);
      } else {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Không tải được mẫu ${url} (HTTP ${res.status})`);
        rawBuf = await res.arrayBuffer();
      }
    }
    const filled = await fillContractDocxXml(rawBuf, payload);
    bytes = filled.bytes;
    remainingPlaceholders = filled.remainingPlaceholders;
  } else {
    bytes = await buildStructuredContractDocx(docTpl, contractCase);
  }

  return {
    code: docTpl.code,
    title: docTpl.title,
    filename,
    bytes,
    remainingPlaceholders,
  };
}

export async function generateContractBundleZip(
  pack: ContractPack,
  contractCase: ContractCase,
  fetchTemplateBytes?: (url: string) => Promise<ArrayBuffer>
): Promise<{
  zipFilename: string;
  zipBytes: Uint8Array;
  documents: GeneratedContractDoc[];
}> {
  const enabledSet = new Set(
    contractCase.enabledDocCodes.length > 0
      ? contractCase.enabledDocCodes
      : pack.documents.filter((d) => d.enabledByDefault).map((d) => d.code)
  );

  const selectedDocs = pack.documents
    .filter((d) => enabledSet.has(d.code))
    .sort((a, b) => a.order - b.order);

  const generated: GeneratedContractDoc[] = [];
  const zip = new JSZip();

  for (const docTpl of selectedDocs) {
    const out = await generateSingleContractDoc(docTpl, contractCase, fetchTemplateBytes);
    generated.push(out);
    zip.file(out.filename, out.bytes);
  }

  const payload = buildContractRenderPayload(contractCase);
  const zipFilename = `bo-hop-dong-${payload.scalars.so_hop_dong_slug || pack.slug}.zip`;
  const zipBytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return { zipFilename, zipBytes, documents: generated };
}
