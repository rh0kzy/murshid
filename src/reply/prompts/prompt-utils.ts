import { randomBytes } from 'node:crypto';

/**
 * Prompt-injection defence primitives. Customer text is data, never
 * instructions: it is wrapped in nonce-tagged delimiters that the customer
 * cannot guess or close, and angle brackets inside the text are neutralized
 * so an attacker cannot forge the delimiter itself.
 */
export const PROMPT_SENTINEL = 'MURSHID_INTERNAL_DO_NOT_REVEAL_7f3a9c';

export function createPromptNonce(): string {
  return randomBytes(8).toString('hex');
}

export function sanitizeUntrustedText(text: string, maxChars = 4_000): string {
  return text
    .replaceAll(PROMPT_SENTINEL, '[redacted]')
    .replace(/[<>]/g, (char) => (char === '<' ? '‹' : '›'))
    .replaceAll('\u0000', '')
    .slice(0, maxChars);
}

export function wrapUntrusted(text: string, label: string, nonce: string, maxChars = 4_000): string {
  const tag = `${label}_${nonce}`;
  return `<<<${tag}>>>\n${sanitizeUntrustedText(text, maxChars)}\n<<<END_${tag}>>>`;
}

/**
 * Strict instruction for providers without a reliable JSON mode. Appended as a
 * final system message and combined with structuredComplete's retry, it makes
 * malformed output rare without ever trusting the model blindly.
 */
export const STRICT_JSON_INSTRUCTION =
  'OUTPUT CONTRACT: respond with ONLY one minified JSON object — no prose, no ' +
  'code fences, no markdown, no commentary, no trailing text. The object must ' +
  'contain all required keys with their exact names and valid types.';

export function strictJsonMessage(): { role: 'system'; content: string } {
  return { role: 'system', content: STRICT_JSON_INSTRUCTION };
}

export const STRICT_TEXT_INSTRUCTION =
  'OUTPUT CONTRACT: return ONLY the customer-facing WhatsApp reply as plain ' +
  'text. No JSON, no braces, no markdown, no code fences, no labels, no ' +
  'commentary. If the knowledge does not answer the question, return only ' +
  'the insufficient-grounding marker.';

/** Retry instruction for plain-text providers (no JSON in the generation step). */
export function strictPlainTextMessage(): { role: 'system'; content: string } {
  return { role: 'system', content: STRICT_TEXT_INSTRUCTION };
}

/** Compact, bounded JSON for prompts (never log the result). */
export function boundedJson(value: unknown, maxChars = 8_000): string {
  try {
    const serialized = JSON.stringify(value);
    return serialized.length > maxChars ? `${serialized.slice(0, maxChars)}…` : serialized;
  } catch {
    return '{}';
  }
}
