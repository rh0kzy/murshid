import { detectLanguageTemporarily } from './language-detection.step';

describe('TEMPORARY language detection', () => {
  it('detects Arabic when the text is mostly Arabic script', () => {
    expect(detectLanguageTemporarily('مرحبا، عندكم شقق للبيع في دبي مارينا؟')).toBe('ar');
  });

  it('detects English for Latin text', () => {
    expect(detectLanguageTemporarily('Hi, do you have apartments for sale in Dubai Marina?')).toBe('en');
  });

  it('falls back to English for mixed Gulf messages', () => {
    // 2 Arabic letters out of many Latin ones.
    expect(detectLanguageTemporarily('Hi, salam, do you have 2BR available?')).toBe('en');
  });

  it('detects Arabic for mixed text where Arabic dominates', () => {
    expect(detectLanguageTemporarily('مرحبا hi, هل الشقة متاحة؟')).toBe('ar');
  });

  it('falls back to English when there are no letters', () => {
    expect(detectLanguageTemporarily('12345 ?!')).toBe('en');
  });
});
