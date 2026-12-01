import type { SpellIssueDraft, SpellLanguagePack } from '../types';

/**
 * High-precision English common misspellings & contraction dictionary.
 */
const EN_TYPO_MAP: Record<string, string[]> = {
  teh: ['the'],
  recieve: ['receive'],
  recieved: ['received'],
  recieving: ['receiving'],
  seperate: ['separate'],
  seperated: ['separated'],
  seperately: ['separately'],
  occured: ['occurred'],
  occuring: ['occurring'],
  occurence: ['occurrence'],
  definately: ['definitely'],
  definitly: ['definitely'],
  accomodate: ['accommodate'],
  acheive: ['achieve'],
  acheived: ['achieved'],
  adress: ['address'],
  adresses: ['addresses'],
  agressive: ['aggressive'],
  apparantly: ['apparently'],
  arguement: ['argument'],
  basicly: ['basically'],
  begining: ['beginning'],
  beleive: ['believe'],
  beleived: ['believed'],
  bussiness: ['business'],
  busness: ['business'],
  calender: ['calendar'],
  catagory: ['category'],
  collegue: ['colleague'],
  commitee: ['committee'],
  completly: ['completely'],
  concious: ['conscious'],
  consistant: ['consistent'],
  curiousity: ['curiosity'],
  decison: ['decision'],
  developement: ['development'],
  diffrence: ['difference'],
  diffrent: ['different'],
  dissapoint: ['disappoint'],
  documnet: ['document'],
  docuemnt: ['document'],
  embarass: ['embarrass'],
  enviroment: ['environment'],
  existance: ['existence'],
  experiance: ['experience'],
  explaination: ['explanation'],
  facilty: ['facility'],
  familar: ['familiar'],
  finaly: ['finally'],
  foriegn: ['foreign'],
  foward: ['forward'],
  freind: ['friend'],
  goverment: ['government'],
  grammer: ['grammar'],
  gaurantee: ['guarantee'],
  guaratee: ['guarantee'],
  happend: ['happened'],
  harrass: ['harass'],
  immediatly: ['immediately'],
  independant: ['independent'],
  infomation: ['information'],
  intresting: ['interesting'],
  interupt: ['interrupt'],
  knowlege: ['knowledge'],
  liason: ['liaison'],
  libary: ['library'],
  maintenence: ['maintenance'],
  managment: ['management'],
  millenium: ['millennium'],
  mispell: ['misspell'],
  neccessary: ['necessary'],
  necesary: ['necessary'],
  noticable: ['noticeable'],
  occassion: ['occasion'],
  persistant: ['persistent'],
  peice: ['piece'],
  posession: ['possession'],
  prefered: ['preferred'],
  privelege: ['privilege'],
  probaly: ['probably'],
  profesional: ['professional'],
  programing: ['programming'],
  pronounciation: ['pronunciation'],
  publically: ['publicly'],
  realy: ['really'],
  recomend: ['recommend'],
  reccomend: ['recommend'],
  refered: ['referred'],
  relevent: ['relevant'],
  religous: ['religious'],
  rememeber: ['remember'],
  repitition: ['repetition'],
  resistence: ['resistance'],
  responsability: ['responsibility'],
  resturant: ['restaurant'],
  rythm: ['rhythm'],
  schedual: ['schedule'],
  secratary: ['secretary'],
  sieze: ['seize'],
  sentance: ['sentence'],
  similiar: ['similar'],
  sincerly: ['sincerely'],
  speach: ['speech'],
  succesful: ['successful'],
  sucessful: ['successful'],
  suprise: ['surprise'],
  temperture: ['temperature'],
  thier: ['their'],
  tommorow: ['tomorrow'],
  tomorow: ['tomorrow'],
  tounge: ['tongue'],
  truely: ['truly'],
  untill: ['until'],
  unusal: ['unusual'],
  usefull: ['useful'],
  vaccum: ['vacuum'],
  varity: ['variety'],
  vehical: ['vehicle'],
  visable: ['visible'],
  wierd: ['weird'],
  welcom: ['welcome'],
  wether: ['whether'],
  wich: ['which'],
  writting: ['writing'],
  dont: ["don't"],
  doesnt: ["doesn't"],
  didnt: ["didn't"],
  cant: ["can't"],
  wont: ["won't"],
  isnt: ["isn't"],
  arent: ["aren't"],
  wasnt: ["wasn't"],
  werent: ["weren't"],
  havent: ["haven't"],
  hasnt: ["hasn't"],
  hadnt: ["hadn't"],
  shouldnt: ["shouldn't"],
  wouldnt: ["wouldn't"],
  couldnt: ["couldn't"],
  youre: ["you're"],
  theyre: ["they're"],
  weve: ["we've"],
  ive: ["I've"],
};

