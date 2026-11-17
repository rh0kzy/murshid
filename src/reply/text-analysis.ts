import { normalizeArabic, parsePrice, toAsciiDigits } from '../common/text/normalize';
import type {
  ConversationEntities,
  DetectedLanguage,
  DetectedScript,
  ReplyIntent,
  ReplySentiment,
} from './reply.types';
import type { ValidatedUnderstanding } from './understanding.schema';

/**
 * Deterministic text analysis used in two places:
 *  - as the SAFE FALLBACK when the LLM understanding call fails or returns
 *    invalid JSON (no reply is ever blocked because a model glitched),
 *  - to enrich model output with hard facts we can parse reliably (bedrooms,
 *    opt-out words, area aliases, budget numbers).
 *
 * It is intentionally conservative: regex/normalization only, bilingual
 * (Arabic/Gulf, English, French, Arabizi), no network and no hidden state.
 */

const ARABIC_LETTERS = /[\u0600-\u06FF\u0750-\u077F]/u;
const LATIN_LETTER = /[A-Za-zÀ-ÿ]/u;

const ARABIZI_MARKERS = [
  '3nd',
  '3ndk',
  '3ndkm',
  'sha2a',
  'sha2ha',
  'se3r',
  'se3er',
  'kam',
  '2br',
  '3br',
  '4br',
  'fel',
  'fi',
  'el ',
  'abgha',
  'ab8a',
  'aye',
  'ayez',
  'mumken',
  'mumkin',
  'inshalla',
  'wallah',
  '7abibi',
];

const FRENCH_MARKERS = [
  'bonjour',
  'salut',
  'merci',
  'appartement',
  'prix',
  'vendre',
  'vente',
  'louer',
  'location',
  'combien',
  'chambre',
  'villa',
  'svp',
  "s'il vous plaît",
];

const GREETING_RE =
  /(^|\s)(hi|hello|hey|good morning|good afternoon|good evening|salam|salaam|marhaba|مرحبا|مرحبًا|السلام عليكم|اهلا|أهلا|هلا|صباح الخير|مساء الخير|bonjour|salut)(\s|$|[!,.؟?])/iu;

const HUMAN_RE =
  /(human|real person|agent|advisor|representative|talk to someone|speak to someone|موظف|مستشار|شخص حقيقي|اتكلم مع|أتكلم مع|احكي مع|أحكي مع|ابغى اتكلم|أريد التحدث|عايز اتكلم)/iu;

const COMPLAINT_RE =
  /(complaint|complain|angry|unacceptable|disappointed|scam|fraud|terrible|bad service|شكوى|أشكي|اشتكي|غير مقبول|محتال|نصب|احتيال|زفت|سيء|سيئة|تعبان|زعلان)/iu;

const NEGOTIATION_RE =
  /(discount|negotiat|cheaper|best price|lower the price|reduce the price|can you do better|خصم|تفاوض|أرخص|ارخص|اقل سعر|أقل سعر|تخفيض|نزل السعر|تنزل|تقدر تنزل|ممكن تخفض)/iu;

const LEGAL_RE =
  /(legal|lawyer|mortgage|bank loan|finance|visa|residency|title deed|قانوني|محامي|رهن|تمويل|بنك|فيزا|تأشيرة|اقامة|إقامة|صك|ملكية)/iu;

const SPAM_RE =
  /^(test|testing|asdf|qwerty|hello test|تجربة|اختبار|تست|\.+|؟+|\?+)$/iu;

const OUT_OF_SCOPE_RE =
  /(stock|crypto|bitcoin|forex|weather|restaurant|job|hiring|visa lottery|أسهم|عملات|بيتكوين|طقس|مطعم|وظيفة|توظيف)/iu;

const VIEWING_RE =
  /(viewing|view|visit|see the (apartment|villa|property)|appointment|معاينة|أشوف|اشوف|زيارة|موعد|نبغي نشوف|أبي أشوف)/iu;

const PRICE_RE =
  /(price|how much|cost|rate|what.*(price|cost)|سعر|بكم|كم سعر|كم ايجار|كم إيجار|كم تكلفة|قديش)/iu;

const AVAILABILITY_RE =
  /(available|availability|still there|vacant|متاح|متوفر|موجود|فاضي|شاغر|لسه موجود|هل.*متاح)/iu;

const FAQ_RE =
  /(commission|deposit|documents|paperwork|opening hours|payment plan|instal?lments|fees|policy|عموله|تأمين|تامين|وثائق|أوراق|اوراق|ساعات العمل|دوام|خطة سداد|دفعات|رسوم|سياسه|شروط)/iu;

