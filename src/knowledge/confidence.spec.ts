import { DEFAULT_RETRIEVAL_THRESHOLDS, resolveThresholds } from './retrieval.constants';
import { scoreConfidence, topGap } from './confidence';
import type { ListingHit, FaqHit } from './retrieval.types';

const T = DEFAULT_RETRIEVAL_THRESHOLDS;

function listingHit(score: number): ListingHit {
  return {
    kind: 'listing',
    listingId: 'l1',
    reference: 'R1',
    title: 't',
    score,
    listing: {
      purpose: 'sale',
      price: '1',
      currency: 'AED',
      area: 'a',
      bedrooms: null,
      sizeSqft: 1,
      status: 'active',
      paymentPlanNotes: null,
      portalUrl: null,
    },
  };
}

describe('scoreConfidence', () => {
  it('high when top score >= high threshold', () => {
    expect(scoreConfidence(0.85, 0.01, T)).toBe('high');
    expect(scoreConfidence(T.high, null, T)).toBe('high');
  });

  it('medium when top >= low and the gap is a clear winner', () => {
    expect(scoreConfidence(0.6, 0.15, T)).toBe('medium');
  });

  it('medium when there is a single strong result (infinite lead)', () => {
    expect(scoreConfidence(0.6, null, T)).toBe('medium');
  });

  it('low when below the low threshold', () => {
    expect(scoreConfidence(0.3, 0.2, T)).toBe('low');
  });

  it('low when the top-2 tie (gap below gapMin)', () => {
    expect(scoreConfidence(0.6, 0.01, T)).toBe('low');
  });

  it('low with no results', () => {
    expect(scoreConfidence(null, null, T)).toBe('low');
  });
});

describe('topGap', () => {
  it('computes the lead of #1 over #2 across listing and faq hits', () => {
    const faq = { kind: 'faq', chunkId: 'f1', title: 't', language: 'en', content: 'c', score: 0.5 } as FaqHit;
    expect(topGap([listingHit(0.8), listingHit(0.6)], [])).toBe(0.2);
    expect(topGap([listingHit(0.45)], [faq])).toBe(0.05); // faq wins
    expect(topGap([listingHit(0.8)], [])).toBeNull();
    expect(topGap([], [])).toBeNull();
  });
});

describe('resolveThresholds (per-tenant override)', () => {
  it('returns defaults when config is missing', () => {
    expect(resolveThresholds(undefined)).toEqual(DEFAULT_RETRIEVAL_THRESHOLDS);
    expect(resolveThresholds(null)).toEqual(DEFAULT_RETRIEVAL_THRESHOLDS);
  });

  it('merges valid overrides', () => {
    expect(resolveThresholds({ high: 0.9, low: 0.7, gapMin: 0.1 })).toEqual({
      high: 0.9,
      low: 0.7,
      gapMin: 0.1,
    });
  });

  it('ignores invalid values (out of range, wrong type)', () => {
    expect(resolveThresholds({ high: 5 })).toEqual(DEFAULT_RETRIEVAL_THRESHOLDS);
    expect(resolveThresholds({ low: 'high' })).toEqual(DEFAULT_RETRIEVAL_THRESHOLDS);
  });
});
