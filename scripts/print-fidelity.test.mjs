import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import JSZip from 'jszip';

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

const { renderXlsxToPrintHtml } = await import('../shared/excel/xlsx-print-html.ts');
const { parseDocxBuffer, parseTextToDocModel } = await import('../shared/engine/parsers.ts');
const { renderDocModel } = await import('../shared/engine/renderers.ts');
const { parseCsvRows, readXlsxSheets } = await import('../shared/excel/excel-tools.ts');
const { extractDocxLayoutHints, chooseNextPageBreakY } = await import(
  '../lib/convert/docx-layout-hints.ts'
);
const {
  reconstructDocModelFromPdfPages,
  parsePdfBuffer,
  estimateOcrCorruptionRatio,
} = await import('../shared/engine/pdf-parser.ts');

async function buildStyledSampleXlsx() {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Báo giá thiết bị" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="#,##0"/>
  </numFmts>
  <fonts count="2">
    <font><sz val="11"/><name val="Times New Roman"/></font>
    <font><b/><sz val="13"/><color rgb="FFFFFFFF"/><name val="Times New Roman"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1D4ED8"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/></border>
    <border>
      <left style="thin"><color rgb="FF334155"/></left>
      <right style="thin"><color rgb="FF334155"/></right>
      <top style="thin"><color rgb="FF334155"/></top>
      <bottom style="medium"><color rgb="FF0F172A"/></bottom>
    </border>
  </borders>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center"/>
    </xf>
  </cellXfs>
</styleSheet>`
  );

  zip.file(
    'xl/sharedStrings.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="4" uniqueCount="4">
  <si><t>BẢNG BÁO GIÁ THIẾT BỊ</t></si>
  <si><t>Hạng mục chính</t></si>
  <si><t>Máy tính trạm AI</t></si>
  <si><t>Màn hình 4K</t></si>
</sst>`
  );

  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>
    <col min="1" max="1" width="18" customWidth="1"/>
    <col min="2" max="2" width="32" customWidth="1"/>
    <col min="3" max="3" width="20" customWidth="1"/>
  </cols>
  <sheetData>
    <row r="1" ht="28" customHeight="1">
      <c r="A1" t="s" s="1"><v>0</v></c>
      <c r="B1" s="1"/>
      <c r="C1" s="1"/>
    </row>
    <row r="2" ht="20" customHeight="1">
      <c r="A2" t="s" s="0"><v>1</v></c>
      <c r="B2" t="s" s="0"><v>2</v></c>
      <c r="C2" s="2"><v>45000000</v></c>
    </row>
    <row r="3" ht="20" customHeight="1">
      <c r="A3" s="0"/>
      <c r="B3" t="s" s="0"><v>3</v></c>
      <c r="C3" s="2"><v>12500000</v></c>
    </row>
  </sheetData>
  <mergeCells count="2">
    <mergeCell ref="A1:C1"/>
    <mergeCell ref="A2:A3"/>
  </mergeCells>
  <printOptions gridLines="1"/>
  <pageMargins left="0.5" right="0.5" top="0.7" bottom="0.7" header="0.3" footer="0.3"/>
  <pageSetup orientation="landscape" paperSize="9"/>
</worksheet>`
  );

  const uint8 = await zip.generateAsync({ type: 'uint8array' });
  return uint8.buffer.slice(uint8.byteOffset, uint8.byteOffset + uint8.byteLength);
}

test('renderXlsxToPrintHtml preserves fills, borders, colspan/rowspan, orientation, and number formatting', async () => {
  const buf = await buildStyledSampleXlsx();
  const rendered = await renderXlsxToPrintHtml(buf, 'Bao-gia.xlsx');

  assert.equal(rendered.sheets.length, 1);
  const sheet = rendered.sheets[0];
  assert.equal(sheet.name, 'Báo giá thiết bị');
  assert.equal(sheet.orientation, 'landscape');
  assert.match(sheet.html, /colspan="3"/);
  assert.match(sheet.html, /rowspan="2"/);
  assert.doesNotMatch(sheet.html, /style="[^"]*font-family:"/);
  assert.match(sheet.html, /background-color:\s*#1d4ed8/i);
  assert.match(sheet.html, /border-bottom:\s*1\.5px solid #0f172a/i);
  assert.match(sheet.html, /BẢNG BÁO GIÁ THIẾT BỊ/);
  assert.match(sheet.html, /45[.,]000[.,]000/);
  assert.equal(sheet.rawRows[1][1], 'Máy tính trạm AI');
  assert.match(sheet.rawRows[2][2], /12[.,]500[.,]000/);
});

test('parseCsv strips UTF-8 BOM, detects semicolon delimiter, and avoids injecting fake title headings', async () => {
  const csv = '\uFEFFMã;Tên sản phẩm;Đơn giá\nSP01;Bàn phím cơ;1500000\nSP02;Chuột không dây;850000';
  const model = await parseTextToDocModel(csv, 'csv', 'bang-gia.csv');
  assert.equal(model.body.length, 1);
  assert.equal(model.body[0].type, 'table');
  assert.equal(model.body[0].rows.length, 3);
  assert.equal(model.body[0].rows[0].cells[0].content[0].text, 'Mã');
  assert.equal(model.body[0].rows[1].cells[1].content[0].text, 'Bàn phím cơ');
});

test('parseXml preserves raw XML markup verbatim without turning it into JSON', async () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<invoice id="HD01"><total>2500000</total></invoice>`;
  const model = await parseTextToDocModel(xml, 'xml', 'hoa-don.xml');
  const fullText = model.body
    .filter((b) => b.type === 'paragraph')
    .map((b) => b.content.map((c) => (c.type === 'text' ? c.text : '')).join(''))
    .join('\n');
  assert.match(fullText, /<invoice id="HD01"><total>2500000<\/total><\/invoice>/);
});

