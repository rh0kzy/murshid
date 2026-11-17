/**
 * PII-safe helpers for logging. Phone numbers are personal data; logs must
 * never contain full numbers (constraint: country code + last 2 digits max).
 */

/** "+971501234567" → "+971••••••67". Keeps country code and last 2 digits. */
export function maskPhoneNumber(phone: string | undefined | null): string {
  if (!phone) return 'unknown';
  const trimmed = phone.trim();
  if (trimmed.length <= 4) return '••••';
  const countryCodeMatch = trimmed.match(/^(\+\d{1,3})/);
  const countryCode = countryCodeMatch?.[1] ?? '';
  const tail = trimmed.slice(-2);
  const hidden = Math.max(trimmed.length - countryCode.length - 2, 0);
  return `${countryCode}${'•'.repeat(hidden)}${tail}`;
}

/** Message-level identifiers are not personal data; keep them for tracing. */
export function safeMessageRef(providerMessageId: string | undefined): string {
  return providerMessageId ? providerMessageId.slice(-12) : 'unknown';
}
