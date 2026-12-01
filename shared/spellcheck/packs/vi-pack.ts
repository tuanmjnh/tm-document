import type { SpellIssueDraft, SpellLanguagePack } from '../types';

const VI_DIACRITIC_RX =
  /[ăâđêôơưáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/gi;

interface ViRuleEntry {
  wrong: string;
  suggestions: string[];
  category: 'spelling' | 'diacritics';
  reason: string;
  reasonEn: string;
}

/**
 * High-precision Vietnamese administrative & general spelling dictionary.
 * Focuses on real, unambiguous mistakes to avoid annoying false positives.
 */
const VI_PHRASE_RULES: readonly ViRuleEntry[] = ([
  { wrong: 'chính tã', suggestions: ['chính tả'], category: 'spelling', reason: 'Lỗi dấu thanh phổ biến (tả, không phải tã).', reasonEn: 'Common Vietnamese tone error (chính tả).' },
  { wrong: 'sữ dụng', suggestions: ['sử dụng'], category: 'diacritics', reason: 'Sai dấu hỏi/ngã (sử dụng).', reasonEn: 'Incorrect Vietnamese tone mark (sử dụng).' },
  { wrong: 'bổ xung', suggestions: ['bổ sung'], category: 'spelling', reason: 'Lỗi phụ âm đầu s/x (bổ sung).', reasonEn: 'Initial consonant confusion s/x (bổ sung).' },
  { wrong: 'suất sắc', suggestions: ['xuất sắc'], category: 'spelling', reason: 'Lỗi phụ âm đầu x/s (xuất sắc).', reasonEn: 'Initial consonant confusion x/s (xuất sắc).' },
  { wrong: 'xuất ăn', suggestions: ['suất ăn'], category: 'spelling', reason: 'Lỗi phụ âm đầu s/x (suất ăn).', reasonEn: 'Initial consonant confusion s/x (suất ăn).' },
  { wrong: 'tham ra', suggestions: ['tham gia'], category: 'spelling', reason: 'Sai phụ âm đầu gi/r (tham gia).', reasonEn: 'Initial consonant confusion (tham gia).' },
  { wrong: 'sác nhận', suggestions: ['xác nhận'], category: 'spelling', reason: 'Lỗi phụ âm đầu x/s (xác nhận).', reasonEn: 'Initial consonant confusion x/s (xác nhận).' },
  { wrong: 'chuẩn đoán', suggestions: ['chẩn đoán'], category: 'spelling', reason: 'Đúng chính tả là "chẩn đoán" (không phải chuẩn đoán).', reasonEn: 'Standard spelling is "chẩn đoán".' },
  { wrong: 'sát nhập', suggestions: ['sáp nhập'], category: 'spelling', reason: 'Đúng chính tả hành chính là "sáp nhập".', reasonEn: 'Standard administrative spelling is "sáp nhập".' },
  { wrong: 'triển khay', suggestions: ['triển khai'], category: 'spelling', reason: 'Lỗi vần ai/ay (triển khai).', reasonEn: 'Vowel ending error (triển khai).' },
  { wrong: 'dải quyết', suggestions: ['giải quyết'], category: 'spelling', reason: 'Lỗi phụ âm đầu gi/d (giải quyết).', reasonEn: 'Initial consonant confusion (giải quyết).' },
  { wrong: 'chách nhiệm', suggestions: ['trách nhiệm'], category: 'spelling', reason: 'Lỗi phụ âm đầu tr/ch (trách nhiệm).', reasonEn: 'Initial consonant confusion tr/ch (trách nhiệm).' },
  { wrong: 'bắc buộc', suggestions: ['bắt buộc'], category: 'spelling', reason: 'Lỗi vần ắt/ắc (bắt buộc).', reasonEn: 'Rhyme error (bắt buộc).' },
  { wrong: 'tuy nhiêm', suggestions: ['tuy nhiên'], category: 'spelling', reason: 'Lỗi âm cuối n/m (tuy nhiên).', reasonEn: 'Final consonant typo (tuy nhiên).' },
  { wrong: 'kiễm tra', suggestions: ['kiểm tra'], category: 'diacritics', reason: 'Sai dấu hỏi/ngã (kiểm tra).', reasonEn: 'Incorrect tone mark (kiểm tra).' },
  { wrong: 'cập nhập', suggestions: ['cập nhật'], category: 'spelling', reason: 'Đúng chính tả là "cập nhật" (không phải cập nhập).', reasonEn: 'Standard spelling is "cập nhật".' },
  { wrong: 'ngân xách', suggestions: ['ngân sách'], category: 'spelling', reason: 'Lỗi phụ âm đầu s/x (ngân sách).', reasonEn: 'Initial consonant error (ngân sách).' },
  { wrong: 'hổ trợ', suggestions: ['hỗ trợ'], category: 'diacritics', reason: 'Sai dấu hỏi/ngã (hỗ trợ).', reasonEn: 'Incorrect tone mark (hỗ trợ).' },
  { wrong: 'tỗ chức', suggestions: ['tổ chức'], category: 'diacritics', reason: 'Sai dấu hỏi/ngã (tổ chức).', reasonEn: 'Incorrect tone mark (tổ chức).' },
  { wrong: 'hướng dẩn', suggestions: ['hướng dẫn'], category: 'diacritics', reason: 'Sai dấu hỏi/ngã (hướng dẫn).', reasonEn: 'Incorrect tone mark (hướng dẫn).' },
  { wrong: 'chứng tữ', suggestions: ['chứng từ'], category: 'diacritics', reason: 'Sai dấu thanh (chứng từ).', reasonEn: 'Incorrect tone mark (chứng từ).' },
  { wrong: 'phê duyện', suggestions: ['phê duyệt'], category: 'spelling', reason: 'Lỗi gõ nhầm âm cuối (phê duyệt).', reasonEn: 'Final consonant typo (phê duyệt).' },
  { wrong: 'chân trọng', suggestions: ['trân trọng'], category: 'spelling', reason: 'Trong thư từ/văn bản dùng "trân trọng".', reasonEn: 'Standard formal phrase is "trân trọng".' },
  { wrong: 'lảng phí', suggestions: ['lãng phí'], category: 'diacritics', reason: 'Sai dấu hỏi/ngã (lãng phí).', reasonEn: 'Incorrect tone mark (lãng phí).' },
  { wrong: 'hiệu quã', suggestions: ['hiệu quả'], category: 'diacritics', reason: 'Sai dấu hỏi/ngã (hiệu quả).', reasonEn: 'Incorrect tone mark (hiệu quả).' },
  { wrong: 'kết quã', suggestions: ['kết quả'], category: 'diacritics', reason: 'Sai dấu hỏi/ngã (kết quả).', reasonEn: 'Incorrect tone mark (kết quả).' },
  { wrong: 'bàn dao', suggestions: ['bàn giao'], category: 'spelling', reason: 'Lỗi phụ âm đầu gi/d (bàn giao).', reasonEn: 'Initial consonant confusion (bàn giao).' },
  { wrong: 'sản phầm', suggestions: ['sản phẩm'], category: 'diacritics', reason: 'Sai dấu thanh (sản phẩm).', reasonEn: 'Incorrect tone mark (sản phẩm).' },
  { wrong: 'cơ quang', suggestions: ['cơ quan'], category: 'spelling', reason: 'Lỗi âm cuối n/ng (cơ quan).', reasonEn: 'Final consonant error (cơ quan).' },
  { wrong: 'sử lý', suggestions: ['xử lý'], category: 'spelling', reason: 'Lỗi phụ âm đầu x/s (xử lý).', reasonEn: 'Initial consonant confusion x/s (xử lý).' },
  { wrong: 'suất hiện', suggestions: ['xuất hiện'], category: 'spelling', reason: 'Lỗi phụ âm đầu x/s (xuất hiện).', reasonEn: 'Initial consonant confusion x/s (xuất hiện).' },
  { wrong: 'xản xuất', suggestions: ['sản xuất'], category: 'spelling', reason: 'Lỗi phụ âm đầu s/x (sản xuất).', reasonEn: 'Initial consonant confusion s/x (sản xuất).' },
  { wrong: 'xắp xếp', suggestions: ['sắp xếp'], category: 'spelling', reason: 'Lỗi phụ âm đầu s/x (sắp xếp).', reasonEn: 'Initial consonant confusion s/x (sắp xếp).' },
  { wrong: 'sắp sếp', suggestions: ['sắp xếp'], category: 'spelling', reason: 'Lỗi phụ âm đầu x/s (sắp xếp).', reasonEn: 'Initial consonant confusion x/s (sắp xếp).' },
  { wrong: 'dự án khả thi nhất thiết', suggestions: ['dự án khả thi'], category: 'spelling', reason: 'Cụm từ bị thừa/lặp ý.', reasonEn: 'Redundant phrasing.' },
  { wrong: 'tất cã', suggestions: ['tất cả'], category: 'diacritics', reason: 'Sai dấu hỏi/ngã (tất cả).', reasonEn: 'Incorrect tone mark (tất cả).' },
  { wrong: 'đãm bảo', suggestions: ['đảm bảo'], category: 'diacritics', reason: 'Sai dấu hỏi/ngã (đảm bảo).', reasonEn: 'Incorrect tone mark (đảm bảo).' },
  { wrong: 'giữ gìn', suggestions: ['giữ gìn'], category: 'spelling', reason: '', reasonEn: '' },
  { wrong: 'dữ gìn', suggestions: ['giữ gìn'], category: 'spelling', reason: 'Lỗi phụ âm đầu gi/d (giữ gìn).', reasonEn: 'Initial consonant confusion (giữ gìn).' },
  { wrong: 'bảo mật thông tinh', suggestions: ['bảo mật thông tin'], category: 'spelling', reason: 'Lỗi gõ nhầm "thông tin".', reasonEn: 'Typo in "thông tin".' },
  { wrong: 'điều khiện', suggestions: ['điều kiện'], category: 'spelling', reason: 'Lỗi gõ nhầm "điều kiện".', reasonEn: 'Typo in "điều kiện".' },
  { wrong: 'chuyển khỏan', suggestions: ['chuyển khoản'], category: 'diacritics', reason: 'Vị trí dấu thanh chưa đúng chuẩn (chuyển khoản).', reasonEn: 'Misplaced tone mark (chuyển khoản).' },
  { wrong: 'kế họach', suggestions: ['kế hoạch'], category: 'diacritics', reason: 'Vị trí dấu thanh chưa đúng chuẩn (kế hoạch).', reasonEn: 'Misplaced tone mark (kế hoạch).' },
  { wrong: 'tài khỏan', suggestions: ['tài khoản'], category: 'diacritics', reason: 'Vị trí dấu thanh chưa đúng chuẩn (tài khoản).', reasonEn: 'Misplaced tone mark (tài khoản).' },
  { wrong: 'họat động', suggestions: ['hoạt động'], category: 'diacritics', reason: 'Vị trí dấu thanh chưa đúng chuẩn (hoạt động).', reasonEn: 'Misplaced tone mark (hoạt động).' },
  { wrong: 'bảo vệ môi trướng', suggestions: ['bảo vệ môi trường'], category: 'diacritics', reason: 'Lỗi dấu thanh (môi trường).', reasonEn: 'Tone mark typo (môi trường).' },
  { wrong: 'nghiêm túc thực hiên', suggestions: ['nghiêm túc thực hiện'], category: 'diacritics', reason: 'Thiếu dấu nặng (thực hiện).', reasonEn: 'Missing tone mark (thực hiện).' },
  { wrong: 'hơp đồng', suggestions: ['hợp đồng'], category: 'diacritics', reason: 'Thiếu dấu nặng (hợp đồng).', reasonEn: 'Missing tone mark (hợp đồng).' },
  { wrong: 'quyết đinh', suggestions: ['quyết định'], category: 'diacritics', reason: 'Thiếu dấu nặng (quyết định).', reasonEn: 'Missing tone mark (quyết định).' },
  { wrong: 'nghị đinh', suggestions: ['nghị định'], category: 'diacritics', reason: 'Thiếu dấu nặng (nghị định).', reasonEn: 'Missing tone mark (nghị định).' },
  { wrong: 'thực hiên', suggestions: ['thực hiện'], category: 'diacritics', reason: 'Thiếu dấu nặng (thực hiện).', reasonEn: 'Missing tone mark (thực hiện).' },
  { wrong: 'tài liêu', suggestions: ['tài liệu'], category: 'diacritics', reason: 'Thiếu dấu nặng (tài liệu).', reasonEn: 'Missing tone mark (tài liệu).' },
  { wrong: 'văn ban', suggestions: ['văn bản'], category: 'diacritics', reason: 'Thiếu dấu hỏi (văn bản).', reasonEn: 'Missing tone mark (văn bản).' },
  { wrong: 'báo cao', suggestions: ['báo cáo'], category: 'diacritics', reason: 'Thiếu dấu sắc (báo cáo).', reasonEn: 'Missing tone mark (báo cáo).' },
  { wrong: 'công van', suggestions: ['công văn'], category: 'diacritics', reason: 'Thiếu dấu á (công văn).', reasonEn: 'Missing diacritic (công văn).' },
  { wrong: 'tờ trinh', suggestions: ['tờ trình'], category: 'diacritics', reason: 'Thiếu dấu huyền (tờ trình).', reasonEn: 'Missing tone mark (tờ trình).' },
  { wrong: 'phương an', suggestions: ['phương án'], category: 'diacritics', reason: 'Thiếu dấu sắc (phương án).', reasonEn: 'Missing tone mark (phương án).' },
  { wrong: 'điều chinh', suggestions: ['điều chỉnh'], category: 'diacritics', reason: 'Thiếu dấu hỏi (điều chỉnh).', reasonEn: 'Missing tone mark (điều chỉnh).' },
  { wrong: 'đánh gia', suggestions: ['đánh giá'], category: 'diacritics', reason: 'Thiếu dấu sắc (đánh giá).', reasonEn: 'Missing tone mark (đánh giá).' },
  { wrong: 'dịch vu', suggestions: ['dịch vụ'], category: 'diacritics', reason: 'Thiếu dấu nặng (dịch vụ).', reasonEn: 'Missing tone mark (dịch vụ).' },
  { wrong: 'doanh nghiêp', suggestions: ['doanh nghiệp'], category: 'diacritics', reason: 'Thiếu dấu nặng (doanh nghiệp).', reasonEn: 'Missing tone mark (doanh nghiệp).' },
  { wrong: 'nhân sụ', suggestions: ['nhân sự'], category: 'diacritics', reason: 'Thiếu móc ư (nhân sự).', reasonEn: 'Missing diacritic (nhân sự).' },
  { wrong: 'khách hang', suggestions: ['khách hàng'], category: 'diacritics', reason: 'Thiếu dấu huyền (khách hàng).', reasonEn: 'Missing tone mark (khách hàng).' },
  { wrong: 'tổng hơp', suggestions: ['tổng hợp'], category: 'diacritics', reason: 'Thiếu dấu nặng (tổng hợp).', reasonEn: 'Missing tone mark (tổng hợp).' },
  { wrong: 'thông báp', suggestions: ['thông báo'], category: 'spelling', reason: 'Lỗi gõ nhầm phím p/o (thông báo).', reasonEn: 'Keyboard typo (thông báo).' },
  { wrong: 'chất lượn', suggestions: ['chất lượng'], category: 'spelling', reason: 'Thiếu chữ g cuối (chất lượng).', reasonEn: 'Missing final g (chất lượng).' },
  { wrong: 'mục tiêp', suggestions: ['mục tiêu'], category: 'spelling', reason: 'Lỗi gõ nhầm phím (mục tiêu).', reasonEn: 'Keyboard typo (mục tiêu).' },
  { wrong: 'đối tát', suggestions: ['đối tác'], category: 'spelling', reason: 'Lỗi âm cuối c/t (đối tác).', reasonEn: 'Final consonant error (đối tác).' },
  { wrong: 'liên hẹ', suggestions: ['liên hệ'], category: 'diacritics', reason: 'Thiếu mũ ê (liên hệ).', reasonEn: 'Missing circumflex (liên hệ).' },
  { wrong: 'đề nghỵ', suggestions: ['đề nghị'], category: 'spelling', reason: 'Sai i/y (đề nghị).', reasonEn: 'i/y confusion (đề nghị).' },
] satisfies readonly ViRuleEntry[]).filter((r) => r.wrong !== r.suggestions[0]);

/**
 * Raw uncomposed Telex typing leftovers commonly left behind when Vietnamese IME glitches.
 */
const TELEX_TYPOS: Record<string, string> = {
  tieengs: 'tiếng',
  vieetj: 'việt',
  nguoif: 'người',
  nguoiwf: 'người',
  khoong: 'không',
  dduwowcj: 'được',
  duocj: 'được',
  duowcj: 'được',
  ddang: 'đang',
  ddax: 'đã',
  ddeenf: 'đền',
  ddeens: 'đến',
  ddeer: 'để',
  dder: 'để',
  ddooij: 'đội',
  dduwngf: 'đừng',
  hieenj: 'hiện',
  thuwcj: 'thực',
  trinhf: 'trình',
  quyees: 'quyết',
  quyeets: 'quyết',
  hoachj: 'hoạch',
  chinhs: 'chính',
  taif: 'tài',
  lieeuj: 'liệu',
  baos: 'báo',
  caos: 'cáo',
  thoong: 'thông',
  coong: 'công',
  trongj: 'trọng',
  nhieeuj: 'nhiều',
  nhieefu: 'nhiều',
  chuyeenr: 'chuyển',
  thowif: 'thời',
  gianf: 'giàn',
  phuwowng: 'phương',
  truwowngf: 'trường',
  nguwowif: 'người',
  nuwowcs: 'nước',
  kieemr: 'kiểm',
  vieecj: 'việc',
  cuar: 'của',
  nhuwng: 'nhưng',
  nhuwngx: 'những',
};

/**
 * Tone-placement normalization suggestions (Chuẩn bỏ dấu kiểu mới Bộ GD&ĐT / NĐ 30).
 */
const TONE_STYLE_MAP: Record<string, string> = {
  hoà: 'hòa',
  toà: 'tòa',
  hoá: 'hóa',
  khoá: 'khóa',
  loá: 'lóa',
  xoá: 'xóa',
  thuỷ: 'thủy',
  uỷ: 'ủy',
  tuỳ: 'tùy',
  quỵ: 'qụy',
  qúy: 'quý',
  hoạ: 'họa',
  toả: 'tỏa',
  thoả: 'thỏa',
  khoẻ: 'khỏe',
  loè: 'lòe',
  huỷ: 'hủy',
  quỹ: 'quỹ',
  qũy: 'quỹ',
};

function matchCasing(source: string, target: string): string {
  if (!source || !target) return target;
  if (source === source.toUpperCase() && source !== source.toLowerCase()) {
    return target.toUpperCase();
  }
  const first = source[0];
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return target[0].toUpperCase() + target.slice(1);
  }
  return target;
}