test('parseMarkdown parses inline bold, italic, and inline code runs cleanly', async () => {
  const md = `# Báo cáo\n\nNội dung có **chữ đậm**, *chữ nghiêng*, và \`mã lệnh\`.`;
  const model = await parseTextToDocModel(md, 'md', 'bao-cao.md');
  const para = model.body.find((b) => b.type === 'paragraph');
  assert.ok(para, 'Expected paragraph block');
  assert.ok(
    para.content.some(
      (r) => r.type === 'text' && r.text === 'chữ đậm' && r.marks?.includes('bold')
    )
  );
  assert.ok(
    para.content.some(
      (r) => r.type === 'text' && r.text === 'chữ nghiêng' && r.marks?.includes('italic')
    )
  );
  assert.ok(para.content.some((r) => r.type === 'text' && r.text === 'mã lệnh'));
});

async function buildSampleQuotationDocx() {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:tbl>
      <w:tblGrid><w:gridCol w:w="10205"/></w:tblGrid>
      <w:tr>
        <w:tc>
          <w:tcPr>
            <w:tcBorders><w:left w:val="single" w:color="1B365D" w:sz="18"/></w:tcBorders>
            <w:shd w:val="clear" w:fill="F4F7FA"/>
          </w:tcPr>
          <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>CÔNG TY TNHH MẪU</w:t></w:r></w:p>
          <w:p><w:r><w:t>Email: a@example.com | ĐT: 0901.000.111</w:t></w:r></w:p>
        </w:tc>
      </w:tr>
    </w:tbl>
    <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>PHIẾU BÁO GIÁ</w:t></w:r></w:p>
    <w:tbl>
      <w:tblPr>
        <w:tblBorders>
          <w:top w:val="single" w:color="8C9BA5" w:sz="4"/>
          <w:left w:val="single" w:color="8C9BA5" w:sz="4"/>
          <w:bottom w:val="single" w:color="8C9BA5" w:sz="4"/>
          <w:right w:val="single" w:color="8C9BA5" w:sz="4"/>
          <w:insideH w:val="single" w:color="8C9BA5" w:sz="4"/>
          <w:insideV w:val="single" w:color="8C9BA5" w:sz="4"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tblGrid>
        <w:gridCol w:w="800"/>
        <w:gridCol w:w="4200"/>
        <w:gridCol w:w="1600"/>
        <w:gridCol w:w="1000"/>
      </w:tblGrid>
      <w:tr>
        <w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>
        <w:tc><w:tcPr><w:shd w:val="clear" w:fill="1B365D"/></w:tcPr><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>STT</w:t></w:r></w:p></w:tc>
        <w:tc><w:tcPr><w:shd w:val="clear" w:fill="1B365D"/></w:tcPr><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Hàng hóa</w:t></w:r></w:p></w:tc>
        <w:tc><w:tcPr><w:shd w:val="clear" w:fill="1B365D"/></w:tcPr><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Model</w:t></w:r></w:p></w:tc>
        <w:tc><w:tcPr><w:shd w:val="clear" w:fill="1B365D"/></w:tcPr><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>SL</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:trPr><w:cantSplit/></w:trPr>
        <w:tc><w:tcPr><w:shd w:val="clear" w:fill="DCE6F1"/></w:tcPr><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>I</w:t></w:r></w:p></w:tc>
        <w:tc><w:tcPr><w:gridSpan w:val="3"/><w:shd w:val="clear" w:fill="DCE6F1"/></w:tcPr><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Hệ thống LED</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>1</w:t></w:r></w:p></w:tc>
        <w:tc>
          <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Bảng LED Q3.0H</w:t></w:r></w:p>
          <w:p><w:r><w:t>- Điểm ảnh: 3mm</w:t></w:r></w:p>
          <w:p><w:r><w:t>- Kích thước: 320*160mm</w:t></w:r></w:p>
        </w:tc>
        <w:tc><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>Q3.0H</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>700</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:trPr><w:cantSplit/></w:trPr>
        <w:tc><w:tcPr><w:gridSpan w:val="4"/><w:shd w:val="clear" w:fill="EEF3F8"/></w:tcPr><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>TỔNG CỘNG</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
    <w:tbl>
      <w:tblPr>
        <w:tblBorders>
          <w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tr>
        <w:trPr><w:cantSplit/></w:trPr>
        <w:tc><w:p><w:r><w:t>Điều kiện thương mại</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>ĐẠI DIỆN CÔNG TY</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850"/></w:sectPr>
  </w:body>
</w:document>`
  );
  const uint8 = await zip.generateAsync({ type: 'uint8array' });
  return uint8.buffer.slice(uint8.byteOffset, uint8.byteOffset + uint8.byteLength);
}

test('parseDocxBuffer + renderDocModel exports multi-table quotation DOCX cleanly to XLSX, CSV, MD, XML, TXT, and HTML', async () => {
  const buf = await buildSampleQuotationDocx();
  const model = await parseDocxBuffer(buf, 'Phieu_Bao_Gia_Mau');

  // Verify OOXML parser preserved all 3 tables, colSpan, shading, borders, and cell line breaks
  const tables = model.body.filter((b) => b.type === 'table');
  assert.equal(tables.length, 3);
  assert.equal(tables[1].rows.length, 4);
  assert.equal(tables[1].rows[1].cells[1].colSpan, 3);
  assert.equal(tables[1].rows[0].cells[0].header, true);
  assert.equal(tables[1].rows[0].cells[0].bgColor, '#1B365D');
  assert.equal(tables[2].borders, 'none');

  // 1. CSV: must export COMPLETE document in reading order (letterhead + title + 4-col table + footer) with uniform 4 columns
  const csvRes = await renderDocModel(model, 'csv');
  const csvRows = parseCsvRows(csvRes.previewText || '');
  assert.ok(csvRows.length >= 8, `Expected complete CSV with letterhead, table, and footer, got ${csvRows.length} rows`);
  for (const r of csvRows) {
    assert.equal(r.length, 4, `Expected uniform 4 columns across all CSV rows, got ${r.length}`);
  }
  const csvFlat = csvRows.map((r) => r.join(' | ')).join('\n');
  assert.match(csvFlat, /CÔNG TY TNHH MẪU/);
  assert.match(csvFlat, /Email: a@example\.com \| ĐT: 0901\.000\.111/);
  assert.match(csvFlat, /PHIẾU BÁO GIÁ/);
  assert.match(csvFlat, /Điều kiện thương mại/);
  assert.match(csvFlat, /ĐẠI DIỆN CÔNG TY/);
  const hdrIdx = csvRows.findIndex((r) => r[0] === 'STT' && r[1] === 'Hàng hóa');
  assert.ok(hdrIdx > 0, 'Expected quotation table header row after letterhead/title');
  assert.equal(csvRows[hdrIdx + 2][3], '700');
  assert.match(csvRows[hdrIdx + 2][1], /Bảng LED Q3\.0H\n- Điểm ảnh: 3mm/);
  assert.equal(csvRows[hdrIdx + 3][0], 'TỔNG CỘNG');

  // 2. XLSX: must produce multi-sheet styled workbook with NoiDung + BangDuLieu, styles.xml, cols, mergeCells
  const xlsxRes = await renderDocModel(model, 'xlsx');
  const xlsxBytes = new Uint8Array(await xlsxRes.blob.arrayBuffer());
  const xlsxZip = await JSZip.loadAsync(xlsxBytes);
  assert.ok(xlsxZip.file('xl/styles.xml'), 'Expected xl/styles.xml in generated XLSX');
  const sheets = await readXlsxSheets(xlsxBytes);
  assert.equal(sheets.length, 2);
  assert.equal(sheets[0].name, 'NoiDung');
  assert.equal(sheets[1].name, 'BangDuLieu');
  assert.equal(sheets[1].rows.length, 4);
  assert.equal(sheets[1].rows[2][3], '700');
  assert.match(sheets[1].rows[2][1], /Bảng LED Q3\.0H\n- Điểm ảnh: 3mm/);

  // 3. Markdown: must format letterhead as blockquote, escape pipes, pad colSpan rows to uniform GFM column count
  const mdRes = await renderDocModel(model, 'md');
  const md = mdRes.previewText || '';
  assert.match(md, /> \*\*CÔNG TY TNHH MẪU\*\*/);
  assert.match(md, /Email: a@example\.com \| ĐT: 0901\.000\.111/);
  const gfmTableLines = md.split('\n').filter((l) => l.startsWith('| ') && l.endsWith(' |'));
  assert.equal(gfmTableLines.length, 5); // header + separator + 3 rows
  for (const line of gfmTableLines) {
    // Unescaped pipes must equal 5 (4 columns => 5 delimiters)
    const unescapedPipes = line.replace(/\\\|/g, '').match(/\|/g) || [];
    assert.equal(unescapedPipes.length, 5, `Mismatched GFM column count in line: ${line}`);
  }
  assert.match(md, /<br>- Điểm ảnh: 3mm/);

  // 4. XML & TXT & HTML
  const xmlRes = await renderDocModel(model, 'xml');
  assert.match(xmlRes.previewText || '', /<table columns="4" borders="all">/);
  assert.match(xmlRes.previewText || '', /colSpan="3"/);
  assert.match(xmlRes.previewText || '', /<line>- Điểm ảnh: 3mm<\/line>/);

  const txtRes = await renderDocModel(model, 'txt');
  assert.match(txtRes.previewText || '', /CÔNG TY TNHH MẪU\nEmail: a@example\.com/);
  assert.match(txtRes.previewText || '', /\[ I\. Hệ thống LED \]/);

  const htmlRes = await renderDocModel(model, 'html');
  assert.match(htmlRes.previewText || '', /<thead>/);
  assert.match(htmlRes.previewText || '', /colspan="3"/);
});

test('extractDocxLayoutHints and chooseNextPageBreakY honor Word pgSz, pgMar, tblHeader, and per-row cantSplit', async () => {
  const buf = await buildSampleQuotationDocx();
  const hints = await extractDocxLayoutHints(buf);

  assert.equal(Math.round(hints.pageWidthPt || 0), 595);
  assert.equal(Math.round(hints.pageHeightPt || 0), 842);
  assert.equal(hints.marginsPt?.top, 42.5);
  assert.equal(hints.marginsPt?.bottom, 42.5);
  assert.equal(hints.tables.length, 3);
  assert.equal(hints.tables[1].hasHeaderRepeat, true);
  assert.equal(hints.tables[1].rows.length, 4);
  assert.equal(hints.tables[1].rows[0].isHeader, true);
  assert.equal(hints.tables[1].rows[0].cantSplit, true);
  assert.equal(hints.tables[1].rows[1].cantSplit, true);
  assert.equal(hints.tables[1].rows[2].cantSplit, false);
  assert.equal(hints.tables[1].rows[3].cantSplit, true);
  assert.equal(hints.tables[2].rows[0].cantSplit, true);

  // Splittable row (cantSplit=false) breaks at the lowest clean visual line <= idealEndY
  const splitCut = chooseNextPageBreakY({
    curY: 0,
    canvasHeight: 10000,
    maxSlicePx: 2018,
    repeatHdrH: 0,
    scale: 2,
    rowBreaksPx: [0, 520, 620, 690, 2300],
    lineBreaksPx: [740, 1200, 1850, 1980, 2060],
    rowRanges: [
      { topPx: 520, bottomPx: 620, cantSplit: true, isHeader: true, tableHeaderH: 100 },
      { topPx: 620, bottomPx: 690, cantSplit: true, isHeader: false, tableHeaderH: 100 },
      { topPx: 690, bottomPx: 2300, cantSplit: false, isHeader: false, tableHeaderH: 100 },
    ],
  });
  assert.equal(splitCut, 1980);

  // Unbreakable row (cantSplit=true) moves intact to the next page when it fits on a fresh page
  const intactCut = chooseNextPageBreakY({
    curY: 3000,
    canvasHeight: 10000,
    maxSlicePx: 2018,
    repeatHdrH: 100,
    scale: 2,
    rowBreaksPx: [4200, 5200],
    lineBreaksPx: [4300, 4850, 4910],
    rowRanges: [
      { topPx: 1000, bottomPx: 4200, cantSplit: false, isHeader: false, tableHeaderH: 100 },
      { topPx: 4200, bottomPx: 5200, cantSplit: true, isHeader: false, tableHeaderH: 100 },
    ],
  });
  assert.equal(intactCut, 4200);
});

test('real quotation DOCX sample in workspace root converts cleanly across all formats (if present)', async () => {
  const samplePath = path.join(ROOT, 'Phieu_Bao_Gia_Noi_That_Sen_Tuan_PA_Q3.0.docx');
  if (!fs.existsSync(samplePath)) return;

  const raw = fs.readFileSync(samplePath);
  const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const model = await parseDocxBuffer(buf, 'Phieu_Bao_Gia_Noi_That_Sen_Tuan_PA_Q3.0');

  const tables = model.body.filter((b) => b.type === 'table');
  assert.equal(tables.length, 3);
  assert.equal(tables[1].rows.length, 20);

  const csvRes = await renderDocModel(model, 'csv');
  const csvRows = parseCsvRows(csvRes.previewText || '');
  assert.ok(csvRows.length >= 35, `Expected full quotation CSV (letterhead + intro + 20 table rows + terms/signature), got ${csvRows.length}`);
  for (const r of csvRows) {
    assert.equal(r.length, 6, `Expected uniform 6 columns in every CSV row, got ${r.length}`);
  }
  const csvJoinedAll = csvRows.map((r) => r.join(' ')).join('\n');
  assert.match(csvJoinedAll, /DOANH NGHIỆP TƯ NHÂN NỘI THẤT SEN TUẤN/);
  assert.match(csvJoinedAll, /Kính gửi: Ban quản lý dự án xã Bằng Thành/);
  assert.match(csvJoinedAll, /CÁC ĐIỀU KIỆN THƯƠNG MẠI:/);
  assert.match(csvJoinedAll, /Nguyễn Thị Sen/);
  const hdrIdx = csvRows.findIndex((r) => r[0] === 'STT' && r[1] === 'Hàng hóa yêu cầu');
  assert.ok(hdrIdx > 0, 'Expected quotation table header after letterhead and intro');
  assert.equal(csvRows[hdrIdx + 2][5], '700');
  assert.equal(csvRows[hdrIdx + 19][0], 'TỔNG CỘNG (I) + (II)');

  // Verify 100% of raw DOCX text characters are preserved in CSV output
  const zip = await JSZip.loadAsync(buf);
  const docXml = await zip.file('word/document.xml').async('string');
  const rawChars = (docXml.match(/<w:t\b[^>]*>[\s\S]*?<\/w:t>/g) || [])
    .map((s) =>
      s
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
    )
    .join('')
    .replace(/\s+/g, '');
  const csvChars = csvRows.flat().join('').replace(/\s+/g, '');
  assert.equal(csvChars.length, rawChars.length, 'CSV output must preserve 100% of DOCX text characters');

  // Verify OOXML layout hints & Word-faithful cantSplit pagination solver on real DOCX
  const hints = await extractDocxLayoutHints(buf);
  assert.equal(Math.round(hints.pageWidthPt || 0), 595);
  assert.equal(Math.round(hints.pageHeightPt || 0), 842);
  assert.equal(hints.marginsPt?.top, 42.5);
  assert.equal(hints.marginsPt?.bottom, 42.5);
  assert.equal(hints.tables.length, 3);
  assert.equal(hints.tables[1].hasHeaderRepeat, true);
  assert.equal(hints.tables[1].rows.length, 20);
  // Row 0 (header), Row 1 (Section I): cantSplit=true; Row 2 (Item 1) & Row 5 (Item 4): cantSplit=false; Row 6 (Item 5): cantSplit=true
  assert.equal(hints.tables[1].rows[0].isHeader, true);
  assert.equal(hints.tables[1].rows[0].cantSplit, true);
  assert.equal(hints.tables[1].rows[1].cantSplit, true);
  assert.equal(hints.tables[1].rows[2].cantSplit, false);
  assert.equal(hints.tables[1].rows[3].cantSplit, true);
  assert.equal(hints.tables[1].rows[5].cantSplit, false);
  assert.equal(hints.tables[1].rows[6].cantSplit, true);

  // Verify pagination solver splits cantSplit=false row (Item 1 on Page 1) instead of leaving 65% blank
  const page1Cut = chooseNextPageBreakY({
    curY: 0,
    canvasHeight: 16000,
    maxSlicePx: 2018,
    repeatHdrH: 0,
    scale: 2,
    rowBreaksPx: [0, 520, 620, 690, 2300],
    lineBreaksPx: [740, 1200, 1850, 1980, 2060],
    rowRanges: [
      { topPx: 520, bottomPx: 620, cantSplit: true, isHeader: true, tableHeaderH: 100 },
      { topPx: 620, bottomPx: 690, cantSplit: true, isHeader: false, tableHeaderH: 100 },
      { topPx: 690, bottomPx: 2300, cantSplit: false, isHeader: false, tableHeaderH: 100 },
    ],
  });
  assert.equal(page1Cut, 1980, 'Expected cantSplit=false row to split cleanly at last visual line <= idealEndY');

  // Verify pagination solver moves cantSplit=true row (e.g. Item 5 on Page 6) intact to next page
  const page6Cut = chooseNextPageBreakY({
    curY: 9000,
    canvasHeight: 16000,
    maxSlicePx: 2018,
    repeatHdrH: 100,
    scale: 2,
    rowBreaksPx: [10200, 11200],
    lineBreaksPx: [10300, 10850, 10910],
    rowRanges: [
      { topPx: 3000, bottomPx: 10200, cantSplit: false, isHeader: false, tableHeaderH: 100 },
      { topPx: 10200, bottomPx: 11200, cantSplit: true, isHeader: false, tableHeaderH: 100 },
    ],
  });
  assert.equal(page6Cut, 10200, 'Expected cantSplit=true row straddling page bottom to move intact to next page');

  const xlsxRes = await renderDocModel(model, 'xlsx');
  const xlsxSheets = await readXlsxSheets(new Uint8Array(await xlsxRes.blob.arrayBuffer()));
  assert.equal(xlsxSheets.length, 2);
  assert.equal(xlsxSheets[1].rows.length, 20);
  assert.equal(xlsxSheets[1].rows[0].length, 6);
  assert.equal(xlsxSheets[1].rows[2][5], '700');

  const mdRes = await renderDocModel(model, 'md');
  const gfmLines = (mdRes.previewText || '').split('\n').filter((l) => l.startsWith('| ') && l.endsWith(' |'));
  assert.equal(gfmLines.length, 21); // 1 header + 1 separator + 19 data/section/total rows
  for (const line of gfmLines) {
    const pipes = line.replace(/\\\|/g, '').match(/\|/g) || [];
    assert.equal(pipes.length, 7, `Expected 7 pipe delimiters (6 cols) in: ${line.slice(0, 120)}`);
  }
});

test('reconstructDocModelFromPdfPages preserves callout, tables, colSpan, shading, multi-page dedup, and exports format-preserving DOCX/XLSX/CSV/MD/HTML', async () => {
  const xCols = [42, 85, 340, 445, 553]; // 4 columns across A4 width (595pt)
  const p1Rows = [140, 165, 190, 235]; // 3 rows on page 1: header, group row (colSpan=3), data row 1
  const p2Rows = [60, 85, 125]; // 2 rows on page 2: repeated header + data row 2

  const buildGridLines = (xs, ys, skipInnerVOnRowIdx = -1) => {
    const hLines = ys.map((y) => ({ x1: xs[0], y1: y, x2: xs[xs.length - 1], y2: y }));
    const vLines = [];
    for (let r = 0; r < ys.length - 1; r++) {
      for (let c = 0; c < xs.length; c++) {
        // On merged group row, omit inner vertical dividers after column 1
        if (r === skipInnerVOnRowIdx && c > 1 && c < xs.length - 1) continue;
        vLines.push({ x1: xs[c], y1: ys[r], x2: xs[c], y2: ys[r + 1] });
      }
    }
    return { hLines, vLines };
  };

  const p1Grid = buildGridLines(xCols, p1Rows, 1);
  const p2Grid = buildGridLines(xCols, p2Rows);

  const pages = [
    {
      pageNumber: 1,
      widthPt: 595,
      heightPt: 842,
      spans: [
        // Shaded callout letterhead box (y: 40..88)
        { text: 'CÔNG TY TNHH MẪU PDF', x: 52, y: 48, width: 180, height: 12, fontSizePt: 11, fontName: 'TimesNewRomanPS-BoldMT' },
        { text: 'Email: sales@example.com | ĐT: 0909.123.456', x: 52, y: 66, width: 220, height: 10, fontSizePt: 10, fontName: 'TimesNewRomanPSMT' },
        // Centered bold document title
        { text: 'PHIẾU BÁO GIÁ THIẾT BỊ', x: 205, y: 105, width: 185, height: 15, fontSizePt: 14, fontName: 'TimesNewRomanPS-BoldMT' },
        // Page 1 Table Row 0 (Header)
        { text: 'STT', x: 54, y: 147, width: 20, height: 11, fontSizePt: 10, fontName: 'TimesNewRomanPS-BoldMT' },
        { text: 'Hàng hóa', x: 180, y: 147, width: 55, height: 11, fontSizePt: 10, fontName: 'TimesNewRomanPS-BoldMT' },
        { text: 'Model', x: 375, y: 147, width: 35, height: 11, fontSizePt: 10, fontName: 'TimesNewRomanPS-BoldMT' },
        { text: 'SL', x: 492, y: 147, width: 15, height: 11, fontSizePt: 10, fontName: 'TimesNewRomanPS-BoldMT' },
        // Page 1 Table Row 1 (Group row with colSpan=3)
        { text: 'I', x: 60, y: 172, width: 8, height: 11, fontSizePt: 10, fontName: 'TimesNewRomanPS-BoldMT' },
        { text: 'Hạng mục màn hình LED', x: 92, y: 172, width: 150, height: 11, fontSizePt: 10, fontName: 'TimesNewRomanPS-BoldMT' },
        // Page 1 Table Row 2 (Item 1)
        { text: '1', x: 60, y: 198, width: 8, height: 10, fontSizePt: 10, fontName: 'TimesNewRomanPSMT' },
        { text: 'Màn hình LED P3.0', x: 92, y: 198, width: 110, height: 10, fontSizePt: 10, fontName: 'TimesNewRomanPS-BoldMT' },
        { text: '- Độ sáng: 1200 nit', x: 92, y: 214, width: 105, height: 10, fontSizePt: 10, fontName: 'TimesNewRomanPSMT' },
        { text: 'Q3.0H', x: 374, y: 198, width: 38, height: 10, fontSizePt: 10, fontName: 'TimesNewRomanPSMT' },
        { text: '700', x: 490, y: 198, width: 20, height: 10, fontSizePt: 10, fontName: 'TimesNewRomanPSMT' },
      ],
      hLines: [
        // Callout box borders
        { x1: 42, y1: 40, x2: 553, y2: 40 },
        { x1: 42, y1: 88, x2: 553, y2: 88 },
        ...p1Grid.hLines,
      ],
      vLines: [
        { x1: 42, y1: 40, x2: 42, y2: 88 },
        { x1: 553, y1: 40, x2: 553, y2: 88 },
        ...p1Grid.vLines,
      ],
      filledRects: [
        { x: 42, y: 40, width: 511, height: 48, colorHex: '#F4F7FA' },
        { x: 42, y: 140, width: 511, height: 25, colorHex: '#1B365D' },
        { x: 42, y: 165, width: 511, height: 25, colorHex: '#DCE6F1' },
      ],
    },
    {
      pageNumber: 2,
      widthPt: 595,
      heightPt: 842,
      spans: [
        // Repeated header on Page 2 (should be deduplicated when merged into Page 1 table!)
        { text: 'STT', x: 54, y: 67, width: 20, height: 11, fontSizePt: 10, fontName: 'TimesNewRomanPS-BoldMT' },
        { text: 'Hàng hóa', x: 180, y: 67, width: 55, height: 11, fontSizePt: 10, fontName: 'TimesNewRomanPS-BoldMT' },
        { text: 'Model', x: 375, y: 67, width: 35, height: 11, fontSizePt: 10, fontName: 'TimesNewRomanPS-BoldMT' },
        { text: 'SL', x: 492, y: 67, width: 15, height: 11, fontSizePt: 10, fontName: 'TimesNewRomanPS-BoldMT' },
        // Continuation Row (Item 2)
        { text: '2', x: 60, y: 98, width: 8, height: 10, fontSizePt: 10, fontName: 'TimesNewRomanPSMT' },
        { text: 'Bộ xử lý hình ảnh', x: 92, y: 98, width: 100, height: 10, fontSizePt: 10, fontName: 'TimesNewRomanPSMT' },
        { text: 'VX600', x: 374, y: 98, width: 36, height: 10, fontSizePt: 10, fontName: 'TimesNewRomanPSMT' },
        { text: '2', x: 494, y: 98, width: 10, height: 10, fontSizePt: 10, fontName: 'TimesNewRomanPSMT' },
        // 2-column borderless terms + signature footer
        { text: 'Điều kiện thương mại: Bảo hành 24 tháng', x: 44, y: 180, width: 200, height: 10, fontSizePt: 10, fontName: 'TimesNewRomanPSMT' },
        { text: 'ĐẠI DIỆN CÔNG TY', x: 390, y: 180, width: 115, height: 10, fontSizePt: 10, fontName: 'TimesNewRomanPS-BoldMT' },
        { text: 'Hiệu lực báo giá: 15 ngày', x: 44, y: 198, width: 140, height: 10, fontSizePt: 10, fontName: 'TimesNewRomanPSMT' },
        { text: 'Nguyễn Văn A', x: 410, y: 198, width: 75, height: 10, fontSizePt: 10, fontName: 'TimesNewRomanPS-BoldMT' },
      ],
      hLines: p2Grid.hLines,
      vLines: p2Grid.vLines,
      filledRects: [
        { x: 42, y: 60, width: 511, height: 25, colorHex: '#1B365D' },
      ],
    },
  ];

  const { model, pdfMeta } = reconstructDocModelFromPdfPages(pages, 'Bao_Gia_Tu_PDF');
  assert.equal(pdfMeta.isScannedLikely, false);
  assert.equal(pdfMeta.parsedPages, 2);
  assert.equal(model.page.orientation, 'portrait');
  assert.equal(model.page.fontFamily, 'Times New Roman');

  // Verify callout box, merged 4-row main table (repeated header deduplicated!), and borderless 2-col footer
  const tables = model.body.filter((b) => b.type === 'table');
  assert.equal(tables.length, 3, `Expected 3 tables (callout + merged data table + 2-col footer), got ${tables.length}`);
  assert.equal(tables[0].borders, 'outer');
  assert.equal(tables[0].rows[0].cells[0].bgColor, '#F4F7FA');

  const mainTable = tables[1];
  assert.equal(mainTable.rows.length, 4, 'Expected repeated page-2 header to be deduplicated into 4 total rows');
  assert.equal(mainTable.rows[0].cells[0].bgColor, '#1B365D');
  assert.equal(mainTable.rows[0].cells[0].header, true);
  assert.equal(mainTable.rows[1].cells[1].colSpan, 3);
  assert.equal(mainTable.columnWidthsMm?.length, 4);
  assert.equal(tables[2].borders, 'none');

  // Export PDF DocModel -> DOCX and inspect real OOXML formatting
  const docxRes = await renderDocModel(model, 'docx');
  const docxZip = await JSZip.loadAsync(new Uint8Array(await docxRes.blob.arrayBuffer()));
  const docXml = await docxZip.file('word/document.xml').async('string');
  assert.match(docXml, /w:fill="1B365D"/i, 'DOCX must preserve dark navy header shading');
  assert.match(docXml, /w:color w:val="FFFFFF"/i, 'DOCX must use white text on dark header shading');
  assert.match(docXml, /w:gridSpan w:val="3"/, 'DOCX must preserve horizontal merged cells');
  assert.match(docXml, /w:fill="F4F7FA"/i, 'DOCX must preserve callout box shading');
  assert.match(docXml, /PHIẾU BÁO GIÁ THIẾT BỊ/);
  assert.match(docXml, /Bộ xử lý hình ảnh/);
  assert.match(docXml, /ĐẠI DIỆN CÔNG TY/);

  // Export PDF DocModel -> CSV, XLSX, MD, HTML cleanly
  const csvRes = await renderDocModel(model, 'csv');
  assert.match(csvRes.previewText || '', /CÔNG TY TNHH MẪU PDF/);
  assert.match(csvRes.previewText || '', /Bộ xử lý hình ảnh/);

  const xlsxRes = await renderDocModel(model, 'xlsx');
  const xlsxSheets = await readXlsxSheets(new Uint8Array(await xlsxRes.blob.arrayBuffer()));
  assert.equal(xlsxSheets.length, 2);
  assert.equal(xlsxSheets[1].rows.length, 4);
  assert.equal(xlsxSheets[1].rows[3][2], 'VX600');

  const mdRes = await renderDocModel(model, 'md');
  assert.match(mdRes.previewText || '', /\| \*\*STT\*\* \| \*\*Hàng hóa\*\* \| \*\*Model\*\* \| \*\*SL\*\* \|/);

  const htmlRes = await renderDocModel(model, 'html');
  assert.match(htmlRes.previewText || '', /colspan="3"/);
});

test('reconstructDocModelFromPdfPages flags scanned PDFs with empty text layer for Hybrid Vision AI', () => {
  const scanned = reconstructDocModelFromPdfPages(
    [
      {
        pageNumber: 1,
        widthPt: 595,
        heightPt: 842,
        spans: [],
        hLines: [],
        vLines: [],
        filledRects: [],
      },
    ],
    'Hoa_Don_Scan'
  );
  assert.equal(scanned.pdfMeta.isScannedLikely, true);
  assert.equal(scanned.pdfMeta.avgCharsPerPage, 0);
});

test('parseTextToDocModel + renderDocModel never fabricates phantom Hà Nội / today header on Vietnamese administrative documents', async () => {
  const vnAdminText = [
    'UBND XÃ THƯỢNG MINH',
    'PHÒNG VĂN HÓA - XÃ HỘI',
    'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',
    'Độc lập - Tự do - Hạnh phúc',
    'Số: 32 /QĐ-VHXH',
    'Thượng Minh, ngày 06 tháng 12 năm 2026',
    'QUYẾT ĐỊNH',
    'Về việc Chỉ định thầu gói thầu: Mua sắm Trang thiết bị tập luyện thể thao đơn giản',
    'Điều 1. Chỉ định thầu gói thầu.',
  ].join('\n\n');

  const model = parseTextToDocModel(vnAdminText, 'md', '32 QUYET DINH CHI DINH GOI THAU001');
  assert.equal(model.meta.vn, undefined, 'Parser must not fabricate synthetic meta.vn header');

  const docxRes = await renderDocModel(model, 'docx');
  const docxZip = await JSZip.loadAsync(new Uint8Array(await docxRes.blob.arrayBuffer()));
  const docXml = await docxZip.file('word/document.xml').async('string');

  assert.doesNotMatch(docXml, /Hà Nội/, 'DOCX must never inject fabricated Hà Nội location');
  assert.match(docXml, /Thượng Minh, ngày 06 tháng 12 năm 2026/);
  const quocHieuCount = (docXml.match(/CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM/g) || []).length;
  assert.equal(quocHieuCount, 1, 'Quốc hiệu must not be duplicated');
});

test('estimateOcrCorruptionRatio distinguishes clean Vietnamese legal PDFs from garbled scanner OCR PDFs', async () => {
  const cleanSpans = [
    'Căn cứ Luật Đấu thầu số 22/2023/QH15 được sửa đổi, bổ sung bởi Luật số 90/2025/QH15;',
    'Căn cứ Nghị định số 214/2025/NĐ-CP ngày 04 tháng 8 năm 2025 của Chính phủ;',
    'Căn cứ Thông tư 79/2025/TT-BTC và Quyết định số 634/QĐ-UBND ngày 13/8/2026 của UBND xã Thượng Minh.',
  ].map((text, idx) => ({ text, x: 40, y: 40 + idx * 14, width: 400, height: 12, fontSizePt: 12 }));
  assert.ok(
    estimateOcrCorruptionRatio(cleanSpans) < 0.03,
    'Clean Vietnamese legal text must have near-zero OCR noise ratio'
  );

  const garbledSpans = [
    'Cdn c* Quytit dinh sii OSltgO-UAlfO ngdy t3/8/2026 cia TJBND xd Thrqng Minh vi viQc phdn td',
    'Doanh nghiQp tu nhdn nQi thdt Sen Tu6n d4o g6i thAu c6c th6n tr6n ilia bhn',
  ].map((text, idx) => ({ text, x: 40, y: 40 + idx * 14, width: 400, height: 12, fontSizePt: 12 }));
  assert.ok(
    estimateOcrCorruptionRatio(garbledSpans) >= 0.2,
    'Garbled scanner OCR text must trigger high OCR noise ratio'
  );

  // Verify directly on the real scanned PDF sample if present in workspace root
  const samplePdfPath = path.join(ROOT, '32 QUYET DINH CHI DINH GOI THAU001.pdf');
  if (!fs.existsSync(samplePdfPath)) return;
  const raw = fs.readFileSync(samplePdfPath);
  const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const parsed = await parsePdfBuffer(buf, '32 QUYET DINH CHI DINH GOI THAU001');
  assert.equal(parsed.pdfMeta.totalPages, 3);
  assert.equal(parsed.pdfMeta.hasInvisibleOcrLayer, true);
  assert.equal(parsed.pdfMeta.isGarbledOcrLikely, true);
  assert.equal(parsed.pdfMeta.isScannedLikely, true);
  assert.ok(
    parsed.pdfMeta.ocrNoiseRatio >= 0.1,
    `Expected high OCR noise ratio on garbled scanner PDF, got ${parsed.pdfMeta.ocrNoiseRatio}`
  );
  assert.equal(parsed.model.meta.vn, undefined);
});
