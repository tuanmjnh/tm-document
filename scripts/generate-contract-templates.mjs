import fs from 'node:fs/promises';
import path from 'node:path';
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

const ROOT = process.cwd();
const OUT_BASE = path.join(ROOT, 'public', 'templates', 'contracts');
const FONT = 'Times New Roman';
const SIZE_13 = 26; // 13pt
const SIZE_12 = 24; // 12pt
const SIZE_14 = 28; // 14pt

const THIN_BORDER = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };

const TABLE_BORDERS = {
  top: THIN_BORDER,
  bottom: THIN_BORDER,
  left: THIN_BORDER,
  right: THIN_BORDER,
  insideHorizontal: THIN_BORDER,
  insideVertical: THIN_BORDER,
};

const INVISIBLE_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
  insideHorizontal: NO_BORDER,
  insideVertical: NO_BORDER,
};

function p(text, opts = {}) {
  return new Paragraph({
    alignment: opts.align ?? AlignmentType.JUSTIFIED,
    spacing: {
      before: opts.before ?? 40,
      after: opts.after ?? 80,
      line: opts.line ?? 276,
    },
    indent: opts.firstLine ? { firstLine: opts.firstLine } : undefined,
    children: [
      new TextRun({
        text,
        font: FONT,
        size: opts.size ?? SIZE_13,
        bold: opts.bold ?? false,
        italics: opts.italics ?? false,
      }),
    ],
  });
}

function pRich(runs, opts = {}) {
  return new Paragraph({
    alignment: opts.align ?? AlignmentType.JUSTIFIED,
    spacing: {
      before: opts.before ?? 40,
      after: opts.after ?? 80,
      line: opts.line ?? 276,
    },
    children: runs.map(
      (r) =>
        new TextRun({
          text: r.text,
          font: FONT,
          size: r.size ?? SIZE_13,
          bold: r.bold ?? false,
          italics: r.italics ?? false,
        })
    ),
  });
}

function quocHieu(docSubtitle) {
  const arr = [
    p('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', {
      align: AlignmentType.CENTER,
      bold: true,
      size: SIZE_13,
      before: 0,
      after: 20,
    }),
    p('Độc lập - Tự do - Hạnh phúc', {
      align: AlignmentType.CENTER,
      bold: true,
      size: SIZE_13,
      before: 0,
      after: 40,
    }),
    p('───────────', {
      align: AlignmentType.CENTER,
      size: SIZE_12,
      before: 0,
      after: 120,
    }),
  ];
  if (docSubtitle) {
    arr.push(
      p(docSubtitle, {
        align: AlignmentType.RIGHT,
        italics: true,
        size: SIZE_13,
        before: 0,
        after: 120,
      })
    );
  }
  return arr;
}

function partyBlock(label, prefix) {
  return [
    pRich(
      [
        { text: `${label}: `, bold: true },
        { text: `{{${prefix}_ten_upper}}`, bold: true },
      ],
      { before: 100, after: 40 }
    ),
    pRich([{ text: 'Địa chỉ: ', bold: true }, { text: `{{${prefix}_dia_chi}}` }], {
      before: 20,
      after: 30,
    }),
    pRich(
      [
        { text: 'Đại diện: ', bold: true },
        { text: `{{${prefix}_dai_dien}}` },
        { text: '   —   Chức vụ: ', bold: true },
        { text: `{{${prefix}_chuc_vu}}` },
      ],
      { before: 20, after: 30 }
    ),
    pRich(
      [
        { text: 'Mã số thuế: ', bold: true },
        { text: `{{${prefix}_mst}}` },
        { text: '   —   Điện thoại: ', bold: true },
        { text: `{{${prefix}_dien_thoai}}` },
      ],
      { before: 20, after: 30 }
    ),
    pRich(
      [
        { text: 'Tài khoản số: ', bold: true },
        { text: `{{${prefix}_stk}}` },
        { text: ' tại {{' + prefix + '_ngan_hang}}' },
      ],
      { before: 20, after: 60 }
    ),
  ];
}

function build7ColumnItemsTable(col2Header = 'Tên hạng mục / hàng hóa / dịch vụ') {
  // 7-column widths summing to ~9350 dxa (A4 11906 - 1701 left - 850 right = 9355 dxa)
  const widths = [560, 2350, 2240, 750, 750, 1300, 1400];
  const headers = [
    'STT',
    col2Header,
    'Thông số kỹ thuật / Mô tả chi tiết',
    'ĐVT',
    'SL',
    'Đơn giá (VNĐ)',
    'Thành tiền (VNĐ)',
  ];

  const makeCell = (text, width, opts = {}) =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      columnSpan: opts.colSpan,
      children: [
        new Paragraph({
          alignment: opts.align ?? AlignmentType.LEFT,
          spacing: { before: 40, after: 40, line: 240 },
          children: [
            new TextRun({
              text,
              font: FONT,
              size: SIZE_12,
              bold: opts.bold ?? false,
              italics: opts.italics ?? false,
            }),
          ],
        }),
      ],
    });

  return new Table({
    width: { size: 9350, type: WidthType.DXA },
    columnWidths: widths,
    borders: TABLE_BORDERS,
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map((h, i) =>
          makeCell(h, widths[i], { bold: true, align: AlignmentType.CENTER })
        ),
      }),
      new TableRow({
        children: [
          makeCell('{{#items}}{{stt}}', widths[0], { align: AlignmentType.CENTER }),
          makeCell('{{ten_hang_hoa}}', widths[1], { align: AlignmentType.LEFT }),
          makeCell('{{thong_so_ky_thuat}}', widths[2], { align: AlignmentType.LEFT }),
          makeCell('{{dvt}}', widths[3], { align: AlignmentType.CENTER }),
          makeCell('{{so_luong}}', widths[4], { align: AlignmentType.RIGHT }),
          makeCell('{{don_gia}}', widths[5], { align: AlignmentType.RIGHT }),
          makeCell('{{thanh_tien}}{{/items}}', widths[6], { align: AlignmentType.RIGHT }),
        ],
      }),
      new TableRow({
        children: [
          makeCell('Tổng cộng giá trị hợp đồng (đã gồm thuế, phí theo thỏa thuận)', 7950, {
            colSpan: 6,
            bold: true,
            align: AlignmentType.RIGHT,
          }),
          makeCell('{{tong_gia_tri}}', 1400, { bold: true, align: AlignmentType.RIGHT }),
        ],
      }),
    ],
  });
}