function isWordBoundaryChar(ch: string | undefined): boolean {
  if (!ch) return true;
  return !/[\p{L}\p{N}_]/u.test(ch);
}

export const viSpellPack: SpellLanguagePack = {
  code: 'vi',
  name: 'Tiếng Việt',
  nativeName: 'Tiếng Việt',
  badge: 'VI',

  detectScore(text: string): number {
    const sample = text.trim();
    if (!sample) return 0;
    const diacritics = sample.match(VI_DIACRITIC_RX) || [];
    const letters = sample.match(/\p{L}/gu) || [];
    if (letters.length === 0) return 0;
    const ratio = diacritics.length / letters.length;
    if (ratio >= 0.08) return Math.min(1, 0.55 + ratio * 2);
    // Also detect unaccented Vietnamese keywords lightly
    const viTokens = sample.match(/\b(cong hoa|quyet dinh|bao cao|ke hoach|thong bao|van ban|nguoi|duoc|khong)\b/gi);
    if (viTokens && viTokens.length >= 2) return 0.45;
    return ratio > 0.02 ? 0.35 : 0;
  },

  check(text: string, customDictionary: Set<string>): SpellIssueDraft[] {
    const issues: SpellIssueDraft[] = [];
    const lowerText = text.toLowerCase();

    // 1. Multi-word phrase & common spelling rules
    for (const rule of VI_PHRASE_RULES) {
      const needle = rule.wrong.toLowerCase();
      let searchFrom = 0;
      while (searchFrom < lowerText.length) {
        const idx = lowerText.indexOf(needle, searchFrom);
        if (idx === -1) break;
        const end = idx + needle.length;
        const before = text[idx - 1];
        const after = text[end];
        if (isWordBoundaryChar(before) && isWordBoundaryChar(after)) {
          const original = text.slice(idx, end);
          if (!customDictionary.has(original.toLowerCase())) {
            issues.push({
              language: 'vi',
              start: idx,
              end,
              original,
              suggestions: rule.suggestions.map((s) => matchCasing(original, s)),
              category: rule.category,
              severity: 'error',
              reason: rule.reason,
              reasonEn: rule.reasonEn,
              source: 'local',
              ruleId: `vi.phrase.${needle.replace(/\s+/g, '_')}`,
            });
          }
        }
        searchFrom = end;
      }
    }

    // 2. Single-word Telex leftovers & tone-placement style
    const wordRx = /[\p{L}]+/gu;
    let m: RegExpExecArray | null;
    while ((m = wordRx.exec(text)) !== null) {
      const word = m[0];
      const lower = word.toLowerCase();
      const start = m.index;
      const end = start + word.length;
      if (customDictionary.has(lower)) continue;

      if (TELEX_TYPOS[lower]) {
        issues.push({
          language: 'vi',
          start,
          end,
          original: word,
          suggestions: [matchCasing(word, TELEX_TYPOS[lower])],
          category: 'spelling',
          severity: 'error',
          reason: `Lỗi gõ Telex chưa ghép dấu ("${word}" → "${matchCasing(word, TELEX_TYPOS[lower])}").`,
          reasonEn: `Uncomposed Vietnamese Telex typo ("${word}").`,
          source: 'local',
          ruleId: `vi.telex.${lower}`,
        });
        continue;
      }

      if (TONE_STYLE_MAP[lower] && TONE_STYLE_MAP[lower] !== lower) {
        const fixed = matchCasing(word, TONE_STYLE_MAP[lower]);
        issues.push({
          language: 'vi',
          start,
          end,
          original: word,
          suggestions: [fixed],
          category: 'diacritics',
          severity: 'style',
          reason: `Khuyến nghị bỏ dấu kiểu mới thống nhất ("${word}" → "${fixed}").`,
          reasonEn: `Recommended modern Vietnamese tone placement ("${word}" → "${fixed}").`,
          source: 'local',
          ruleId: `vi.tone_style.${lower}`,
        });
      }
    }

    // 3. Repeated consecutive Vietnamese words (e.g. "của của", "và và")
    const repeatRx = /\b([\p{L}]{2,})\s+(\1)\b/giu;
    while ((m = repeatRx.exec(text)) !== null) {
      const w1 = m[1];
      const lower = w1.toLowerCase();
      // Exclude valid Vietnamese reduplicatives (từ láy hoàn toàn)
      const validRedup = new Set([
        'ngày', 'năm', 'người', 'nhà', 'lúc', 'đời', 'xanh', 'đỏ', 'trắng', 'đen',
        'cao', 'xa', 'gần', 'nhẹ', 'chậm', 'nhanh', 'đều', 'khắp', 'mãi', 'dần',
        'luôn', 'từng', 'bằng', 'tròn', 'vuông', 'vừa', 'đúng', 'thật', 'rất', 'nhỏ',
      ]);
      if (validRedup.has(lower) || customDictionary.has(lower)) continue;
      // Only flag in VI pack if it contains Vietnamese diacritics or common VI function words
      const viFunc = new Set([
        'của', 'và', 'các', 'những', 'được', 'trong', 'theo', 'với', 'cho', 'tại',
        'về', 'đến', 'để', 'khi', 'này', 'đó', 'một', 'không', 'phải', 'cần', 'có',
        'là', 'như', 'hoặc', 'nhưng', 'vì', 'nên', 'nếu', 'thì', 'đã', 'đang', 'sẽ',
      ]);
      if (!VI_DIACRITIC_RX.test(w1) && !viFunc.has(lower)) continue;
      VI_DIACRITIC_RX.lastIndex = 0;

      issues.push({
        language: 'vi',
        start: m.index,
        end: m.index + m[0].length,
        original: m[0],
        suggestions: [w1],
        category: 'repeated_word',
        severity: 'warning',
        reason: `Từ "${w1}" bị lặp liên tiếp 2 lần.`,
        reasonEn: `Repeated word "${w1}".`,
        source: 'local',
        ruleId: `vi.repeat.${lower}`,
      });
    }

    return issues;
  },
};
