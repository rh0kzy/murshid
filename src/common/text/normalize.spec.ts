import {
  cleanupWhitespace,
  normalizeArabic,
  parsePrice,
  toAsciiDigits,
} from './normalize';

describe('toAsciiDigits', () => {
  it('converts Arabic-Indic digits', () => {
    expect(toAsciiDigits('٢ مليون')).toBe('2 مليون');
    expect(toAsciiDigits('سعر ٣٥٠')).toBe('سعر 350');
  });

  it('converts Persian digits', () => {
    expect(toAsciiDigits('۱.۵m')).toBe('1.5m');
  });

  it('leaves ASCII digits untouched', () => {
    expect(toAsciiDigits('price 2M')).toBe('price 2M');
  });
});

describe('normalizeArabic', () => {
  it('strips diacritics and tatweel', () => {
    expect(normalizeArabic('مُرْحَبًا')).toBe('مرحبا');
    expect(normalizeArabic('دبـي')).toBe('دبي');
  });

  it('unifies alef variants', () => {
    expect(normalizeArabic('أإآٱا')).toBe('ااااا');
  });

  it('unifies yaa/alef maqsura and ta marbuta', () => {
    expect(normalizeArabic('شقه')).toBe('شقه'); // ta marbuta → ha
    expect(normalizeArabic('مستشفى')).toBe('مستشفي');
  });

  it('collapses whitespace', () => {
    expect(cleanupWhitespace('  a \t b\n c  ')).toBe('a b c');
    expect(normalizeArabic('  مرحبًا   بكم ')).toBe('مرحبا بكم');
  });

  it('lowercases latin text', () => {
    expect(normalizeArabic('Dubai Marina')).toBe('dubai marina');
  });
});

describe('parsePrice', () => {
  it.each([
    ['2 million', 2_000_000],
    ['2M', 2_000_000],
    ['مليونين', 2_000_000],
    ['٢ مليون', 2_000_000],
    ['1.5m', 1_500_000],
    ['1,200,000', 1_200_000],
    ['budget is 3.5 million aed', 3_500_000],
    ['اريد شقة بـ 2 مليون درهم', 2_000_000],
    ['ميزانيتي مليون ونص', 1_500_000],
    ['نص مليون', 500_000],
    ['50 لف', 50_000],
    ['500k', 500_000],
    ['سعرها ٨٥٠ الف', 850_000],
  ])('parses %s → %d', (input, expected) => {
    expect(parsePrice(input)).toBe(expected);
  });

  it('returns null when there is no price expression', () => {
    expect(parsePrice('do you have apartments in marina?')).toBeNull();
    expect(parsePrice('مرحبا')).toBeNull();
    expect(parsePrice('2 bedrooms')).toBeNull();
  });

  it('normalizes Arabic digits and diacritics before parsing', () => {
    // ٢ with diacritics on مليون
    expect(parsePrice('٢ مُلْيُون')).toBe(2_000_000);
  });
});
