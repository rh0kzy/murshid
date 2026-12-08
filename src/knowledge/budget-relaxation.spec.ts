import { hasBudgetFilter, withoutBudgetFilters } from './knowledge.service';
import { hasCurrentTurnBudget, toRetrievalFilters } from '../reply/reply-engine.service';

describe('budget relaxation helpers', () => {
  it('detects price bounds in filters', () => {
    expect(hasBudgetFilter(undefined)).toBe(false);
    expect(hasBudgetFilter({})).toBe(false);
    expect(hasBudgetFilter({ area: 'Dubai Marina' })).toBe(false);
    expect(hasBudgetFilter({ priceMax: 2_000_000 })).toBe(true);
    expect(hasBudgetFilter({ priceMin: 500_000 })).toBe(true);
  });

  it('strips price bounds but keeps structural filters', () => {
    const filters = {
      purpose: 'sale' as const,
      priceMax: 2_000_000,
      bedrooms: 4,
      area: 'Jumeirah Village Circle',
      propertyType: 'villa',
    };
    expect(withoutBudgetFilters(filters)).toEqual({
      purpose: 'sale',
      bedrooms: 4,
      area: 'Jumeirah Village Circle',
      propertyType: 'villa',
    });
  });

  it('treats a budget stated in the current turn as a hard constraint', () => {
    expect(hasCurrentTurnBudget({ budgetMax: 2_000_000 })).toBe(true);
    expect(hasCurrentTurnBudget({ budgetMin: 500_000 })).toBe(true);
    expect(hasCurrentTurnBudget({ area: 'JVC', bedrooms: 4 })).toBe(false);
    expect(hasCurrentTurnBudget(undefined)).toBe(false);
    expect(hasCurrentTurnBudget({ budgetMax: Number.NaN })).toBe(false);
  });

  it('maps merged entities to filters (stale budget included, relaxation decided by caller)', () => {
    // Conversation memory: previous Marina search set budgetMax=2M; the current
    // Arabic turn asks about a JVC villa without mentioning a budget.
    const merged = toRetrievalFilters({
      area: 'JVC',
      purpose: 'buy',
      bedrooms: 4,
      propertyType: 'villa',
      budgetMax: 2_000_000,
    });
    expect(merged).toEqual({
      purpose: 'sale',
      priceMax: 2_000_000,
      bedrooms: 4,
      area: 'JVC',
      propertyType: 'villa',
    });
    // The engine relaxes only because the current turn stated no budget.
    expect(hasCurrentTurnBudget({ area: 'JVC', bedrooms: 4, propertyType: 'villa' })).toBe(false);
    expect(withoutBudgetFilters(merged).priceMax).toBeUndefined();
  });
});
