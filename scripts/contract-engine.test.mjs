import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import JSZip from 'jszip';
import mammoth from 'mammoth';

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
  buildContractRenderPayload,
  computeContractTotals,
  formatContractMoney,
  formatLegalCitationsTextarea,
  normalizeLegalCitationLine,
  parseContractDateParts,
  parseContractNumberInput,
  parseLegalCitationsText,
  serializeContractDateParts,
  splitIsoDate,
} = await import('../shared/contracts/schema.ts');
const { SYSTEM_CONTRACT_PACKS, createDemoContractCaseForPack } = await import(
  '../shared/contracts/presets.ts'
);
const {
  buildContractDocumentPreviewHtml,
  fillContractDocxXml,
  generateContractBundleZip,
  buildStructuredContractDocx,
  checkContractCompleteness,
} = await import('../shared/contracts/docx-bundle-engine.ts');

const TEMPLATE_DIR = path.join(
  ROOT,
  'public/templates/contracts/mua-sam-thiet-bi-tron-goi'
);

const DEMO_DATA = JSON.parse(
  fs.readFileSync(path.join(TEMPLATE_DIR, 'demo-data.json'), 'utf8')
);

const DOCX_FILES = [
  '01-bien-ban-thuong-thao-hop-dong.docx',
  '02-hop-dong-kinh-te.docx',
  '03-bien-ban-nghiem-thu-ban-giao.docx',
  '04-bien-ban-thanh-ly-hop-dong.docx',
  '05-bang-xac-dinh-gia-tri-hoan-thanh-mau-08a.docx',
];

function makePayloadFromDemoJson(tableLayoutMode = '7-col') {
  const scalars = {};
  for (const [k, v] of Object.entries(DEMO_DATA)) {
    if (typeof v === 'string') scalars[k] = v;
  }
  return {
    scalars,
    can_cu: DEMO_DATA.can_cu,
    items: DEMO_DATA.items,
    tableLayoutMode,
    clauses: [],
  };
}

test('fillContractDocxXml fills all 5 system templates in 7-col mode cleanly with 0 leftover placeholders and opens in mammoth', async () => {
  const payload = makePayloadFromDemoJson('7-col');

  for (const filename of DOCX_FILES) {
    const buf = fs.readFileSync(path.join(TEMPLATE_DIR, filename));
    const result = await fillContractDocxXml(buf, payload);

    assert.equal(
      result.remainingPlaceholders.length,
      0,
      `${filename} has leftover placeholders: ${result.remainingPlaceholders.join(', ')}`
    );

    const extracted = await mammoth.extractRawText({ buffer: Buffer.from(result.bytes) });
    const text = extracted.value;
    assert.ok(text.length > 200, `${filename} extracted text unexpectedly short`);
    assert.ok(!text.includes('{{'), `${filename} still contains raw "{{" in mammoth text`);
    assert.ok(text.toLowerCase().includes('minh khang'), `${filename} missing demo Party B name`);
    assert.ok(text.includes('50.000.000'), `${filename} missing total value 50.000.000`);

    if (filename.startsWith('01-') || filename.startsWith('02-')) {
      assert.ok(
        text.includes('Luật Đấu thầu số 22/2023/QH15'),
        `${filename} missing expanded legal citation #1`
      );
      assert.ok(
        text.includes('105/QĐ-DEMO'),
        `${filename} missing expanded legal citation #4`
      );
    }

    if (!filename.startsWith('04-')) {
      assert.ok(
        text.includes('Bàn làm việc gỗ công nghiệp'),
        `${filename} missing expanded item row #1`
      );
      assert.ok(
        text.includes('Ghế xoay văn phòng lưng lưới'),
        `${filename} missing expanded item row #2`
      );
    }
  }
});