function signatureTable(labelA = 'ĐẠI DIỆN BÊN A', labelB = 'ĐẠI DIỆN BÊN B') {
  const half = 4675;
  return new Table({
    width: { size: 9350, type: WidthType.DXA },
    columnWidths: [half, half],
    borders: INVISIBLE_BORDERS,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: half, type: WidthType.DXA },
            children: [
              p(labelA, { align: AlignmentType.CENTER, bold: true, before: 120, after: 20 }),
              p('(Ký, ghi rõ họ tên và đóng dấu)', {
                align: AlignmentType.CENTER,
                italics: true,
                size: SIZE_12,
                before: 0,
                after: 420,
              }),
              p('{{ben_a_dai_dien}}', {
                align: AlignmentType.CENTER,
                bold: true,
                before: 360,
                after: 40,
              }),
            ],
          }),
          new TableCell({
            width: { size: half, type: WidthType.DXA },
            children: [
              p(labelB, { align: AlignmentType.CENTER, bold: true, before: 120, after: 20 }),
              p('(Ký, ghi rõ họ tên và đóng dấu)', {
                align: AlignmentType.CENTER,
                italics: true,
                size: SIZE_12,
                before: 0,
                after: 420,
              }),
              p('{{ben_b_dai_dien}}', {
                align: AlignmentType.CENTER,
                bold: true,
                before: 360,
                after: 40,
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function buildDocChildren(packDef, docDef) {
  const children = [];

  if (docDef.archetype === 'payment-08a') {
    children.push(
      p('Mẫu số 08a (Ban hành kèm theo quy định thanh toán, quyết toán)', {
        align: AlignmentType.RIGHT,
        italics: true,
        size: SIZE_12,
        before: 0,
        after: 40,
      })
    );
  }

  children.push(...quocHieu(docDef.archetype === 'payment-08a' ? '' : '{{ngay_ky_full}}'));
  children.push(
    p(docDef.title.toUpperCase(), {
      align: AlignmentType.CENTER,
      bold: true,
      size: SIZE_14,
      before: 60,
      after: 40,
    })
  );
  children.push(
    p('Số: {{so_hop_dong}}', {
      align: AlignmentType.CENTER,
      bold: true,
      size: SIZE_13,
      before: 0,
      after: 60,
    })
  );
  children.push(
    p('Gói thầu / Dự án: {{ten_goi_thau}}', {
      align: AlignmentType.CENTER,
      italics: true,
      size: SIZE_13,
      before: 0,
      after: 120,
    })
  );

  // Legal citations loop on contract / negotiation
  if (docDef.archetype === 'contract' || docDef.archetype === 'negotiation') {
    children.push(
      p('{{#can_cu}}- {{noi_dung_can_cu}};{{/can_cu}}', { italics: true, before: 20, after: 40 })
    );
  }

  // Opening date/place
  const openingMap = {
    negotiation:
      'Hôm nay, vào lúc {{gio_ky_hop_dong}} {{ngay_bbtt_full}}, tại {{dia_diem_thuc_hien}}, hai bên chúng tôi gồm:',
    contract:
      'Hôm nay, {{ngay_ky_full}}, tại {{dia_diem_thuc_hien}}, chúng tôi gồm các bên ký kết hợp đồng sau đây:',
    handover:
      'Hôm nay, {{ngay_bbnt_full}}, tại {{dia_diem_thuc_hien}}, căn cứ Hợp đồng số {{so_hop_dong}} ký {{ngay_ky_full}}, hai bên tiến hành nghiệm thu và bàn giao gồm:',
    liquidation:
      'Hôm nay, ngày {{ngay_thanh_ly_ngay}} tháng {{ngay_thanh_ly_thang}} năm {{ngay_thanh_ly_nam}}, tại {{dia_diem_thuc_hien}}, căn cứ Hợp đồng số {{so_hop_dong}} ký {{ngay_ky_full}}, hai bên thống nhất thanh lý hợp đồng gồm:',
    'payment-08a':
      'Căn cứ Hợp đồng số {{so_hop_dong}} ký {{ngay_ky_full}} và Biên bản nghiệm thu {{ngay_bbnt_full}}, hai bên xác định giá trị khối lượng hoàn thành đề nghị thanh toán như sau:',
    appendix:
      'Hôm nay, {{ngay_ky_full}}, tại {{dia_diem_thuc_hien}}, căn cứ Hợp đồng số {{so_hop_dong}}, hai bên thống nhất lập Phụ lục chi tiết như sau:',
  };
  children.push(p(openingMap[docDef.archetype] || openingMap.contract, { before: 80, after: 80 }));

  // Party A & Party B
  children.push(...partyBlock(packDef.partyALabel, 'ben_a'));
  children.push(...partyBlock(packDef.partyBLabel, 'ben_b'));

  // Main body per archetype
  if (docDef.archetype === 'negotiation') {
    children.push(
      p(
        'Sau khi trao đổi, thảo luận và thống nhất các yêu cầu chuyên môn, phạm vi công việc, tiến độ và phương án tài chính cho gói "{{ten_goi_thau}}", hai bên nhất trí các nội dung thương thảo sau đây:',
        { before: 80, after: 80 }
      )
    );
    children.push(p('1. Phạm vi, danh mục hạng mục và giá trị dự kiến:', { bold: true }));
    children.push(build7ColumnItemsTable(packDef.itemColHeader));
    children.push(
      pRich(
        [
          { text: 'Bằng chữ: ', bold: true, italics: true },
          { text: '{{tong_gia_tri_bang_chu}}.', italics: true },
        ],
        { before: 80, after: 60 }
      )
    );
    children.push(
      p(
        '2. Hình thức hợp đồng: {{hinh_thuc_hop_dong}}. Thời gian thực hiện dự kiến: {{thoi_gian_thuc_hien_ngay}} ngày (từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}}).'
      )
    );
    children.push(
      p(
        '3. Phương thức thanh toán: {{phuong_thuc_thanh_toan}} trong vòng {{thoi_han_thanh_toan_ngay}} ngày sau khi hoàn tất nghiệm thu và chứng từ hợp lệ. Ghi chú giá: {{ghi_chu_gia_hop_dong}}'
      )
    );
    children.push(
      p(
        'Biên bản kết thúc vào lúc {{gio_ket_thuc_bbtt}} cùng ngày, được lập thành {{so_ban_bbtt}} bản có giá trị pháp lý như nhau, Bên A giữ {{so_ban_bbtt_ben_a}} bản, Bên B giữ {{so_ban_bbtt_ben_b}} bản làm căn cứ ký kết hợp đồng chính thức.'
      )
    );
  } else if (docDef.archetype === 'contract') {
    children.push(
      p(
        'Hai bên thống nhất ký kết hợp đồng với các điều khoản và danh mục chi tiết như sau:',
        { before: 80, after: 80 }
      )
    );
    children.push(build7ColumnItemsTable(packDef.itemColHeader));
    children.push(
      pRich(
        [
          { text: 'Tổng giá trị hợp đồng bằng chữ: ', bold: true, italics: true },
          { text: '{{tong_gia_tri_bang_chu}}.', italics: true },
        ],
        { before: 80, after: 100 }
      )
    );
    for (const clause of packDef.clauses) {
      children.push(p(clause.title, { bold: true, before: 100, after: 40 }));
      children.push(p(clause.body, { before: 20, after: 60 }));
    }
    children.push(
      p(
        'Hợp đồng này được lập thành {{so_ban_hop_dong}} bản có giá trị pháp lý như nhau, Bên A giữ {{so_ban_hop_dong_ben_a}} bản, Bên B giữ {{so_ban_hop_dong_ben_b}} bản và có hiệu lực kể từ ngày ký.'
      )
    );
  } else if (docDef.archetype === 'handover') {
    children.push(
      p(
        'Hai bên tiến hành kiểm tra thực tế khối lượng, chất lượng và bàn giao toàn bộ hạng mục thuộc gói "{{ten_goi_thau}}" theo chi tiết bảng dưới đây:',
        { before: 80, after: 80 }
      )
    );
    children.push(build7ColumnItemsTable(packDef.itemColHeader));
    children.push(
      pRich(
        [
          { text: 'Tổng giá trị nghiệm thu bằng chữ: ', bold: true, italics: true },
          { text: '{{tong_gia_tri_bang_chu}}.', italics: true },
        ],
        { before: 80, after: 60 }
      )
    );
    children.push(
      p(
        'Kết luận nghiệm thu: Toàn bộ sản phẩm, hạng mục / dịch vụ bàn giao đạt yêu cầu kỹ thuật, đúng số lượng, chủng loại và tiến độ quy định trong Hợp đồng số {{so_hop_dong}}. Bên A đồng ý tiếp nhận để đưa vào sử dụng và làm cơ sở thanh toán.'
      )
    );
    children.push(
      p(
        'Biên bản được lập thành {{so_ban_bbnt}} bản có giá trị như nhau, Bên A giữ {{so_ban_bbnt_ben_a}} bản, Bên B giữ {{so_ban_bbnt_ben_b}} bản.'
      )
    );
  } else if (docDef.archetype === 'liquidation') {
    children.push(
      p(
        'Hai bên cùng rà soát quá trình thực hiện Hợp đồng số {{so_hop_dong}} ký {{ngay_ky_full}} đối với gói "{{ten_goi_thau}}" và thống nhất nội dung thanh lý như sau:',
        { before: 80, after: 80 }
      )
    );
    children.push(
      p('1. Kết quả thực hiện: Bên B đã hoàn thành đầy đủ nghĩa vụ bàn giao theo Biên bản nghiệm thu {{ngay_bbnt_full}}.')
    );
    children.push(
      p('2. Quyết toán giá trị hợp đồng:', { bold: true, before: 60, after: 40 })
    );
    children.push(
      p('- Tổng giá trị hợp đồng nghiệm thu thực hiện: {{tong_gia_tri}} đồng ({{tong_gia_tri_bang_chu}}).')
    );
    children.push(p('- Giá trị Bên A đã tạm ứng / thanh toán trước đó: {{da_thanh_toan}} đồng.'));
    children.push(
      p(
        '- Giá trị còn lại Bên A có trách nhiệm thanh toán cho Bên B: {{con_phai_thanh_toan}} đồng ({{con_phai_thanh_toan_bang_chu}}).'
      )
    );
    children.push(
      p(
        '3. Hiệu lực thanh lý: Sau khi Bên A thanh toán dứt điểm số tiền còn lại nêu trên bằng {{phuong_thuc_thanh_toan}}, Hợp đồng số {{so_hop_dong}} mặc nhiên hết hiệu lực (ngoại trừ nghĩa vụ bảo hành và bảo mật thông tin theo thỏa thuận). Biên bản lập thành {{so_ban_thanh_ly}} bản, mỗi bên giữ {{so_ban_thanh_ly_moi_ben}} bản.'
      )
    );
  } else if (docDef.archetype === 'payment-08a') {
    children.push(
      pRich(
        [
          { text: 'Mã ĐVQHNS Bên A: ', bold: true },
          { text: '{{ma_don_vi_kbnn}}' },
          { text: '   —   Nguồn vốn / Chương trình: ', bold: true },
          { text: '{{ma_nguon_ns}} / {{ma_ctmtqg}}' },
        ],
        { before: 40, after: 60 }
      )
    );
    children.push(build7ColumnItemsTable(packDef.itemColHeader));
    children.push(p('TỔNG HỢP GIÁ TRỊ ĐỀ NGHỊ THANH TOÁN / QUYẾT TOÁN A-B:', { bold: true, before: 100 }));
    children.push(p('1. Giá trị hợp đồng thực hiện nghiệm thu: {{tong_gia_tri}} đồng.'));
    children.push(p('2. Lũy kế giá trị khối lượng đã thanh toán kỳ trước: {{luy_ke_ky_truoc}} đồng.'));
    children.push(p('3. Số tiền đã tạm ứng chưa thu hồi: {{so_du_tam_ung}} đồng.'));
    children.push(
      p(
        '4. Giá trị đề nghị thanh toán kỳ này: {{de_nghi_thanh_toan_ky_nay}} đồng (Bằng chữ: {{con_phai_thanh_toan_bang_chu}}).',
        { bold: true }
      )
    );
  } else {
    // appendix
    children.push(
      p(
        'Phụ lục này là một bộ phận không tách rời của Hợp đồng số {{so_hop_dong}} ký {{ngay_ky_full}}, quy định chi tiết danh mục, đơn giá, chỉ tiêu bàn giao / cam kết thực hiện như sau:',
        { before: 80, after: 80 }
      )
    );
    children.push(build7ColumnItemsTable(packDef.itemColHeader));
    children.push(
      pRich(
        [
          { text: 'Tổng giá trị phụ lục bằng chữ: ', bold: true, italics: true },
          { text: '{{tong_gia_tri_bang_chu}}.', italics: true },
        ],
        { before: 80, after: 60 }
      )
    );
    children.push(
      p(
        'Ghi chú áp dụng: {{ghi_chu_gia_hop_dong}} Thời hạn hiệu lực áp dụng từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}}.'
      )
    );
    children.push(
      p(
        'Phụ lục được lập thành {{so_ban_hop_dong}} bản có giá trị pháp lý như nhau và có hiệu lực kể từ ngày đại diện hai bên ký xác nhận.'
      )
    );
  }

  children.push(signatureTable(packDef.sigALabel, packDef.sigBLabel));
  return children;
}

const PACK_TEMPLATES = [
  {
    slug: 'dich-vu-phan-mem-thiet-ke',
    partyALabel: 'BÊN SỬ DỤNG DỊCH VỤ (BÊN A)',
    partyBLabel: 'BÊN CUNG CẤP DỊCH VỤ (BÊN B)',
    sigALabel: 'ĐẠI DIỆN BÊN A',
    sigBLabel: 'ĐẠI DIỆN BÊN B',
    itemColHeader: 'Tên hạng mục dịch vụ / phần mềm',
    clauses: [
      {
        title: 'Điều 1. Phạm vi dịch vụ, sản phẩm bàn giao và tiêu chuẩn nghiệm thu',
        body: 'Bên B thực hiện dịch vụ thiết kế, phát triển, cài đặt và chuyển giao sản phẩm theo gói "{{ten_goi_thau}}" đúng danh mục, tính năng và tiêu chuẩn kỹ thuật nêu tại bảng trên. Thời gian thực hiện là {{thoi_gian_thuc_hien_ngay}} ngày (từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}}).',
      },
      {
        title: 'Điều 2. Giá trị hợp đồng, tạm ứng và tiến độ thanh toán',
        body: 'Tổng giá trị hợp đồng là {{tong_gia_tri}} đồng ({{tong_gia_tri_bang_chu}}). {{ghi_chu_gia_hop_dong}} Tạm ứng: {{tam_ung_mo_ta}}. Bên A thanh toán bằng {{phuong_thuc_thanh_toan}} trong vòng {{thoi_han_thanh_toan_ngay}} ngày kể từ khi nhận đủ hồ sơ nghiệm thu và hóa đơn GTGT hợp lệ.',
      },
      {
        title: 'Điều 3. Quyền sở hữu trí tuệ, bảo mật thông tin và dữ liệu',
        body: 'Sau khi Bên A thanh toán đầy đủ giá trị hợp đồng, toàn bộ quyền sử dụng, sở hữu sản phẩm thiết kế/mã nguồn bàn giao theo hợp đồng thuộc về Bên A. Hai bên cam kết bảo mật tuyệt đối dữ liệu nghiệp vụ, tài khoản hệ thống và tài liệu nội bộ.',
      },
      {
        title: 'Điều 4. Bảo hành kỹ thuật, hỗ trợ vận hành và giải quyết tranh chấp',
        body: 'Bên B bảo hành khắc phục lỗi kỹ thuật phát sinh miễn phí trong thời gian bảo hành thỏa thuận và hướng dẫn vận hành cho nhân sự Bên A. Mọi tranh chấp ưu tiên thương lượng; nếu không đạt thỏa thuận sẽ đưa ra Tòa án nhân dân có thẩm quyền giải quyết.',
      },
    ],
    demo: {
      so_hop_dong: '02/2026/HĐDV-DEMO',
      ten_goi_thau: 'Thiết kế & phát triển Cổng thông tin điện tử và Hệ thống Quản trị Nội dung (Demo)',
      loai_hop_dong: 'Trọn gói',
    },
    docs: [
      {
        file: '01-bien-ban-thoa-thuan-pham-vi-dich-vu.docx',
        title: 'Biên bản thỏa thuận phạm vi & yêu cầu dịch vụ',
        archetype: 'negotiation',
      },
      {
        file: '02-hop-dong-dich-vu-phan-mem.docx',
        title: 'Hợp đồng cung cấp dịch vụ phần mềm & thiết kế',
        archetype: 'contract',
      },
      {
        file: '03-bien-ban-nghiem-thu-ban-giao-dich-vu.docx',
        title: 'Biên bản nghiệm thu & bàn giao sản phẩm dịch vụ',
        archetype: 'handover',
      },
      {
        file: '04-bien-ban-thanh-ly-hop-dong-dich-vu.docx',
        title: 'Biên bản thanh lý hợp đồng dịch vụ',
        archetype: 'liquidation',
      },
    ],
  },
  {
    slug: 'thi-cong-sua-chua-xay-lap',
    partyALabel: 'CHỦ ĐẦU TƯ / BÊN GIAO THẦU (BÊN A)',
    partyBLabel: 'NHÀ THẦU THI CÔNG (BÊN B)',
    sigALabel: 'ĐẠI DIỆN BÊN A',
    sigBLabel: 'ĐẠI DIỆN BÊN B',
    itemColHeader: 'Tên hạng mục công việc thi công',
    clauses: [
      {
        title: 'Điều 1. Nội dung công việc thi công, địa điểm và tiêu chuẩn kỹ thuật',
        body: 'Bên B nhận thi công sửa chữa, cải tạo gói "{{ten_goi_thau}}" tại {{dia_diem_thuc_hien}} đảm bảo tuân thủ thiết kế, quy chuẩn xây dựng Việt Nam và chủng loại vật tư đã thống nhất.',
      },
      {
        title: 'Điều 2. Giá trị hợp đồng, điều chỉnh khối lượng và thanh quyết toán',
        body: 'Giá trị hợp đồng là {{tong_gia_tri}} đồng ({{tong_gia_tri_bang_chu}}). {{ghi_chu_gia_hop_dong}} Bên A thanh toán cho Bên B bằng {{phuong_thuc_thanh_toan}} trong vòng {{thoi_han_thanh_toan_ngay}} ngày sau khi hoàn tất nghiệm thu khối lượng và quyết toán A-B.',
      },
      {
        title: 'Điều 3. Tiến độ thi công, mặt bằng và an toàn lao động - PCCC',
        body: 'Thời gian thi công: {{thoi_gian_thuc_hien_ngay}} ngày (từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}}). Bên B chịu hoàn toàn trách nhiệm về an toàn lao động, phòng chống cháy nổ, vệ sinh môi trường và bảo vệ tài sản hiện hữu trong suốt quá trình thi công.',
      },
      {
        title: 'Điều 4. Nghiệm thu công trình và bảo hành xây lắp',
        body: 'Hai bên tổ chức nghiệm thu từng phần và nghiệm thu hoàn thành đưa vào sử dụng. Bên B bảo hành hạng mục thi công tối thiểu 12 tháng kể từ ngày ký Biên bản nghiệm thu bàn giao.',
      },
      {
        title: 'Điều 5. Phạt vi phạm, bất khả kháng và hiệu lực hợp đồng',
        body: 'Bên vi phạm tiến độ hoặc chất lượng phải khắc phục bằng chi phí của mình và chịu phạt theo quy định pháp luật về xây dựng. Hai bên phối hợp giải quyết tranh chấp trên tinh thần thiện chí.',
      },
    ],
    demo: {
      so_hop_dong: '03/2026/HĐTC-DEMO',
      ten_goi_thau: 'Cải tạo, sơn sửa phòng làm việc và hệ thống chiếu sáng Trụ sở Demo (Demo)',
      loai_hop_dong: 'Trọn gói',
    },
    docs: [
      {
        file: '01-bien-ban-thuong-thao-thi-cong.docx',
        title: 'Biên bản khảo sát & thương thảo hợp đồng thi công',
        archetype: 'negotiation',
      },
      {
        file: '02-hop-dong-thi-cong-xay-lap.docx',
        title: 'Hợp đồng thi công sửa chữa, xây lắp',
        archetype: 'contract',
      },
      {
        file: '03-bien-ban-nghiem-thu-khoi-luong.docx',
        title: 'Biên bản nghiệm thu khối lượng hoàn thành đưa vào sử dụng',
        archetype: 'handover',
      },
      {
        file: '04-bien-ban-thanh-ly-thi-cong.docx',
        title: 'Biên bản thanh lý hợp đồng thi công',
        archetype: 'liquidation',
      },
      {
        file: '05-bang-quyet-toan-gia-tri-a-b.docx',
        title: 'Bảng xác định giá trị khối lượng quyết toán A-B',
        archetype: 'payment-08a',
      },
    ],
  },
  {
    slug: 'tu-van-dao-tao-chuyen-mon',
    partyALabel: 'BÊN THUÊ TƯ VẤN / ĐÀO TẠO (BÊN A)',
    partyBLabel: 'BÊN TƯ VẤN / ĐƠN VỊ ĐÀO TẠO (BÊN B)',
    sigALabel: 'ĐẠI DIỆN BÊN A',
    sigBLabel: 'ĐẠI DIỆN BÊN B',
    itemColHeader: 'Tên chuyên đề tư vấn / khóa đào tạo',
    clauses: [
      {
        title: 'Điều 1. Nội dung chương trình tư vấn / đào tạo và kết quả đầu ra',
        body: 'Bên B tổ chức triển khai chương trình "{{ten_goi_thau}}" tại {{dia_diem_thuc_hien}}, cung cấp đội ngũ chuyên gia/giảng viên có kinh nghiệm, bộ học liệu chuẩn và đánh giá kết quả học viên/sản phẩm tư vấn.',
      },
      {
        title: 'Điều 2. Thù lao dịch vụ, thời gian triển khai và thanh toán',
        body: 'Tổng phí dịch vụ là {{tong_gia_tri}} đồng ({{tong_gia_tri_bang_chu}}). {{ghi_chu_gia_hop_dong}} Thời gian thực hiện từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}}. Bên A thanh toán bằng {{phuong_thuc_thanh_toan}} trong vòng {{thoi_han_thanh_toan_ngay}} ngày sau nghiệm thu.',
      },
      {
        title: 'Điều 3. Bản quyền học liệu, bảo mật và cam kết chất lượng',
        body: 'Bên A được quyền sử dụng tài liệu và báo cáo tư vấn cho mục đích đào tạo, vận hành nội bộ. Hai bên cam kết bảo mật số liệu, thông tin khách hàng và quy trình nội bộ.',
      },
    ],
    demo: {
      so_hop_dong: '04/2026/HĐTV-DEMO',
      ten_goi_thau: 'Chương trình Đào tạo Kỹ năng Chuyển đổi số & Ứng dụng AI Văn phòng (Demo)',
      loai_hop_dong: 'Trọn gói',
    },
    docs: [
      {
        file: '01-bien-ban-thong-nhat-tu-van-dao-tao.docx',
        title: 'Biên bản thống nhất chương trình tư vấn / đào tạo',
        archetype: 'negotiation',
      },
      {
        file: '02-hop-dong-tu-van-dao-tao.docx',
        title: 'Hợp đồng tư vấn chuyên môn và đào tạo',
        archetype: 'contract',
      },
      {
        file: '03-bien-ban-nghiem-thu-tu-van-dao-tao.docx',
        title: 'Biên bản nghiệm thu kết quả tư vấn / khóa đào tạo',
        archetype: 'handover',
      },
      {
        file: '04-bien-ban-thanh-ly-tu-van-dao-tao.docx',
        title: 'Biên bản thanh lý hợp đồng tư vấn / đào tạo',
        archetype: 'liquidation',
      },
    ],
  },
  {
    slug: 'lao-dong-thue-khoan-chuyen-mon',
    partyALabel: 'BÊN GIAO KHOÁN / NGƯỜI SỬ DỤNG (BÊN A)',
    partyBLabel: 'BÊN NHẬN KHOÁN / CHUYÊN GIA (BÊN B)',
    sigALabel: 'ĐẠI DIỆN BÊN A',
    sigBLabel: 'BÊN B (NGƯỜI NHẬN KHOÁN)',
    itemColHeader: 'Hạng mục công việc khoán & KPI đầu ra',
    clauses: [
      {
        title: 'Điều 1. Nội dung công việc thuê khoán và tiêu chuẩn bàn giao',
        body: 'Bên A giao và Bên B nhận thực hiện công việc chuyên môn thuộc gói "{{ten_goi_thau}}" theo bảng mô tả công việc, chỉ tiêu chất lượng (KPI) và tiến độ đính kèm.',
      },
      {
        title: 'Điều 2. Thời hạn thực hiện, mức thù lao và nghĩa vụ thuế TNCN',
        body: 'Thời hạn thực hiện từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}} ({{thoi_gian_thuc_hien_ngay}} ngày). Tổng mức thù lao khoán gọn là {{tong_gia_tri}} đồng ({{tong_gia_tri_bang_chu}}), thanh toán qua {{phuong_thuc_thanh_toan}}. Thuế TNCN (nếu phát sinh theo ngưỡng quy định) được khấu trừ tại nguồn theo pháp luật hiện hành.',
      },
      {
        title: 'Điều 3. Quyền sở hữu sản phẩm công việc, bảo mật và chấm dứt hợp đồng',
        body: 'Toàn bộ sản phẩm, tài liệu, file nguồn tạo ra trong quá trình thực hiện hợp đồng thuộc quyền sở hữu của Bên A. Bên B cam kết bảo mật tuyệt đối thông tin nội bộ của Bên A trong và sau khi kết thúc hợp đồng.',
      },
    ],
    demo: {
      so_hop_dong: '05/2026/HĐKV-DEMO',
      ten_goi_thau: 'Thuê khoán Chuyên gia Thiết kế Đồ họa & Biên tập Nội dung Dự án Quý IV (Demo)',
      loai_hop_dong: 'Khoán gọn',
    },
    docs: [
      {
        file: '01-hop-dong-thue-khoan-chuyen-mon.docx',
        title: 'Hợp đồng lao động / thuê khoán chuyên môn',
        archetype: 'contract',
      },
      {
        file: '02-phu-luc-mo-ta-cong-viec-kpi.docx',
        title: 'Phụ lục mô tả công việc & chỉ tiêu bàn giao (KPI)',
        archetype: 'appendix',
      },
      {
        file: '03-bien-ban-thanh-ly-khoan-viec.docx',
        title: 'Biên bản nghiệm thu bàn giao & thanh lý hợp đồng khoán',
        archetype: 'liquidation',
      },
    ],
  },
  {
    slug: 'thue-van-phong-mat-bang-tai-san',
    partyALabel: 'BÊN THUÊ TÀI SẢN / MẶT BẰNG (BÊN A)',
    partyBLabel: 'BÊN CHO THUÊ TÀI SẢN / MẶT BẰNG (BÊN B)',
    sigALabel: 'ĐẠI DIỆN BÊN THUÊ (BÊN A)',
    sigBLabel: 'ĐẠI DIỆN BÊN CHO THUÊ (BÊN B)',
    itemColHeader: 'Tài sản / Diện tích thuê',
    clauses: [
      {
        title: 'Điều 1. Tài sản cho thuê, mục đích sử dụng và giá thuê',
        body: 'Bên B đồng ý cho Bên A thuê tài sản/mặt bằng thuộc gói "{{ten_goi_thau}}" tại {{dia_diem_thuc_hien}}. Tổng giá trị hợp đồng thuê là {{tong_gia_tri}} đồng ({{tong_gia_tri_bang_chu}}). {{ghi_chu_gia_hop_dong}}',
      },
      {
        title: 'Điều 2. Thời hạn thuê, tiền đặt cọc và phương thức thanh toán',
        body: 'Thời hạn thuê từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}} ({{thoi_gian_thuc_hien_ngay}} ngày). Thỏa thuận đặt cọc: {{tam_ung_mo_ta}}. Bên A thanh toán định kỳ bằng {{phuong_thuc_thanh_toan}} trong vòng {{thoi_han_thanh_toan_ngay}} ngày đầu mỗi kỳ.',
      },
      {
        title: 'Điều 3. Bàn giao hiện trạng, bảo trì, gia hạn và hoàn trả tiền cọc',
        body: 'Hai bên lập Biên bản bàn giao hiện trạng tài sản và chỉ số điện/nước khi nhận và trả. Khi hết hạn hợp đồng, Bên B hoàn trả đầy đủ tiền đặt cọc cho Bên A sau khi đối chiếu các nghĩa vụ chi phí liên quan.',
      },
    ],
    demo: {
      so_hop_dong: '06/2026/HĐTMB-DEMO',
      ten_goi_thau: 'Thuê sàn văn phòng làm việc diện tích 100 m² thời hạn 12 tháng (Demo)',
      loai_hop_dong: 'Thuê dài hạn',
    },
    docs: [
      {
        file: '01-hop-dong-thue-tai-san.docx',
        title: 'Hợp đồng thuê văn phòng / mặt bằng / thiết bị',
        archetype: 'contract',
      },
      {
        file: '02-bien-ban-ban-giao-hien-trang.docx',
        title: 'Biên bản bàn giao hiện trạng tài sản & trang thiết bị',
        archetype: 'handover',
      },
      {
        file: '03-phu-luc-hop-dong-thue.docx',
        title: 'Phụ lục điều chỉnh / gia hạn hợp đồng thuê',
        archetype: 'appendix',
      },
      {
        file: '04-bien-ban-thanh-ly-hop-dong-thue.docx',
        title: 'Biên bản thanh lý hợp đồng thuê & hoàn trả tiền cọc',
        archetype: 'liquidation',
      },
    ],
  },
  {
    slug: 'mua-ban-hang-hoa-nguyen-tac-b2b',
    partyALabel: 'BÊN MUA HÀNG (BÊN A)',
    partyBLabel: 'BÊN BÁN / NHÀ CUNG CẤP (BÊN B)',
    sigALabel: 'ĐẠI DIỆN BÊN MUA (BÊN A)',
    sigBLabel: 'ĐẠI DIỆN BÊN BÁN (BÊN B)',
    itemColHeader: 'Tên hàng hóa / Mã SKU',
    clauses: [
      {
        title: 'Điều 1. Đối tượng hợp đồng nguyên tắc và quy trình đặt hàng (PO)',
        body: 'Bên B đồng ý cung cấp hàng hóa cho Bên A theo danh mục và đơn giá khung thuộc gói "{{ten_goi_thau}}". Từng đợt giao hàng cụ thể được xác nhận qua Đơn đặt hàng (PO) hoặc Phụ lục có giá trị tương đương hợp đồng.',
      },
      {
        title: 'Điều 2. Giá trị khung, chiết khấu thương mại và đối chiếu công nợ',
        body: 'Giá trị đơn hàng / hạn mức dự kiến là {{tong_gia_tri}} đồng ({{tong_gia_tri_bang_chu}}). {{ghi_chu_gia_hop_dong}} Hai bên đối chiếu công nợ định kỳ cuối tháng và thanh toán bằng {{phuong_thuc_thanh_toan}} trong vòng {{thoi_han_thanh_toan_ngay}} ngày kể từ khi nhận đủ hóa đơn GTGT hợp lệ.',
      },
      {
        title: 'Điều 3. Quy cách giao nhận, đổi trả hàng lỗi và bảo hành',
        body: 'Bên B giao hàng đúng địa điểm {{dia_diem_thuc_hien}}, kèm phiếu xuất kho và chứng từ nguồn gốc (CO/CQ nếu có). Bên A có quyền kiểm tra và yêu cầu đổi trả hàng lỗi kỹ thuật trong vòng 07 ngày làm việc kể từ ngày ký Biên bản giao nhận.',
      },
      {
        title: 'Điều 4. Thời hạn hiệu lực, bảo mật giá và chấm dứt hợp đồng',
        body: 'Hợp đồng có hiệu lực từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}} ({{thoi_gian_thuc_hien_ngay}} ngày). Hai bên cam kết bảo mật chính sách giá và điều khoản thương mại.',
      },
    ],
    demo: {
      so_hop_dong: '07/2026/HĐNT-DEMO',
      ten_goi_thau: 'Cung ứng thiết bị văn phòng phẩm & vật tư tiêu hao định kỳ năm 2026 (Demo)',
      loai_hop_dong: 'Nguyên tắc B2B',
    },
    docs: [
      {
        file: '01-hop-dong-nguyen-tac-mua-ban-b2b.docx',
        title: 'Hợp đồng nguyên tắc mua bán hàng hóa thương mại',
        archetype: 'contract',
      },
      {
        file: '02-phu-luc-bang-gia-don-hang-b2b.docx',
        title: 'Phụ lục danh mục hàng hóa, đơn giá khung & điều kiện giao nhận',
        archetype: 'appendix',
      },
      {
        file: '03-bien-ban-giao-nhan-hang-hoa.docx',
        title: 'Biên bản giao nhận và kiểm tra chất lượng hàng hóa',
        archetype: 'handover',
      },
      {
        file: '04-bien-ban-doi-chieu-cong-no-thanh-ly.docx',
        title: 'Biên bản đối chiếu công nợ & thanh lý hợp đồng mua bán',
        archetype: 'liquidation',
      },
    ],
  },
  {
    slug: 'hop-tac-kinh-doanh-lien-danh-bcc',
    partyALabel: 'BÊN HỢP TÁC THỨ NHẤT (BÊN A)',
    partyBLabel: 'BÊN HỢP TÁC THỨ HAI (BÊN B)',
    sigALabel: 'ĐẠI DIỆN BÊN A',
    sigBLabel: 'ĐẠI DIỆN BÊN B',
    itemColHeader: 'Hạng mục đóng góp / Phân bổ hợp tác',
    clauses: [
      {
        title: 'Điều 1. Mục tiêu hợp tác kinh doanh và phạm vi đóng góp của các bên',
        body: 'Hai bên thống nhất hợp tác thực hiện dự án "{{ten_goi_thau}}" trên nguyên tắc bình đẳng, cùng có lợi và không thành lập pháp nhân mới. Quy mô hợp tác / vốn góp dự kiến là {{tong_gia_tri}} đồng ({{tong_gia_tri_bang_chu}}).',
      },
      {
        title: 'Điều 2. Phân chia doanh thu, chi phí và cơ chế quyết toán định kỳ',
        body: 'Doanh thu và chi phí hợp lệ của dự án được hạch toán minh bạch theo Phụ lục phân chia tỷ lệ đính kèm. Kỳ đối soát và thanh toán phân chia lợi nhuận thực hiện trong vòng {{thoi_han_thanh_toan_ngay}} ngày bằng {{phuong_thuc_thanh_toan}} sau khi ký Biên bản quyết toán.',
      },
      {
        title: 'Điều 3. Cam kết bảo mật thông tin (NDA) và không cạnh tranh',
        body: 'Mọi thông tin khách hàng, tài liệu kỹ thuật, chiến lược giá và bí mật kinh doanh trao đổi trong quá trình hợp tác đều thuộc phạm vi bảo mật tuyệt đối trong suốt thời hạn hợp đồng và ít nhất 24 tháng sau khi chấm dứt.',
      },
      {
        title: 'Điều 4. Thời hạn hợp tác, bất khả kháng và giải quyết tranh chấp',
        body: 'Thời hạn hợp tác từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}}. Mọi tranh chấp ưu tiên thương lượng hòa giải; nếu không đạt thỏa thuận sẽ đưa ra Tòa án nhân dân có thẩm quyền giải quyết theo pháp luật Việt Nam.',
      },
    ],
    demo: {
      so_hop_dong: '08/2026/HĐBCC-DEMO',
      ten_goi_thau: 'Hợp tác phân phối & triển khai giải pháp Số hóa Tài liệu Doanh nghiệp (Demo)',
      loai_hop_dong: 'Hợp tác BCC',
    },
    docs: [
      {
        file: '01-thoa-thuan-bao-mat-thong-tin-nda.docx',
        title: 'Biên bản thỏa thuận nguyên tắc & bảo mật thông tin (NDA)',
        archetype: 'negotiation',
      },
      {
        file: '02-hop-dong-hop-tac-kinh-doanh-bcc.docx',
        title: 'Hợp đồng hợp tác kinh doanh (BCC)',
        archetype: 'contract',
      },
      {
        file: '03-phu-luc-phan-chia-doanh-thu-bcc.docx',
        title: 'Phụ lục phân bổ nguồn lực & tỷ lệ phân chia doanh thu',
        archetype: 'appendix',
      },
      {
        file: '04-bien-ban-quyet-toan-thanh-ly-bcc.docx',
        title: 'Biên bản quyết toán & thanh lý hợp đồng hợp tác kinh doanh',
        archetype: 'liquidation',
      },
    ],
  },
  {
    slug: 'bao-tri-van-hanh-sla-dinh-ky',
    partyALabel: 'BÊN SỬ DỤNG DỊCH VỤ BẢO TRÌ (BÊN A)',
    partyBLabel: 'BÊN CUNG CẤP DỊCH VỤ BẢO TRÌ (BÊN B)',
    sigALabel: 'ĐẠI DIỆN BÊN A',
    sigBLabel: 'ĐẠI DIỆN BÊN B',
    itemColHeader: 'Hệ thống / Nhóm thiết bị bảo trì',
    clauses: [
      {
        title: 'Điều 1. Phạm vi bảo trì định kỳ và danh mục hệ thống / thiết bị',
        body: 'Bên B thực hiện dịch vụ kiểm tra, vệ sinh, cập nhật, bảo trì định kỳ và khắc phục sự cố cho gói "{{ten_goi_thau}}" tại {{dia_diem_thuc_hien}} theo danh mục chi tiết đính kèm.',
      },
      {
        title: 'Điều 2. Cam kết mức chất lượng dịch vụ (SLA) và thời gian phản hồi',
        body: 'Bên B đảm bảo tiếp nhận yêu cầu hỗ trợ trong vòng 30 phút (sự cố nghiêm trọng) và 04 giờ làm việc (sự cố thông thường), duy trì tỷ lệ sẵn sàng hệ thống tối thiểu 99,5%/tháng và cung cấp báo cáo kiểm tra định kỳ.',
      },
      {
        title: 'Điều 3. Phí dịch vụ bảo trì, vật tư thay thế và thanh toán',
        body: 'Tổng phí bảo trì trọn gói là {{tong_gia_tri}} đồng ({{tong_gia_tri_bang_chu}}). {{ghi_chu_gia_hop_dong}} Thanh toán bằng {{phuong_thuc_thanh_toan}} trong vòng {{thoi_han_thanh_toan_ngay}} ngày sau mỗi kỳ nghiệm thu bảo trì.',
      },
      {
        title: 'Điều 4. Thời hạn bảo trì, bảo mật dữ liệu và gia hạn',
        body: 'Thời hạn dịch vụ từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}} ({{thoi_gian_thuc_hien_ngay}} ngày). Bên B chịu trách nhiệm bảo mật tuyệt đối dữ liệu, tài khoản quản trị và hạ tầng của Bên A.',
      },
    ],
    demo: {
      so_hop_dong: '09/2026/HĐBT-DEMO',
      ten_goi_thau: 'Dịch vụ Bảo trì Hệ thống Mạng, Máy chủ & Thiết bị Văn phòng 12 tháng (Demo)',
      loai_hop_dong: 'Bảo trì định kỳ SLA',
    },
    docs: [
      {
        file: '01-hop-dong-bao-tri-van-hanh-dinh-ky.docx',
        title: 'Hợp đồng dịch vụ bảo trì, vận hành hệ thống định kỳ',
        archetype: 'contract',
      },
      {
        file: '02-phu-luc-cam-ket-chat-luong-sla.docx',
        title: 'Phụ lục cam kết chất lượng dịch vụ (SLA) & lịch bảo trì',
        archetype: 'appendix',
      },
      {
        file: '03-bien-ban-nghiem-thu-bao-tri-dinh-ky.docx',
        title: 'Biên bản kiểm tra & nghiệm thu bảo trì định kỳ',
        archetype: 'handover',
      },
      {
        file: '04-bien-ban-thanh-ly-bao-tri.docx',
        title: 'Biên bản thanh lý hợp đồng bảo trì định kỳ',
        archetype: 'liquidation',
      },
    ],
  },
];

async function main() {
  let totalFiles = 0;
  for (const pack of PACK_TEMPLATES) {
    const dir = path.join(OUT_BASE, pack.slug);
    await fs.mkdir(dir, { recursive: true });

    for (const docDef of pack.docs) {
      const doc = new Document({
        sections: [
          {
            properties: {
              page: {
                size: { width: 11906, height: 16838 }, // A4
                margin: { top: 1134, bottom: 1134, left: 1701, right: 850 }, // NĐ 30/2020 (20/20/30/15 mm)
              },
            },
            children: buildDocChildren(pack, docDef),
          },
        ],
      });
      const buf = await Packer.toBuffer(doc);
      await fs.writeFile(path.join(dir, docDef.file), buf);
      totalFiles++;
    }

    const demoPayload = {
      packSlug: pack.slug,
      note: '100% synthetic demo data — zero real PII',
      ...pack.demo,
      ben_a_ten: 'Công ty Cổ phần Thương mại Sao Việt (Demo)',
      ben_b_ten: 'Công ty TNHH Giải pháp Thiết bị Minh Khang (Demo)',
      templates: pack.docs.map((d) => d.file),
    };
    await fs.writeFile(
      path.join(dir, 'demo-data.json'),
      JSON.stringify(demoPayload, null, 2) + '\n',
      'utf8'
    );
  }
  console.log(`Generated ${totalFiles} real A4 DOCX templates + ${PACK_TEMPLATES.length} demo-data.json files across 8 industry packs.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
