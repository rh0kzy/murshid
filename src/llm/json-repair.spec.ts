import { repairTruncatedJson } from './json-repair';

describe('repairTruncatedJson', () => {
  it('closes a string and object cut by the output limit', () => {
    const raw = '{"language":"ar","intent":"price_question","summary":"customer asks about';
    const repaired = repairTruncatedJson(raw);
    expect(repaired).not.toBeNull();
    expect(JSON.parse(repaired ?? '')).toMatchObject({
      language: 'ar',
      intent: 'price_question',
    });
  });

  it('closes nested arrays/objects and a dangling key', () => {
    const raw = '{"entities":{"bedrooms":2,"area":"Dubai Marina"},"wantsHuman":false,"unclear":';
    const repaired = repairTruncatedJson(raw);
    expect(repaired).not.toBeNull();
    expect(() => JSON.parse(repaired ?? '')).not.toThrow();
  });

  it('drops a trailing comma before closing', () => {
    const repaired = repairTruncatedJson('{"reply":"hello",');
    expect(repaired).not.toBeNull();
    expect(JSON.parse(repaired ?? '')).toEqual({ reply: 'hello' });
  });

  it('returns null when there is no object or the text is not JSON-like', () => {
    expect(repairTruncatedJson('plain text only')).toBeNull();
    expect(repairTruncatedJson('{"unterminated": }')).toBeNull();
  });
});
