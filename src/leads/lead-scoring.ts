
export type LeadScoreValue = 'cold' | 'warm' | 'hot';

export interface ScoringWeights {
  intent: number;
  budget: number;
  area: number;
  bedrooms: number;
  propertyType: number;
  timeline: number;
  shortTimeline: number;
  viewingRequest: number;
  repeatedEngagement: number;
  askedForHuman: number;
  buyerQualified: number;
}

export interface ScoringThresholds {
  /** Score >= warm => warm (unless hot). */
  warm: number;
  /** Score >= hot => hot. */
  hot: number;
  /** Inbound turns in conversation considered "repeated engagement". */
  repeatedEngagementTurns: number;
}

export interface LeadScoringConfig {
  weights: ScoringWeights;
  thresholds: ScoringThresholds;
}

export interface LeadScoringState {
  intent?: string | null;
  budgetMin?: number | null;
  budgetMax?: number | null;
  area?: string | null;
  bedrooms?: number | null;
  propertyType?: string | null;
  timeline?: string | null;
  buyerType?: string | null;
  name?: string | null;
  language?: string | null;
  listingOfInterest?: string | null;
}

export interface LeadScoringSignals {
  viewingRequest?: boolean;
  askedForHuman?: boolean;
  /** Count of inbound customer turns/messages in this conversation (best-effort). */
  inboundTurns?: number;
  /** True when the current turn explicitly asked to view/visit/schedule. */
  explicitViewingIntent?: boolean;
}

export interface ScoreComputation {
  score: LeadScoreValue;
  reasons: string[];
  total: number;
}

export const DEFAULT_SCORING_CONFIG: LeadScoringConfig = {
  weights: {
    intent: 1,
    budget: 2,
    area: 1,
    bedrooms: 1,
    propertyType: 1,
    timeline: 1,
    shortTimeline: 2,
    viewingRequest: 3,
    repeatedEngagement: 1,
    askedForHuman: 3,
    buyerQualified: 1,
  },
  thresholds: {
    warm: 4,
    hot: 8,
    repeatedEngagementTurns: 3,
  },
};

const SHORT_TIMELINE_RE =
  /\b(now|today|asap|immediately|this week|this month|urgent|soon|ready)\b|الآن|اليوم|فورًا|فورا|هذا الشهر|هذا الأسبوع|قريبًا|قريبا|جاهز|ce mois|cette semaine|maintenant|urgent/i;

export function resolveScoringConfig(raw: unknown): LeadScoringConfig {
  if (!raw || typeof raw !== 'object') return cloneDefault();
  const input = raw as Record<string, unknown>;
  const weightsRaw = (input['weights'] && typeof input['weights'] === 'object'
    ? (input['weights'] as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  const thresholdsRaw = (input['thresholds'] && typeof input['thresholds'] === 'object'
    ? (input['thresholds'] as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  const w = DEFAULT_SCORING_CONFIG.weights;
  const t = DEFAULT_SCORING_CONFIG.thresholds;
  const num = (obj: Record<string, unknown>, key: string, fallback: number, min = 0, max = 100) => {
    const v = obj[key];
    return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  };
  const weights: ScoringWeights = {
    intent: num(weightsRaw, 'intent', w.intent),
    budget: num(weightsRaw, 'budget', w.budget),
    area: num(weightsRaw, 'area', w.area),
    bedrooms: num(weightsRaw, 'bedrooms', w.bedrooms),
    propertyType: num(weightsRaw, 'propertyType', w.propertyType),
    timeline: num(weightsRaw, 'timeline', w.timeline),
    shortTimeline: num(weightsRaw, 'shortTimeline', w.shortTimeline),
    viewingRequest: num(weightsRaw, 'viewingRequest', w.viewingRequest),
    repeatedEngagement: num(weightsRaw, 'repeatedEngagement', w.repeatedEngagement),
    askedForHuman: num(weightsRaw, 'askedForHuman', w.askedForHuman),
    buyerQualified: num(weightsRaw, 'buyerQualified', w.buyerQualified),
  };
  const thresholds: ScoringThresholds = {
    warm: num(thresholdsRaw, 'warm', t.warm, 1, 100),
    hot: num(thresholdsRaw, 'hot', t.hot, 1, 200),
    repeatedEngagementTurns: num(
      thresholdsRaw,
      'repeatedEngagementTurns',
      t.repeatedEngagementTurns,
      2,
      50,
    ),
  };
  if (thresholds.hot <= thresholds.warm) thresholds.hot = thresholds.warm + 1;
  return { weights, thresholds };
}

function cloneDefault(): LeadScoringConfig {
  return {
    weights: { ...DEFAULT_SCORING_CONFIG.weights },
    thresholds: { ...DEFAULT_SCORING_CONFIG.thresholds },
  };
}

export function isShortTimeline(timeline: string | null | undefined): boolean {
  if (!timeline) return false;
  return SHORT_TIMELINE_RE.test(timeline);
}

function hasBudget(state: LeadScoringState): boolean {
  return state.budgetMin != null || state.budgetMax != null;
}

function known(v: unknown): boolean {
  if (v == null) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  return true;
}

/**
 * Deterministic, explainable scoring from merged lead state + behavior signals.
 * No LLM calls. Reasons list every contributing factor.
 */
export function computeLeadScore(
  state: LeadScoringState,
  signals: LeadScoringSignals = {},
  config: LeadScoringConfig = DEFAULT_SCORING_CONFIG,
): ScoreComputation {
  const { weights, thresholds } = config;
  let total = 0;
  const reasons: string[] = [];

  if (known(state.intent)) {
    total += weights.intent;
    reasons.push(`intent:${state.intent}`);
  }
  if (hasBudget(state)) {
    total += weights.budget;
    reasons.push('budget_given');
  }
  if (known(state.area)) {
    total += weights.area;
    reasons.push(`area:${state.area}`);
  }
  if (state.bedrooms != null) {
    total += weights.bedrooms;
    reasons.push(`bedrooms:${state.bedrooms}`);
  }
  if (known(state.propertyType)) {
    total += weights.propertyType;
    reasons.push(`property_type:${state.propertyType}`);
  }
  if (known(state.timeline)) {
    total += weights.timeline;
    reasons.push('timeline_given');
    if (isShortTimeline(state.timeline)) {
      total += weights.shortTimeline;
      reasons.push('short_timeline');
    }
  }
  if (known(state.buyerType) || known(state.name)) {
    total += weights.buyerQualified;
    reasons.push('buyer_profile');
  }

  const viewing = signals.viewingRequest || signals.explicitViewingIntent;
  if (viewing) {
    total += weights.viewingRequest;
    reasons.push('viewing_request');
  }
  if ((signals.inboundTurns ?? 0) >= thresholds.repeatedEngagementTurns) {
    total += weights.repeatedEngagement;
    reasons.push(`repeated_engagement:${signals.inboundTurns}`);
  }
  if (signals.askedForHuman) {
    total += weights.askedForHuman;
    reasons.push('asked_for_human');
  }

  let score: LeadScoreValue = 'cold';
  if (total >= thresholds.hot) score = 'hot';
  else if (total >= thresholds.warm) score = 'warm';

  return { score, reasons, total };
}

export function isMeaningfulUpgrade(
  previous: LeadScoreValue | null | undefined,
  next: LeadScoreValue,
): boolean {
  if (!previous) return next === 'hot';
  const rank: Record<LeadScoreValue, number> = { cold: 0, warm: 1, hot: 2 };
  return rank[next] > rank[previous];
}
