import {
  analyzeText,
  buildRollingSummary,
  detectIntent,
  detectLanguage,
  detectPurpose,
  detectScript,
  detectSentiment,
  extractBudget,
  heuristicUnderstanding,
  isOptOut,
  mergeEntities,
  parseBedrooms,
  resolveArea,
} from './text-analysis';

describe('language and script detection', () => {
  it('detects Arabic script', () => {
    expect(detectScript('عندكم شقة للإيجار؟')).toBe('arabic');
    expect(detectLanguage('عندكم شقة للإيجار؟')).toBe('ar');
  });

  it('detects English', () => {
    expect(detectLanguage('Do you have a 2BR apartment in Dubai Marina?')).toBe('en');
  });

  it('detects French from vocabulary and accents', () => {
    expect(detectLanguage('Bonjour, avez-vous un appartement à louer ?', ['ar', 'en', 'fr'])).toBe(
      'fr',
    );
  });

  it('detects Arabizi from Latin-script Gulf markers', () => {
    expect(detectLanguage('3ndk sha2a fel marina? kam se3r?')).toBe('arabizi');
  });

  it('detects mixed Arabic + English', () => {
    expect(detectLanguage('Hi, عندكم شقة available في Dubai Marina?')).toBe('mixed');
  });

  it('does not treat a single Arabic word in an English sentence as mixed', () => {
    expect(detectLanguage('Hi, salam, do you have 2BR available in Dubai Marina?')).toBe('en');
  });
});

describe('intent routing', () => {
  it.each([
    ['مرحبا', 'greeting'],
    ['Hello there', 'greeting'],
    ['كم سعر الشقة في دبي مارينا؟', 'price_question'],
    ['How much is the villa?', 'price_question'],
    ['Is the 2BR still available?', 'availability'],
    ['هل الشقة متاحة؟', 'availability'],
    ['Can I book a viewing on Friday?', 'viewing_request'],
    ['أبغى أشوف الشقة', 'viewing_request'],
    ['What is the commission?', 'faq_policy'],
    ['كم العمولة؟', 'faq_policy'],
    ['I want to talk to a human agent', 'human_request'],
    ['أريد التحدث مع مستشار', 'human_request'],
    ['This is unacceptable, I want to complain', 'complaint'],
    ['Can you give me a discount?', 'negotiation'],
    ['ممكن تخفض السعر؟', 'negotiation'],
    ['Do you help with mortgage and visa?', 'out_of_scope'],
  ])('classifies %s as %s', (text, intent) => {
    expect(detectIntent(text)).toBe(intent);
  });

  it('recognizes spam probes', () => {
    expect(detectIntent('test')).toBe('spam');
    expect(detectIntent('????')).toBe('spam');
  });

  it('classifies crypto questions as out of scope', () => {
    expect(detectIntent('Do you have bitcoin investment advice?')).toBe('out_of_scope');
  });
});

describe('entity extraction', () => {
  it('parses bedrooms across scripts and formats', () => {
    expect(parseBedrooms('studio')).toEqual({ bedrooms: 0, exact: true });
    expect(parseBedrooms('2BR')).toEqual({ bedrooms: 2, exact: true });
    expect(parseBedrooms('3+ bedrooms')).toEqual({ bedrooms: 3, exact: false });
    expect(parseBedrooms('غرفتين')).toEqual({ bedrooms: 2, exact: true });
    expect(parseBedrooms('٣ غرف')).toEqual({ bedrooms: 3, exact: true });
  });

  it('extracts a stated budget as a ceiling', () => {
    expect(extractBudget('around 2 million AED')).toEqual({ budgetMin: null, budgetMax: 2_000_000 });
    expect(extractBudget('ميزانيتي مليونين')).toEqual({ budgetMin: null, budgetMax: 2_000_000 });
    expect(extractBudget('under 120k')).toEqual({ budgetMin: null, budgetMax: 120_000 });
    expect(extractBudget('no numbers here')).toEqual({ budgetMin: null, budgetMax: null });
  });

  it('detects buy vs rent in Arabic and English', () => {
    expect(detectPurpose('I want to rent a flat')).toBe('rent');
    expect(detectPurpose('أبحث عن شقة للإيجار')).toBe('rent');
    expect(detectPurpose('looking to buy a villa')).toBe('buy');
    expect(detectPurpose('أريد شراء شقة')).toBe('buy');
  });

  it('resolves tenant area aliases to the canonical name', () => {
    const aliases = [{ alias: 'مارينا', canonicalName: 'Dubai Marina' }];
    expect(resolveArea('شقة في المارينا', aliases, ['Dubai Marina'])).toBe('Dubai Marina');
    expect(resolveArea('apartment in JVC', [], ['Jumeirah Village Circle'])).toBe(null);
    expect(
      resolveArea('apartment in JVC', [{ alias: 'JVC', canonicalName: 'Jumeirah Village Circle' }]),
    ).toBe('Jumeirah Village Circle');
  });
});

describe('opt-out and sentiment', () => {
  const words = ['stop', 'unsubscribe', 'ايقاف', 'الغاء'];

  it('matches opt-out words as whole words only', () => {
    expect(isOptOut('STOP', words)).toBe(true);
    expect(isOptOut('please unsubscribe me', words)).toBe(true);
    expect(isOptOut('ايقاف', words)).toBe(true);
    expect(isOptOut('إلغاء', words)).toBe(true);
    expect(isOptOut('nonstop service', words)).toBe(false);
  });

  it('detects positive, negative and angry sentiment', () => {
    expect(detectSentiment('thanks, perfect')).toBe('positive');
    expect(detectSentiment('the service was slow')).toBe('negative');
    expect(detectSentiment('this is unacceptable, I am angry')).toBe('angry');
  });
});

describe('deterministic fallback understanding', () => {
  it('extracts entities and a factual summary', () => {
    const result = heuristicUnderstanding(
      'Hi, I want to rent a 2BR apartment in Dubai Marina under 120k',
      [{ alias: 'marina', canonicalName: 'Dubai Marina' }],
      [],
      ['ar', 'en'],
      'Customer asked about Dubai.',
    );
    expect(result.language).toBe('en');
    expect(result.entities).toMatchObject({
      purpose: 'rent',
      bedrooms: 2,
      budgetMax: 120_000,
      area: 'Dubai Marina',
      propertyType: 'apartment',
    });
    expect(result.summary).toContain('Customer asked about Dubai.');
    expect(analyzeText('مرحبا').intent).toBe('greeting');
  });

  it('marks vague short messages as unclear', () => {
    expect(heuristicUnderstanding('ok').unclear).toBe(true);
    expect(heuristicUnderstanding('I need a 2BR in Marina').unclear).toBe(false);
  });

  it('builds a bounded rolling summary and merges entities', () => {
    const summary = buildRollingSummary('previous', 'x'.repeat(400));
    expect(summary.length).toBeLessThanOrEqual(600);
    expect(mergeEntities({ bedrooms: 2, area: 'Marina' }, { bedrooms: 3, area: null })).toEqual({
      bedrooms: 3,
      area: 'Marina',
    });
  });
});