const PROPERTY_RE =
  /(apartment|flat|villa|townhouse|studio|office|penthouse|bedroom|property|listing|real estate|شقة|شقه|فيلا|تاون هاوس|ستوديو|مكتب|غرفة|غرف|عقار|عقارات|عرض)/iu;

const POSITIVE_RE = /(thanks|thank you|great|perfect|good|awesome|شكرا|شكرًا|ممتاز|جميل|رائع|تمام)/iu;
const NEGATIVE_RE = /(bad|late|slow|problem|issue|not happy|disappointed|سيء|سيئة|متأخر|مشكلة|زعلان|مو راضي)/iu;

export interface AreaAliasEntry {
  alias: string;
  canonicalName: string;
}

/** Arabic vs Latin script (mixed when both are materially present). */
export function detectScript(text: string): DetectedScript {
  const letters = text.match(/[\p{L}]/gu) ?? [];
  if (letters.length === 0) return 'latin';
  const arabic = letters.filter((letter) => ARABIC_LETTERS.test(letter)).length;
  const latin = letters.filter((letter) => LATIN_LETTER.test(letter)).length;
  if (arabic > 0 && latin > 0) {
    const minority = Math.min(arabic, latin) / letters.length;
    return minority >= 0.2 ? 'mixed' : arabic > latin ? 'arabic' : 'latin';
  }
  return arabic > 0 ? 'arabic' : 'latin';
}

export function detectLanguage(text: string, tenantLanguages: string[] = ['ar', 'en']): DetectedLanguage {
  const script = detectScript(text);
  if (script === 'mixed') return 'mixed';
  if (script === 'arabic') return 'ar';
  const lower = text.toLowerCase();
  if (ARABIZI_MARKERS.filter((marker) => lower.includes(marker)).length >= 2) return 'arabizi';
  const frenchHits = FRENCH_MARKERS.filter((marker) => lower.includes(marker)).length;
  if (frenchHits >= 1 && (tenantLanguages.includes('fr') || /[àâçéèêëîïôûùüÿœ]/u.test(lower))) {
    return 'fr';
  }
  return 'en';
}

function arabicWord(word: string): string {
  const letters = '\u0621-\u064A';
  return `(?<![${letters}])${word}(?![${letters}])`;
}

/** Bedroom count from English/Arabic/Arabizi text. Studio = 0. */
export function parseBedrooms(rawText: string): { bedrooms: number; exact: boolean } | null {
  const text = normalizeArabic(toAsciiDigits(rawText));
  if (/\bstudios?\b/i.test(text)) return { bedrooms: 0, exact: true };
  if (new RegExp(arabicWord('ستوديو|استوديو'), 'u').test(text)) return { bedrooms: 0, exact: true };
  const latin = text.match(/(\d+)\s*(\+)?\s*(?:br|bdr|bed|beds|bedroom|bedrooms)\b/i);
  if (latin?.[1]) {
    return { bedrooms: Number(latin[1]), exact: latin[2] !== '+' };
  }
  const arabic = text.match(/(\d+)\s*(\+)?\s*(?:غرف|غرفه|غرفة|غرف نوم)/u);
  if (arabic?.[1]) return { bedrooms: Number(arabic[1]), exact: arabic[2] !== '+' };

  const words: Array<[RegExp, number]> = [
    [new RegExp(arabicWord('غرفه واحده|غرفة واحدة'), 'u'), 1],
    [new RegExp(arabicWord('غرفتين|غرفتان'), 'u'), 2],
    [new RegExp(arabicWord('ثلاث غرف|ثلاثه غرف|ثلاثة غرف'), 'u'), 3],
    [new RegExp(arabicWord('اربع غرف|اربعه غرف|أربع غرف'), 'u'), 4],
    [new RegExp(arabicWord('خمس غرف|خمسه غرف|خمسة غرف'), 'u'), 5],
    [new RegExp(arabicWord('ست غرف|سته غرف|ستة غرف'), 'u'), 6],
    [new RegExp(arabicWord('سبع غرف|سبعه غرف|سبعة غرف'), 'u'), 7],
    [new RegExp(arabicWord('ثمان غرف|ثمانيه غرف|ثمانية غرف'), 'u'), 8],
  ];
  for (const [pattern, value] of words) {
    if (pattern.test(text)) return { bedrooms: value, exact: true };
  }
  return null;
}

export function detectPurpose(text: string): 'buy' | 'rent' | null {
  const normalized = normalizeArabic(text);
  if (/(rent|rental|lease|for rent|ايجار|إيجار|للايجار|للإيجار|استئجار|أستأجر)/iu.test(normalized)) {
    return 'rent';
  }
  if (/(buy|purchase|for sale|sale|شراء|للبيع|أشتري|اشتري|ابيع)/iu.test(normalized)) {
    return 'buy';
  }
  return null;
}

