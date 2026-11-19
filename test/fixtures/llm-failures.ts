/**
 * Sanitized fixtures derived from real captured Gemini responses (demo tenant,
 * 2026-11-19). Phone numbers were masked before writing; no customer data is
 * stored here. Keep them realistic: tests must fail for the right reason.
 */

const ARABIC_REPLY =
  'أهلاً بك في Cedar & Crest Realty. تتوفر لدينا شقة غرفتين في مارينا جيت 2 بسعر 3,200,000 درهم إماراتي.';

/** Exact failure shape: a complete JSON object, but the key is "response". */
export const CAPTURED_SCHEMA_MISMATCH = JSON.stringify({ response: ARABIC_REPLY });

/** The same payload cut by an output token limit (no closing quote/brace). */
export const CAPTURED_STYLE_TRUNCATED_JSON = `{"reply": "${ARABIC_REPLY.slice(0, 60)}`;

/** The same payload wrapped in a markdown fence. */
export const CAPTURED_STYLE_FENCED_JSON = `\`\`\`json\n${JSON.stringify({
  reply: ARABIC_REPLY,
  grounded: true,
})}\n\`\`\``;

/** Prose before the JSON object. */
export const CAPTURED_STYLE_PROSE_BEFORE_JSON = `Here is the reply you asked for:\n${JSON.stringify(
  { reply: ARABIC_REPLY, grounded: true },
)}`;

export const CAPTURED_STYLE_UNKNOWN_JSON = JSON.stringify({ response_text: ARABIC_REPLY });

export const EMPTY_BODY = '';

/** Gemini/OpenAI-compatible 429 envelope (shape documented by the provider). */
export const RATE_LIMIT_429_BODY = JSON.stringify({
  error: {
    code: 429,
    message: 'Resource has been exhausted (e.g. check quota).',
    status: 'RESOURCE_EXHAUSTED',
  },
});

/** 503 envelope observed live during the diagnostic runs. */
export const UNAVAILABLE_503_BODY = JSON.stringify({
  error: {
    code: 503,
    message: 'This model is currently experiencing high demand.',
    status: 'UNAVAILABLE',
  },
});

export const CAPTURED_REPLY_TEXT = ARABIC_REPLY;
