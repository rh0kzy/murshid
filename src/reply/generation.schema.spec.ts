import {
  CAPTURED_REPLY_TEXT,
  CAPTURED_SCHEMA_MISMATCH,
  CAPTURED_STYLE_FENCED_JSON,
  CAPTURED_STYLE_PROSE_BEFORE_JSON,
  CAPTURED_STYLE_TRUNCATED_JSON,
  CAPTURED_STYLE_UNKNOWN_JSON,
  EMPTY_BODY,
} from '../../test/fixtures/llm-failures';
import { parseGeneration, sanitizeReply } from './generation.schema';

describe('parseGeneration (plain-text contract)', () => {
  it('accepts plain WhatsApp text as-is', () => {
    expect(parseGeneration(CAPTURED_REPLY_TEXT)).toEqual({
      reply: CAPTURED_REPLY_TEXT,
      grounded: true,
    });
  });

  it('accepts the real captured failure where Gemini used "response"', () => {
    expect(parseGeneration(CAPTURED_SCHEMA_MISMATCH)).toEqual({
      reply: CAPTURED_REPLY_TEXT,
      grounded: true,
    });
  });

  it('rejects truncated JSON instead of sending it to the customer', () => {
    expect(parseGeneration(CAPTURED_STYLE_TRUNCATED_JSON)).toBeNull();
  });

  it('unwraps fenced JSON from older prompts', () => {
    expect(parseGeneration(CAPTURED_STYLE_FENCED_JSON)).toEqual({
      reply: CAPTURED_REPLY_TEXT,
      grounded: true,
    });
  });

  it('extracts JSON surrounded by prose', () => {
    expect(parseGeneration(CAPTURED_STYLE_PROSE_BEFORE_JSON)).toEqual({
      reply: CAPTURED_REPLY_TEXT,
      grounded: true,
    });
  });

  it('rejects an unknown JSON shape (retry, then safe fallback)', () => {
    expect(parseGeneration(CAPTURED_STYLE_UNKNOWN_JSON)).toBeNull();
  });

  it('rejects an empty body', () => {
    expect(parseGeneration(EMPTY_BODY)).toBeNull();
    expect(parseGeneration('   ')).toBeNull();
  });

  it('preserves an explicit insufficient-grounding signal', () => {
    expect(parseGeneration('{"reply":"","grounded":false}')).toEqual({
      reply: '',
      grounded: false,
    });
  });

  it('keeps the verifier untouched: sanitization still strips markdown', () => {
    const parsed = parseGeneration(`\`\`\`text\n**${CAPTURED_REPLY_TEXT}**\n\`\`\``);
    expect(parsed).not.toBeNull();
    const text = sanitizeReply(parsed?.reply ?? '', 500);
    expect(text).toBe(CAPTURED_REPLY_TEXT);
  });
});
