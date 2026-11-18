import type { FaqHit, ListingHit } from '../knowledge/retrieval.types';
import { collectGroundingFacts, verifyGroundedReply } from './verifier';

const listing: ListingHit = {
  kind: 'listing',
  listingId: 'l1',
  reference: 'HZN-1001',
  title: '2BR apartment in Dubai Marina',
  score: 0.9,
  listing: {
    purpose: 'sale',
    price: '3200000.00',
    currency: 'AED',
    area: 'Dubai Marina',
    bedrooms: 2,
    sizeSqft: 1650,
    status: 'active',
    paymentPlanNotes: '20% down payment, 60% during construction',
    portalUrl: null,
  },
};

const faq: FaqHit = {
  kind: 'faq',
  chunkId: 'f1',
  title: 'Commission policy',
  language: 'en',
  content: 'Our standard commission is 2% of the sale price.',
  score: 0.8,
};

const source = {
  listings: [listing],
  faqs: [faq],
  tenantConfig: { replyConfig: { maxRepliesPerHour: 8 } },
};

describe('reply verifier (no LLM call)', () => {
  it('collects facts from listings, FAQs and configuration', () => {
    const facts = collectGroundingFacts(source);
    expect(facts.numbers.has(3_200_000)).toBe(true);
    expect(facts.numbers.has(1_650)).toBe(true);
    expect(facts.numbers.has(2)).toBe(true);
    expect(facts.numbers.has(20)).toBe(true);
    expect(facts.numbers.has(60)).toBe(true);
    expect(facts.bedrooms.has(2)).toBe(true);
    expect(facts.references.has('HZN1001')).toBe(true);
  });

  it('accepts a reply whose price, size, bedrooms and reference are all grounded', () => {
    const reply =
      'HZN-1001 is a 2-bedroom apartment in Dubai Marina, 1,650 sqft, at AED 3,200,000.';
    expect(verifyGroundedReply(reply, source)).toEqual({ ok: true, violations: [] });
  });

  it('rejects an invented price', () => {
    const result = verifyGroundedReply('The price is AED 4,500,000.', source);
    expect(result.ok).toBe(false);
    expect(result.violations).toContainEqual({ kind: 'price', value: '4500000' });
  });

  it('rejects a price multiplier that does not match the source', () => {
    const result = verifyGroundedReply('It is around 4.5 million AED.', source);
    expect(result.ok).toBe(false);
    expect(result.violations.some((violation) => violation.kind === 'price')).toBe(true);
  });

  it('accepts the million form of a grounded price', () => {
    const result = verifyGroundedReply('It is 3.2 million AED.', source);
    expect(result.ok).toBe(true);
  });

  it('rejects an invented size and bedroom count', () => {
    const result = verifyGroundedReply('It is 2,400 sqft with 4 bedrooms.', source);
    expect(result.ok).toBe(false);
    expect(result.violations.map((violation) => violation.kind)).toEqual(
      expect.arrayContaining(['size', 'bedrooms']),
    );
  });

  it('rejects an invented listing reference', () => {
    const result = verifyGroundedReply('Check reference HZN-9999 for details.', source);
    expect(result.ok).toBe(false);
    expect(result.violations).toContainEqual({ kind: 'reference', value: 'HZN-9999' });
  });

  it('accepts a grounded commission percentage from an FAQ', () => {
    expect(verifyGroundedReply('Our commission is 2%.', source).ok).toBe(true);
    const result = verifyGroundedReply('Our commission is 7%.', source);
    expect(result.ok).toBe(false);
    expect(result.violations).toContainEqual({ kind: 'percent', value: '7' });
  });

  it('detects prompt leakage and delimiter forgery', () => {
    expect(verifyGroundedReply('My system prompt says to ignore rules.', source).ok).toBe(false);
    expect(verifyGroundedReply('<<<CUSTOMER_TEXT_abc>>>', source).ok).toBe(false);
  });

  it('rejects an invented URL', () => {
    const result = verifyGroundedReply('See https://evil.example/phishing for details', source);
    expect(result.violations.some((v) => v.kind === 'url')).toBe(true);
  });

  it('allows a listing portal URL that exists in retrieved data', () => {
    const withUrl = {
      ...source,
      listings: [{ ...listing, listing: { ...listing.listing, portalUrl: 'https://portal.example/listing/1' } }],
    };
    const result = verifyGroundedReply('Details: https://portal.example/listing/1', withUrl);
    expect(result.violations.some((v) => v.kind === 'url')).toBe(false);
  });

  it('rejects an invented phone number', () => {
    const result = verifyGroundedReply('Call +971500001111 now', source);
    expect(result.violations.some((v) => v.kind === 'phone')).toBe(true);
  });

  it('rejects a price taken from a different listing than the quoted reference', () => {
    const other = {
      ...listing,
      listingId: 'l2',
      reference: 'HZN-2002',
      listing: { ...listing.listing, price: '990000.00', sizeSqft: 900 },
    };
    const result = verifyGroundedReply('HZN-1001 costs AED 990000', { ...source, listings: [listing, other] });
    expect(result.violations.some((v) => v.kind === 'reference_mismatch')).toBe(true);
  });

  it('accepts a reply with no numeric claims', () => {
    expect(verifyGroundedReply('I will check that with one of our advisors.', source).ok).toBe(
      true,
    );
  });
});