const EN_COMMON_WORDS_RX =
  /\b(the|and|for|that|with|this|from|have|will|your|document|report|please|thank|meeting|project|update|summary|contract|invoice)\b/gi;

const VOWEL_SOUND_EXCEPTIONS = /^(uni|use|user|euro|one|once|ubiquit|utensil|ukulele|euphem)/i;
const SILENT_H_WORDS = /^(hour|hours|hourly|honest|honestly|honor|honour|heir|herb)/i;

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

export const enSpellPack: SpellLanguagePack = {
  code: 'en',
  name: 'Tiếng Anh',
  nativeName: 'English',
  badge: 'EN',

  detectScore(text: string): number {
    const sample = text.trim();
    if (!sample) return 0;
    const matches = sample.match(EN_COMMON_WORDS_RX) || [];
    const words = sample.match(/[A-Za-z]{2,}/g) || [];
    if (words.length === 0) return 0;
    const ratio = matches.length / Math.max(1, words.length);
    if (matches.length >= 2) return Math.min(1, 0.45 + ratio * 2.5);
    return matches.length === 1 && words.length <= 12 ? 0.35 : 0;
  },

  check(text: string, customDictionary: Set<string>): SpellIssueDraft[] {
    const issues: SpellIssueDraft[] = [];

    // 1. Common English misspellings (skip words inside URLs/emails)
    const wordRx = /\b([A-Za-z]{2,})\b/g;
    let m: RegExpExecArray | null;
    while ((m = wordRx.exec(text)) !== null) {
      const word = m[1];
      const lower = word.toLowerCase();
      const start = m.index;
      const end = start + word.length;
      if (customDictionary.has(lower)) continue;

      // Skip tokens immediately adjacent to @, /, or .com-style URL segments
      const prevCh = text[start - 1];
      const nextCh = text[end];
      if (prevCh === '@' || prevCh === '/' || nextCh === '@' || nextCh === '/') continue;

      const fixes = EN_TYPO_MAP[lower];
      if (fixes) {
        const formatted = fixes.map((s) => matchCasing(word, s));
        issues.push({
          language: 'en',
          start,
          end,
          original: word,
          suggestions: formatted,
          category: 'spelling',
          severity: 'error',
          reason: `Lỗi chính tả tiếng Anh ("${word}" → "${formatted[0]}").`,
          reasonEn: `English spelling mistake ("${word}" → "${formatted[0]}").`,
          source: 'local',
          ruleId: `en.typo.${lower}`,
        });
      }
    }

    // 2. Standalone lowercase pronoun "i" in English sentences
    const pronounIRx = /(^|[\s(])(i)(?=[\s.,!?;:)'"])/g;
    while ((m = pronounIRx.exec(text)) !== null) {
      const start = m.index + m[1].length;
      const end = start + 1;
      // Only flag if surrounded by ASCII English context (avoid Vietnamese Roman numeral lists like "i)")
      const around = text.slice(Math.max(0, start - 24), Math.min(text.length, end + 24));
      if (text[end] === ')' || text[end] === '.') continue;
      if (!/\b(am|have|will|would|think|want|need|can|did|was|hope|believe|agree|sent|attached)\b/i.test(around)) {
        continue;
      }
      issues.push({
        language: 'en',
        start,
        end,
        original: 'i',
        suggestions: ['I'],
        category: 'capitalization',
        severity: 'error',
        reason: 'Đại từ nhân xưng "I" trong tiếng Anh luôn viết hoa.',
        reasonEn: 'The English pronoun "I" must always be capitalized.',
        source: 'local',
        ruleId: 'en.pronoun_i',
      });
    }

    // 3. Indefinite article "a" vs "an"
    const articleRx = /\b(a|an)\s+([A-Za-z]{3,})\b/gi;
    while ((m = articleRx.exec(text)) !== null) {
      const article = m[1];
      const nextWord = m[2];
      const lowerArt = article.toLowerCase();
      const lowerNext = nextWord.toLowerCase();
      if (customDictionary.has(lowerNext)) continue;
      // Skip ALL-CAPS acronyms (e.g. "a URL", "an API", "an HTML")
      if (nextWord === nextWord.toUpperCase()) continue;

      const startsWithVowel = /^[aeiou]/i.test(lowerNext);
      const needsAn =
        (startsWithVowel && !VOWEL_SOUND_EXCEPTIONS.test(lowerNext)) ||
        SILENT_H_WORDS.test(lowerNext);

      if (lowerArt === 'a' && needsAn) {
        const replacement = `${matchCasing(article, 'an')} ${nextWord}`;
        issues.push({
          language: 'en',
          start: m.index,
          end: m.index + m[0].length,
          original: m[0],
          suggestions: [replacement],
          category: 'grammar',
          severity: 'warning',
          reason: `Nên dùng mạo từ "an" trước nguyên âm "${nextWord}".`,
          reasonEn: `Use "an" before the vowel sound in "${nextWord}".`,
          source: 'local',
          ruleId: 'en.article.a_to_an',
        });
      } else if (lowerArt === 'an' && !needsAn && !/^[aeiou]/i.test(lowerNext)) {
        // Avoid flagging Vietnamese word "an" (e.g., "an toàn", "phương án")
        if (/[àáảãạăâđêôơư]/i.test(text.slice(Math.max(0, m.index - 15), m.index + m[0].length + 15))) {
          continue;
        }
        const replacement = `${matchCasing(article, 'a')} ${nextWord}`;
        issues.push({
          language: 'en',
          start: m.index,
          end: m.index + m[0].length,
          original: m[0],
          suggestions: [replacement],
          category: 'grammar',
          severity: 'warning',
          reason: `Nên dùng mạo từ "a" trước phụ âm "${nextWord}".`,
          reasonEn: `Use "a" before the consonant sound in "${nextWord}".`,
          source: 'local',
          ruleId: 'en.article.an_to_a',
        });
      }
    }

    // 4. Repeated English words ("the the", "is is", "to to")
    const repeatRx = /\b([A-Za-z]{2,})\s+(\1)\b/gi;
    while ((m = repeatRx.exec(text)) !== null) {
      const w1 = m[1];
      const lower = w1.toLowerCase();
      if (customDictionary.has(lower)) continue;
      // Ignore Vietnamese common words or intentional phrases like "had had", "that that"
      if (lower === 'had' || lower === 'that') continue;
      issues.push({
        language: 'en',
        start: m.index,
        end: m.index + m[0].length,
        original: m[0],
        suggestions: [w1],
        category: 'repeated_word',
        severity: 'warning',
        reason: `Từ tiếng Anh "${w1}" bị lặp 2 lần liên tiếp.`,
        reasonEn: `Repeated word "${w1}".`,
        source: 'local',
        ruleId: `en.repeat.${lower}`,
      });
    }

    return issues;
  },
};
