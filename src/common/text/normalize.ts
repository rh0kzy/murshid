/**
 * Arabic/English text normalization for search, fully unit tested.
 *
 * Applied before area alias lookups and before number/price parsing. Real
 * embedding text is NOT normalized (the model sees original text) —
 * normalization is for matching logic.
 */

const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_LETTER = '\u0621-\u064A';

/** Arabic-Indic (٠-٩) and Persian (۰-۹) digits → ASCII. */
export function toAsciiDigits(text: string): string {
  let out = '';
  for (const char of text) {
    const arabic = ARABIC_INDIC_DIGITS.indexOf(char);
    if (arabic >= 0) {
      out += String(arabic);
      continue;
    }
    const persian = PERSIAN_DIGITS.indexOf(char);
    if (persian >= 0) {
      out += String(persian);
      continue;
    }
    out += char;
  }
  return out;
}

/** Arabic diacritics (tashkeel, U+064B–U+0652), superscript alef and tatweel. */
const DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;

/** Alef variants → bare alef; yaa/alef maqsura and ta marbuta unify. */
const ALEF_VARIANTS = /[أإآٱ]/g;

/** Collapse all whitespace runs to single spaces and trim. */
export function cleanupWhitespace(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/** Full Arabic normalization for matching. Order matters. */
export function normalizeArabic(text: string): string {
  return cleanupWhitespace(
    toAsciiDigits(text)
      .replace(DIACRITICS, '')
      .replace(ALEF_VARIANTS, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .toLowerCase(),
  );
}

/**
 * JS `\b` is ASCII-only: Arabic letters are non-word chars for it, so word
 * boundaries around Arabic words must be hand-built with lookarounds.
 */
function arabicWord(word: string): string {
  return `(?<![${ARABIC_LETTER}])${word}(?![${ARABIC_LETTER}])`;
}

/**
 * Price parsing from user text ("2 million", "2M", "مليونين", "٢ مليون",
 * "1.5m", "50 لف", "نص مليون"). Returns AED value or null when no price-like
 * expression is found.
 */
export function parsePrice(rawText: string): number | null {
  const text = normalizeArabic(rawText);

  // Compound word forms first: مليونين (dual), مليون ونص/نصف, نص مليون.
  if (new RegExp(arabicWord('مليونين')).test(text)) return 2_000_000;
  if (new RegExp(`${arabicWord('مليون')}\\s*(?:و\\s*)?(?:نص|نصف)`).test(text)) return 1_500_000;
  if (new RegExp(`${arabicWord('نص|نصف')}\\s*${arabicWord('مليون')}`).test(text)) return 500_000;

  const units: Array<{ word: string; multiplier: number }> = [
    { word: 'million|مليون|m', multiplier: 1_000_000 },
    { word: 'thousand|k|الف|الاف|لف', multiplier: 1_000 },
  ];
  for (const unit of units) {
    // numeral + unit: "2 million", "٢ مليون", "1.5m", "50 لف"
    const match = text.match(
      new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(?:${unit.word})(?![${ARABIC_LETTER}a-z])`, 'u'),
    );
    if (match?.[1]) {
      const value = Number(match[1].replace(',', '.'));
      if (Number.isFinite(value)) return Math.round(value * unit.multiplier);
    }
  }

  // Bare large numbers: "1,200,000" or "1200000".
  const grouped = text.match(/\b(\d{1,3}(?:,\d{3})+|\d{5,})\b/);
  if (grouped?.[1]) {
    const value = Number(grouped[1].replace(/,/g, ''));
    if (Number.isFinite(value) && value >= 1_000) return value;
  }

  // Bare Arabic word forms without numerals: "مليون" alone.
  if (new RegExp(arabicWord('مليون')).test(text)) return 1_000_000;
  if (new RegExp(arabicWord('الف|الاف|لف')).test(text)) return 1_000;

  return null;
}
