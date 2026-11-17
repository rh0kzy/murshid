import type { RetrievalThresholds } from './retrieval.constants';
import type { ConfidenceLevel, ListingHit, FaqHit } from './retrieval.types';

/**
 * Confidence signal from similarity scores. Pure and unit tested:
 * - high: top similarity ≥ thresholds.high
 * - medium: top ≥ thresholds.low AND lead over #2 ≥ thresholds.gapMin
 *   (a single result counts as an infinite lead)
 * - low: everything else, including no results.
 */
export function scoreConfidence(
  topScore: number | null,
  gap: number | null,
  thresholds: RetrievalThresholds,
): ConfidenceLevel {
  if (topScore === null) return 'low';
  if (topScore >= thresholds.high) return 'high';
  const effectiveGap = gap ?? Number.POSITIVE_INFINITY;
  if (topScore >= thresholds.low && effectiveGap >= thresholds.gapMin) return 'medium';
  return 'low';
}

/** Gap between the best and second-best score across listing + FAQ hits. */
export function topGap(listings: ListingHit[], faqs: FaqHit[]): number | null {
  const scores = [...listings.map((l) => l.score), ...faqs.map((f) => f.score)];
  if (scores.length < 2) return null;
  const sorted = [...scores].sort((a, b) => b - a);
  return Math.round(((sorted[0] ?? 0) - (sorted[1] ?? 0)) * 10_000) / 10_000;
}
