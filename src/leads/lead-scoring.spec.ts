import { computeLeadScore, isMeaningfulUpgrade, isShortTimeline, resolveScoringConfig } from './lead-scoring';

describe('lead scoring (deterministic, explainable)', () => {
  it('scores cold when little qualification data', () => {
    const r = computeLeadScore({ intent: 'buy' }, {});
    expect(r.score).toBe('cold');
    expect(r.reasons).toContain('intent:buy');
  });

  it('scores warm when key fields are present', () => {
    const r = computeLeadScore({ intent: 'buy', budgetMax: 2_000_000, area: 'Dubai Marina', bedrooms: 2 }, {});
    expect(r.score).toBe('warm');
    expect(r.reasons).toEqual(expect.arrayContaining(['intent:buy', 'budget_given', 'area:Dubai Marina', 'bedrooms:2']));
  });

  it('scores hot on strong signals (viewing request, short timeline, human request)', () => {
    const r = computeLeadScore(
      { intent: 'buy', budgetMax: 3_000_000, area: 'Downtown', timeline: 'this week' },
      { viewingRequest: true, askedForHuman: true, inboundTurns: 5 },
    );
    expect(r.score).toBe('hot');
    expect(r.reasons).toEqual(expect.arrayContaining(['viewing_request', 'asked_for_human', 'short_timeline', 'repeated_engagement:5']));
  });

  it('detects short timelines', () => {
    expect(isShortTimeline('this month')).toBe(true);
    expect(isShortTimeline('هذا الأسبوع')).toBe(true);
    expect(isShortTimeline('next year')).toBe(false);
  });

  it('respects tenant-configured thresholds/weights', () => {
    const cfg = resolveScoringConfig({ thresholds: { warm: 1, hot: 2 }, weights: { intent: 1, budget: 1 } });
    expect(cfg.thresholds.hot).toBeGreaterThan(cfg.thresholds.warm);
    const r = computeLeadScore({ intent: 'rent' }, {}, cfg);
    expect(r.score).toBe('warm');
  });

  it('meaningful upgrade detection', () => {
    expect(isMeaningfulUpgrade(undefined, 'hot')).toBe(true);
    expect(isMeaningfulUpgrade('cold', 'warm')).toBe(true);
    expect(isMeaningfulUpgrade('warm', 'hot')).toBe(true);
    expect(isMeaningfulUpgrade('hot', 'hot')).toBe(false);
    expect(isMeaningfulUpgrade('warm', 'cold')).toBe(false);
  });
});
