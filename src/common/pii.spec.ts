import { maskPhoneNumber, maskPhoneNumbersInText } from './pii';

describe('maskPhoneNumber', () => {
  it('keeps the country code and the last 2 digits', () => {
    expect(maskPhoneNumber('+971501234567')).toBe('+971•••••••67');
  });

  it('handles numbers without a + prefix', () => {
    expect(maskPhoneNumber('971501234567')).toBe('••••••••••67');
  });

  it('handles short numbers without crashing', () => {
    expect(maskPhoneNumber('1234')).toBe('••••');
    expect(maskPhoneNumber('12345')).toBe('•••45');
  });

  it('never leaks the full number', () => {
    const masked = maskPhoneNumber('+971501234567');
    expect(masked).not.toContain('1234567');
  });

  it('handles missing values', () => {
    expect(maskPhoneNumber(undefined)).toBe('unknown');
    expect(maskPhoneNumber('')).toBe('unknown');
  });
});

describe('maskPhoneNumbersInText', () => {
  it('masks international and local phone numbers inside provider output', () => {
    const raw =
      'Call +971 50 123 4567 or 0507654321. Ref HZN-1001 costs 3,200,000 AED.';
    const masked = maskPhoneNumbersInText(raw);
    expect(masked).not.toContain('1234567');
    expect(masked).not.toContain('7654321');
    expect(masked).toContain('HZN-1001');
    expect(masked).toContain('3,200,000 AED');
  });

  it('keeps JSON parseable after masking', () => {
    const raw = JSON.stringify({ text: 'whatsapp: +971501234567' });
    expect(() => JSON.parse(maskPhoneNumbersInText(raw))).not.toThrow();
  });
});