export function detectPropertyType(text: string): string | null {
  const normalized = normalizeArabic(text);
  const types: Array<[RegExp, string]> = [
    [/(studio|ستوديو|استوديو)/iu, 'studio'],
    [/(townhouse|town house|تاون هاوس)/iu, 'townhouse'],
    [/(apartment|flat|شقة|شقه)/iu, 'apartment'],
    [/(villa|فيلا)/iu, 'villa'],
    [/(office|مكتب)/iu, 'office'],
    [/(penthouse|بنتهاوس)/iu, 'penthouse'],
  ];
  for (const [pattern, value] of types) if (pattern.test(normalized)) return value;
  return null;
}

export function extractBudget(text: string): { budgetMin: number | null; budgetMax: number | null } {
  const value = parsePrice(text);
  if (value === null) return { budgetMin: null, budgetMax: null };
  // A single stated budget is a ceiling ("around 2M" = do not exceed it).
  return { budgetMin: null, budgetMax: value };
}

/** Normalize a phone number for own-number comparison. */
export function normalizePhone(value: string | null | undefined): string {
  return toAsciiDigits(value ?? '').replace(/[^\d]/g, '');
}

export function isOptOut(text: string, words: string[]): boolean {
  const normalized = ` ${normalizeArabic(text)} `;
  for (const word of words) {
    const normalizedWord = normalizeArabic(word);
    if (!normalizedWord) continue;
    if (
      new RegExp(
        `(^|[^\\p{L}\\p{N}])${escapeRegExp(normalizedWord)}([^\\p{L}\\p{N}]|$)`,
        'iu',
      ).test(normalized)
    ) {
      return true;
    }
  }
  return false;
}

export function detectHumanRequest(text: string): boolean {
  return HUMAN_RE.test(normalizeArabic(text));
}

export function detectComplaint(text: string): boolean {
  return COMPLAINT_RE.test(normalizeArabic(text));
}

export function detectNegotiation(text: string): boolean {
  return NEGOTIATION_RE.test(normalizeArabic(text));
}

export function detectLegalTopic(text: string): boolean {
  return LEGAL_RE.test(normalizeArabic(text));
}

export function detectSpam(text: string): boolean {
  return SPAM_RE.test(text.trim());
}

export function detectSentiment(text: string): ReplySentiment {
  const normalized = normalizeArabic(text);
  if (COMPLAINT_RE.test(normalized) || /(غاضب|زعلان|سيء جدا| unacceptable)/iu.test(normalized)) {
    return 'angry';
  }
  if (NEGATIVE_RE.test(normalized)) return 'negative';
  if (POSITIVE_RE.test(normalized)) return 'positive';
  return 'neutral';
}

export function detectIntent(text: string): ReplyIntent {
  const normalized = normalizeArabic(text);
  if (detectSpam(text)) return 'spam';
  if (detectHumanRequest(normalized)) return 'human_request';
  if (detectComplaint(normalized)) return 'complaint';
  if (detectNegotiation(normalized)) return 'negotiation';
  if (detectLegalTopic(normalized)) return 'out_of_scope';
  if (OUT_OF_SCOPE_RE.test(normalized) && !PROPERTY_RE.test(normalized)) return 'out_of_scope';
  const isGreeting = GREETING_RE.test(text) && text.trim().split(/\s+/).length <= 5;
  if (isGreeting && !PROPERTY_RE.test(normalized) && !PRICE_RE.test(normalized)) return 'greeting';
  if (VIEWING_RE.test(normalized)) return 'viewing_request';
  if (PRICE_RE.test(normalized)) return 'price_question';
  if (AVAILABILITY_RE.test(normalized)) return 'availability';
  if (FAQ_RE.test(normalized)) return 'faq_policy';
  if (PROPERTY_RE.test(normalized)) return 'property_inquiry';
  return 'property_inquiry';
}

export function resolveArea(
  text: string,
  aliases: AreaAliasEntry[],
  knownAreas: string[] = [],
): string | null {
  const normalizedText = ` ${normalizeArabic(text)} `;
  const candidates = [
    ...aliases.map((entry) => ({ needle: entry.alias, canonical: entry.canonicalName })),
    ...knownAreas.map((area) => ({ needle: area, canonical: area })),
  ]
    .map((entry) => ({ ...entry, normalized: normalizeArabic(entry.needle) }))
    .filter((entry) => entry.normalized.length > 1)
    .sort((a, b) => b.normalized.length - a.normalized.length);
  for (const candidate of candidates) {
    if (normalizedText.includes(candidate.normalized)) return candidate.canonical;
  }
  return null;
}