test('fillContractDocxXml converts 7-column item tables cleanly into 6-column tables with merged specs', async () => {
  const payload = makePayloadFromDemoJson('6-col');
  const buf = fs.readFileSync(path.join(TEMPLATE_DIR, '02-hop-dong-kinh-te.docx'));
  const result = await fillContractDocxXml(buf, payload);

  assert.equal(result.remainingPlaceholders.length, 0);

  const outZip = await JSZip.loadAsync(result.bytes);
  const xml = await outZip.file('word/document.xml').async('string');
  const itemTbl = (xml.match(/<w:tbl\b[\s\S]*?<\/w:tbl>/g) || []).find((t) =>
    t.includes('Bàn làm việc gỗ công nghiệp')
  );
  assert.ok(itemTbl, 'Item table should exist in output XML');

  const gridCols = itemTbl.match(/<w:gridCol\b[^>]*\/>/g) || [];
  assert.equal(gridCols.length, 6, 'Item table tblGrid should now have exactly 6 columns');

  const extracted = await mammoth.extractRawText({ buffer: Buffer.from(result.bytes) });
  assert.ok(
    extracted.value.includes('W1200 x D600 x H750 mm'),
    '6-col mode must preserve technical spec merged into item name'
  );
});

test('generateContractBundleZip packages all 5 documents cleanly into a valid ZIP archive', async () => {
  const pack = SYSTEM_CONTRACT_PACKS[0];
  const demoCase = createDemoContractCaseForPack(pack);
  const totals = computeContractTotals(demoCase);
  assert.equal(totals.totalValue, 50_000_000);
  assert.equal(totals.totalValueFormatted, '50.000.000');
  assert.equal(checkContractCompleteness(demoCase).length, 0);

  const bundle = await generateContractBundleZip(pack, demoCase, async (url) => {
    const rel = url.replace(/^\//, '');
    const buf = fs.readFileSync(path.join(ROOT, 'public', rel));
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  });

  assert.equal(bundle.documents.length, 5);
  for (const d of bundle.documents) {
    assert.equal(d.remainingPlaceholders.length, 0, `${d.filename} left placeholders`);
  }

  const zip = await JSZip.loadAsync(bundle.zipBytes);
  assert.equal(Object.keys(zip.files).length, 5);
});

test('all 9 multi-industry contract packs have real XML DOCX templates that fill cleanly (0 leftover placeholders)', async () => {
  assert.equal(SYSTEM_CONTRACT_PACKS.length, 9);
  let checkedTemplates = 0;

  for (const pack of SYSTEM_CONTRACT_PACKS) {
    assert.ok(pack.demoDataUrl, `${pack.id} missing demoDataUrl`);
    const demoJsonPath = path.join(ROOT, 'public', pack.demoDataUrl.replace(/^\//, ''));
    assert.ok(fs.existsSync(demoJsonPath), `${pack.id} missing demo-data.json on disk`);

    const demoCase = createDemoContractCaseForPack(pack);
    const payload = buildContractRenderPayload(demoCase);
    assert.ok(payload.items.length >= 1, `${pack.id} should have demo items`);

    for (const docDef of pack.documents) {
      assert.equal(docDef.engineMode, 'docx-xml', `${pack.id}/${docDef.code} should use docx-xml`);
      assert.ok(docDef.templateUrl, `${pack.id}/${docDef.code} missing templateUrl`);
      const tplPath = path.join(ROOT, 'public', docDef.templateUrl.replace(/^\//, ''));
      assert.ok(fs.existsSync(tplPath), `${pack.id}/${docDef.code} missing .docx file on disk: ${tplPath}`);

      const buf = fs.readFileSync(tplPath);
      const filled = await fillContractDocxXml(buf, payload);
      assert.equal(
        filled.remainingPlaceholders.length,
        0,
        `${pack.id}/${docDef.code} leftover placeholders: ${filled.remainingPlaceholders.join(', ')}`
      );
      const extracted = await mammoth.extractRawText({ buffer: Buffer.from(filled.bytes) });
      assert.ok(extracted.value.length > 150, `${pack.id}/${docDef.code} text unexpectedly short`);
      assert.ok(!extracted.value.includes('{{'), `${pack.id}/${docDef.code} raw {{ in extracted text`);
      assert.ok(
        extracted.value.toLowerCase().includes('minh khang') ||
          extracted.value.toLowerCase().includes('sao việt'),
        `${pack.id}/${docDef.code} missing demo party name`
      );
      if (docDef.archetype !== 'negotiation') {
        assert.ok(
          extracted.value.includes(demoCase.meta.contractNumber),
          `${pack.id}/${docDef.code} missing contract number`
        );
      }
      checkedTemplates++;
    }

    const contractDoc = pack.documents.find((d) => d.archetype === 'contract') || pack.documents[0];
    const structuredBytes = await buildStructuredContractDocx(contractDoc, demoCase);
    const structuredText = (
      await mammoth.extractRawText({ buffer: Buffer.from(structuredBytes) })
    ).value;
    assert.ok(!structuredText.includes('{{'), `${pack.id} structured DOCX left uninterpolated placeholders`);
  }

  assert.equal(checkedTemplates, 37, 'Expected all 37 real DOCX templates across 9 packs to pass');
});

test('blank & partial contract dates format cleanly with ... and respect dateFormat settings', () => {
  assert.deepEqual(splitIsoDate(''), {
    day: '...',
    month: '...',
    year: '...',
    full: '.../.../...',
  });

  // Partial date: blank day, filled month + year
  const partialStored = serializeContractDateParts({ day: '', month: '12', year: '2026' });
  assert.equal(partialStored, '2026-12-...');
  assert.deepEqual(splitIsoDate(partialStored, 'dd/mm/yyyy'), {
    day: '...',
    month: '12',
    year: '2026',
    full: '.../12/2026',
  });
  assert.deepEqual(splitIsoDate(partialStored, 'mm/dd/yyyy'), {
    day: '...',
    month: '12',
    year: '2026',
    full: '12/.../2026',
  });
  assert.deepEqual(splitIsoDate(partialStored, 'yyyy-mm-dd'), {
    day: '...',
    month: '12',
    year: '2026',
    full: '2026-12-...',
  });

  // Parse dd/mm/yyyy input cleanly into canonical parts
  assert.deepEqual(parseContractDateParts('05/12/2026', 'dd/mm/yyyy'), {
    day: '05',
    month: '12',
    year: '2026',
  });
  assert.deepEqual(parseContractDateParts('.../12/2026', 'dd/mm/yyyy'), {
    day: '',
    month: '12',
    year: '2026',
  });

  const pack = SYSTEM_CONTRACT_PACKS[0];
  const demoCase = createDemoContractCaseForPack(pack);
  demoCase.meta.dateFormat = 'dd/mm/yyyy';
  demoCase.dates = {
    ...demoCase.dates,
    negotiationDate: '',
    signDate: '2026-12-...',
    startDate: '',
    endDate: '',
    handoverDate: '2026-...-...',
    liquidationDate: '',
    payment08aDate: '',
  };

  assert.equal(checkContractCompleteness(demoCase).length, 0);

  const payload = buildContractRenderPayload(demoCase);
  assert.equal(payload.scalars.ngay_bbtt_full, '.../.../...');
  assert.equal(payload.scalars.ngay_ky_ngay, '...');
  assert.equal(payload.scalars.ngay_ky_thang, '12');
  assert.equal(payload.scalars.ngay_ky_nam, '2026');
  assert.equal(payload.scalars.ngay_ky_full, '.../12/2026');
  assert.equal(payload.scalars.ngay_bbnt_ngay, '...');
  assert.equal(payload.scalars.ngay_bbnt_thang, '...');
  assert.equal(payload.scalars.ngay_bbnt_nam, '2026');
  assert.equal(payload.scalars.ngay_08a_full, '.../.../...');

  const paymentDoc = pack.documents.find((d) => d.archetype === 'payment-08a');
  const html = buildContractDocumentPreviewHtml(paymentDoc, demoCase);
  assert.ok(html.includes('.../.../...'), 'Preview HTML must render blank dates as .../.../...');
});

test('currency settings (USD / custom) format amounts, words, and DOCX XML cleanly', async () => {
  const pack = SYSTEM_CONTRACT_PACKS[0];
  const demoCase = createDemoContractCaseForPack(pack, undefined, undefined, {
    dateFormat: 'mm/dd/yyyy',
    currencyCode: 'USD',
    currencyUnitLabel: 'USD',
    currencyShortSymbol: '$',
    currencyWordUnit: 'đô la Mỹ',
  });
  demoCase.items = [
    {
      id: 'usd-1',
      stt: 1,
      name: 'Cloud License (Demo)',
      spec: 'Annual plan',
      unit: 'Year',
      quantity: 2,
      unitPrice: 1250.25,
    },
  ];

  const payload = buildContractRenderPayload(demoCase);
  assert.equal(payload.scalars.tong_gia_tri, '2,500.5');
  assert.equal(payload.scalars.don_vi_tien_te, 'USD');
  assert.equal(payload.scalars.ky_hieu_tien_te, '$');
  assert.ok(payload.scalars.tong_gia_tri_bang_chu.includes('đô la Mỹ'));
  assert.equal(payload.scalars.ngay_ky_full, '11/20/2026');

  const buf = fs.readFileSync(path.join(TEMPLATE_DIR, '02-hop-dong-kinh-te.docx'));
  const filled = await fillContractDocxXml(buf, payload);
  const extracted = await mammoth.extractRawText({ buffer: Buffer.from(filled.bytes) });
  assert.ok(extracted.value.includes('2,500.5 USD'), 'DOCX must render USD unit cleanly');
  assert.ok(extracted.value.includes('ĐVT: USD'), 'DOCX table unit must switch to USD');
});

test('numberFormat settings (comma-dot / dot-comma / space-comma) format thousands and decimals cleanly', () => {
  // VND with comma-dot (3-digit comma, dot decimal)
  assert.equal(
    formatContractMoney(50_000_000, { currencyCode: 'VND', numberFormat: 'comma-dot' }),
    '50,000,000'
  );
  // Custom / USD with comma-dot (comma thousands, dot decimal)
  assert.equal(
    formatContractMoney(1250.75, { currencyCode: 'USD', numberFormat: 'comma-dot' }),
    '1,250.75'
  );
  // USD with dot-comma (dot thousands, comma decimal)
  assert.equal(
    formatContractMoney(2500.5, { currencyCode: 'USD', numberFormat: 'dot-comma' }),
    '2.500,5'
  );
  // Space thousands
  assert.equal(
    formatContractMoney(50_000_000, { currencyCode: 'VND', numberFormat: 'space-comma' }),
    '50 000 000'
  );
  // Parse input respecting numberFormat
  assert.equal(parseContractNumberInput('1,250.75', true, 'comma-dot'), 1250.75);
  assert.equal(parseContractNumberInput('1.250,75', true, 'dot-comma'), 1250.75);

  const pack = SYSTEM_CONTRACT_PACKS[0];
  const commaCase = createDemoContractCaseForPack(pack, undefined, undefined, {
    dateFormat: 'dd/mm/yyyy',
    numberFormat: 'comma-dot',
    currencyCode: 'VND',
  });
  const payload = buildContractRenderPayload(commaCase);
  assert.equal(payload.scalars.tong_gia_tri, '50,000,000');
  assert.equal(payload.items[0].don_gia, '2,500,000');
});

test('legal citation textarea helpers normalize prefixes, bullets, and newline formatting', () => {
  assert.equal(
    normalizeLegalCitationLine('  - Căn cứ Căn cứ Bộ luật Dân sự số 91/2015/QH13;; '),
    'Bộ luật Dân sự số 91/2015/QH13'
  );

  const raw = [
    '  Bộ luật Dân sự số 91/2015/QH13  ',
    '',
    '• Căn cứ Luật Đấu thầu số 22/2023/QH15;',
    '3. Quyết định số 128/QĐ-UBND ngày .../.../...... .',
  ].join('\n');

  assert.deepEqual(parseLegalCitationsText(raw), [
    'Bộ luật Dân sự số 91/2015/QH13',
    'Luật Đấu thầu số 22/2023/QH15',
    'Quyết định số 128/QĐ-UBND ngày .../.../......',
  ]);

  assert.equal(
    formatLegalCitationsTextarea(raw),
    [
      '- Căn cứ Bộ luật Dân sự số 91/2015/QH13;',
      '- Căn cứ Luật Đấu thầu số 22/2023/QH15;',
      '- Căn cứ Quyết định số 128/QĐ-UBND ngày .../.../......;',
    ].join('\n')
  );
});

