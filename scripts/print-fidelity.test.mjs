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
const { parseTextToDocModel } = await import('../shared/engine/parsers.ts');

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
