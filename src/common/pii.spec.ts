import { maskPhoneNumber } from './pii';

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