export interface HeuristicAnalysis {
  language: DetectedLanguage;
  script: DetectedScript;
  intent: ReplyIntent;
  sentiment: ReplySentiment;
  entities: ConversationEntities;
  wantsHuman: boolean;
  isComplaint: boolean;
  negotiation: boolean;
  legalTopic: boolean;
  unclear: boolean;
}

/** Best-effort analysis with no model. Never throws. */
export function analyzeText(
  text: string,
  aliases: AreaAliasEntry[] = [],
  knownAreas: string[] = [],
  tenantLanguages: string[] = ['ar', 'en'],
): HeuristicAnalysis {
  const script = detectScript(text);
  const language = detectLanguage(text, tenantLanguages);
  const intent = detectIntent(text);
  const bedrooms = parseBedrooms(text);
  const budget = extractBudget(text);
  const purpose = detectPurpose(text);
  const propertyType = detectPropertyType(text);
  const area = resolveArea(text, aliases, knownAreas);
  const entities: ConversationEntities = {};
  if (purpose) entities.purpose = purpose;
  if (budget.budgetMin !== null) entities.budgetMin = budget.budgetMin;
  if (budget.budgetMax !== null) entities.budgetMax = budget.budgetMax;
  if (budget.budgetMax !== null) entities.currency = 'AED';
  if (bedrooms) {
    entities.bedrooms = bedrooms.bedrooms;
    entities.bedroomsExact = bedrooms.exact;
  }
  if (area) entities.area = area;
  if (propertyType) entities.propertyType = propertyType;

  const normalized = normalizeArabic(text);
  const hasSignal =
    Boolean(purpose || bedrooms || area || propertyType || budget.budgetMax) ||
    PROPERTY_RE.test(normalized) ||
    PRICE_RE.test(normalized) ||
    AVAILABILITY_RE.test(normalized) ||
    VIEWING_RE.test(normalized) ||
    FAQ_RE.test(normalized);
  const unclear = !hasSignal && !GREETING_RE.test(text) && text.trim().length < 40;

  return {
    language,
    script,
    intent,
    sentiment: detectSentiment(text),
    entities,
    wantsHuman: detectHumanRequest(normalized),
    isComplaint: detectComplaint(normalized),
    negotiation: detectNegotiation(normalized),
    legalTopic: detectLegalTopic(normalized),
    unclear,
  };
}

/** Convert heuristic analysis into the validated understanding shape. */
export function heuristicUnderstanding(
  text: string,
  aliases: AreaAliasEntry[] = [],
  knownAreas: string[] = [],
  tenantLanguages: string[] = ['ar', 'en'],
  previousSummary = '',
): ValidatedUnderstanding {
  const analysis = analyzeText(text, aliases, knownAreas, tenantLanguages);
  return {
    language: analysis.language,
    script: analysis.script,
    intent: analysis.intent,
    sentiment: analysis.sentiment,
    entities: {
      purpose: analysis.entities.purpose ?? null,
      budgetMin: analysis.entities.budgetMin ?? null,
      budgetMax: analysis.entities.budgetMax ?? null,
      currency: analysis.entities.currency ?? null,
      bedrooms: analysis.entities.bedrooms ?? null,
      bedroomsExact: analysis.entities.bedroomsExact ?? true,
      area: analysis.entities.area ?? null,
      propertyType: analysis.entities.propertyType ?? null,
    },
    summary: buildRollingSummary(previousSummary, text),
    wantsHuman: analysis.wantsHuman,
    isComplaint: analysis.isComplaint,
    negotiation: analysis.negotiation,
    legalTopic: analysis.legalTopic,
    unclear: analysis.unclear,
  };
}

/** Deterministic short summary when the model did not provide a usable one. */
export function buildRollingSummary(previous: string, turnText: string, maxChars = 600): string {
  const clean = turnText.replace(/\s+/gu, ' ').trim().slice(0, 220);
  const combined = [previous.trim(), clean ? `Customer: ${clean}` : ''].filter(Boolean).join(' | ');
  return combined.length > maxChars ? combined.slice(combined.length - maxChars) : combined;
}

/** Merge entities: new non-null values win, previous values survive gaps. */
export type EntityPatch = {
  [K in keyof ConversationEntities]?: ConversationEntities[K] | null;
};

export function mergeEntities(
  previous: ConversationEntities | undefined,
  next: EntityPatch | undefined,
): ConversationEntities {
  const merged: ConversationEntities = { ...(previous ?? {}) };
  for (const [key, value] of Object.entries(next ?? {})) {
    if (value !== null && value !== undefined && value !== '') {
      merged[key] = value;
    }
  }
  return merged;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
