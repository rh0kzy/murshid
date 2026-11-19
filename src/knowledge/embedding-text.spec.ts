import { buildFaqEmbeddingText, buildListingEmbeddingText, contentHash } from './embedding-text';

const listing = {
  reference: 'HZN-1001',
  title: 'Marina Gate 2 — Sea View 2BR',
  propertyType: 'apartment',
  purpose: 'sale',
  price: '3200000.00',
  currency: 'AED',
  area: 'Dubai Marina',
  bedrooms: 2,
  sizeSqft: 1650,
  status: 'active',
  viewingAvailability: 'Daily 10:00–19:00',
  paymentPlanNotes: '10% down payment',
  description: 'Two-bedroom apartment in Marina Gate 2.',
  descriptionAr: 'شقة غرفتين في مارينا جيت 2',
  descriptionEn: 'Two-bedroom in Marina Gate 2',
};

describe('embedding text builder', () => {
  it('is deterministic: identical inputs → identical text', () => {
    expect(buildListingEmbeddingText(listing)).toBe(buildListingEmbeddingText(listing));
  });

  it('includes structured fields, bilingual descriptions and aliases', () => {
    const text = buildListingEmbeddingText(listing, ['دبي مارينا', 'المارينا']);
    expect(text).toContain('reference: HZN-1001');
    expect(text).toContain('price: 3200000.00 AED');
    expect(text).toContain('bedrooms: 2');
    expect(text).toContain('also: دبي مارينا, المارينا');
    expect(text).toContain('description_ar: شقة غرفتين');
    expect(text).toContain('description_en: Two-bedroom');
  });

  it('omits empty optional fields without placeholder noise', () => {
    const text = buildListingEmbeddingText({ ...listing, paymentPlanNotes: null });
    expect(text).not.toContain('payment plan: null');
    expect(text).not.toContain('payment plan: ');
  });

  it('embeds area aliases so alternate names hit the same text', () => {
    expect(buildListingEmbeddingText(listing, [])).not.toBe(
      buildListingEmbeddingText(listing, ['مرسى دبي']),
    );
  });

  it('faq text carries title and content', () => {
    const text = buildFaqEmbeddingText('Agency commission', 'Our commission is 2%...');
    expect(text).toContain('faq');
    expect(text).toContain('title: Agency commission');
    expect(text).toContain('content: Our commission is 2%...');
  });

  describe('content hash (skip-if-unchanged)', () => {
    it('is stable for identical content and changes with any field', () => {
      expect(contentHash('same')).toBe(contentHash('same'));
      expect(contentHash('same')).not.toBe(contentHash('different'));
      expect(contentHash(buildListingEmbeddingText(listing))).not.toBe(
        contentHash(buildListingEmbeddingText({ ...listing, price: '3000000.00' })),
      );
    });
  });

  describe('embedding model versioning', () => {
    it('includes the embedding model in the hash so a model switch forces re-embedding', () => {
      const text = buildListingEmbeddingText(listing);
      expect(contentHash(text, 'mistral-embed')).not.toBe(
        contentHash(text, 'mxbai-embed-large'),
      );
    });

    it('is stable for the same text and model', () => {
      const text = buildFaqEmbeddingText('Commission', '2%');
      expect(contentHash(text, 'mistral-embed')).toBe(contentHash(text, 'mistral-embed'));
    });

    it('does not collide with the legacy single-argument hash', () => {
      expect(contentHash('same', 'mistral-embed')).not.toBe(contentHash('same'));
    });
  });
});
