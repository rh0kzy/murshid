import { toAsciiDigits } from '../common/text/normalize';
import type { FaqHit, ListingHit } from '../knowledge/retrieval.types';
import { PROMPT_SENTINEL } from './prompts/prompt-utils';

/**
 * Post-generation verifier. NO extra LLM call: every price, size, bedroom
 * count and listing reference in the draft must already appear in the
 * retrieved data (or in the tenant configuration for policy numbers such as
 * commission). A mismatch discards the draft and hands off.
 */

export type VerificationViolationKind =
  | 'price'
  | 'size'
  | 'bedrooms'
  | 'reference'
  | 'percent'
  | 'number'
  | 'prompt_leak'
  | 'url'
  | 'phone'
  | 'reference_mismatch';

export interface VerificationViolation {
  kind: VerificationViolationKind;
  value: string;
}

export interface VerificationResult {
  ok: boolean;
  violations: VerificationViolation[];
}

export interface GroundingSource {
  listings: ListingHit[];
  faqs: FaqHit[];
  tenantConfig?: unknown;
}

const CURRENCY_CODES = new Set(['AED', 'USD', 'EUR', 'GBP', 'SAR', 'QAR', 'KWD', 'OMR', 'BHD']);
const CURRENCY_WORDS =
  'aed|usd|eur|gbp|sar|qar|kwd|omr|bhd|درهم|د\\.إ|ريال|دينار';
const MULTIPLIER_WORDS =
  'million|millions|m(?![a-z])|thousand|thousands|k(?![a-z])|مليون|مليونين|الف|ألف|ألاف|آلاف';

export function verifyGroundedReply(
  reply: string,
  source: GroundingSource,
): VerificationResult {
  const text = toAsciiDigits(reply).replace(/[٬]/g, ',');
  // Numeric checks run on a copy where listing references are removed:
  // "HZN-1001" contains the digits 1001, which are not a factual claim.
  const numericText = text.replace(/\b[A-Za-z]{2,6}\s?[-‑]\s?\d{2,6}\b/g, ' ');
  const facts = collectGroundingFacts(source);
  const violations: VerificationViolation[] = [];
  const seen = new Set<string>();
  const referencedRefs = new Set<string>();
  const add = (kind: VerificationViolationKind, value: string): void => {
    const key = `${kind}:${value}`;
    if (seen.has(key)) return;
    seen.add(key);
    violations.push({ kind, value });
  };

  if (containsPromptLeak(text)) add('prompt_leak', 'internal-instruction');

  // References: HZN-1001, hzn 1001, "reference 1001".
  for (const match of text.matchAll(/\b([A-Za-z]{2,6})\s?[-‑]\s?(\d{2,6})\b/g)) {
    const code = (match[1] ?? '').toUpperCase();
    if (CURRENCY_CODES.has(code)) continue;
    const normalized = normalizeReference(`${code}${match[2] ?? ''}`);
    if (!facts.references.has(normalized)) add('reference', `${code}-${match[2] ?? ''}`);
    else referencedRefs.add(normalized);
  }
  for (const match of text.matchAll(/\bref(?:erence)?\s*[:#]?\s*([A-Za-z0-9][A-Za-z0-9-]{2,})/gi)) {
    const normalized = normalizeReference(match[1] ?? '');
    if (normalized && !facts.references.has(normalized)) add('reference', match[1] ?? '');
    else if (normalized) referencedRefs.add(normalized);
  }

  // M6 verifier gap: URLs and phone numbers are factual claims too.
  for (const match of text.matchAll(/\b(?:https?:\/\/|www\.)\S+/gi)) {
    const token = normalizeUrlToken(match[0]);
    if (!facts.urls.has(token) && !facts.urls.has(extractHost(match[0]) ?? '')) add('url', match[0]);
  }
  for (const match of text.matchAll(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi)) {
    if (!facts.urls.has(match[0].toLowerCase())) add('url', match[0]);
  }
  for (const match of text.matchAll(/\+\d[\d\s().-]{6,}\d/g)) {
    const digits = match[0].replace(/\D/g, '');
    if (digits.length >= 7 && digits.length <= 15 && !facts.numbers.has(Number(digits))) {
      add('phone', match[0]);
    }
  }

  const allowedForReferences = new Set<number>();
  for (const ref of referencedRefs) {
    for (const value of facts.perReferenceNumbers.get(ref) ?? []) allowedForReferences.add(value);
  }

  // Prices: number + currency/multiplier, or currency + number.
  const priceRegexes: RegExp[] = [
    new RegExp(`(\\d[\\d.,]*)\\s*(?:${MULTIPLIER_WORDS}|${CURRENCY_WORDS})`, 'gi'),
    new RegExp(`(?:${CURRENCY_WORDS})\\s*(\\d[\\d.,]*)`, 'gi'),
  ];
  const priceMatches = new Set<string>();
  for (const regex of priceRegexes) {
    for (const match of numericText.matchAll(regex)) {
      const raw = match[1];
      if (!raw) continue;
      const value = parseAmountWithUnit(raw, match[0]);
      if (value === null) continue;
      priceMatches.add(`${value}`);
      if (!facts.numbers.has(value)) add('price', formatValue(value));
      else if (referencedRefs.size > 0 && !allowedForReferences.has(value)) {
        add('reference_mismatch', formatValue(value));
      }
    }
  }

  // Sizes.
  for (const match of numericText.matchAll(/(\d[\d.,]*)\s*(?:sq\s?ft|sqft|sq\.?\s?m|sqm|ft²|m²|متر|قدم)/gi)) {
    const value = parsePlainNumber(match[1]);
    if (value === null) continue;
    if (!facts.numbers.has(value)) add('size', formatValue(value));
    else if (referencedRefs.size > 0 && !allowedForReferences.has(value)) {
      add('reference_mismatch', formatValue(value));
    }
  }

  // Bedroom counts.
  for (const match of numericText.matchAll(/(\d+)\s*\+?\s*(?:br|bdr|beds?|bedrooms?|غرف|غرفة|غرفه)/gi)) {
    const value = Number(match[1]);
    if (!facts.bedrooms.has(value)) add('bedrooms', String(value));
  }
  if (/\bstudio\b|ستوديو|استوديو/u.test(numericText) && !facts.bedrooms.has(0)) {
    add('bedrooms', 'studio');
  }

  // Percentages (commission, deposit, discount, ROI...).
  for (const match of numericText.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:%|٪|percent)/gi)) {
    const value = parsePlainNumber(match[1]);
    if (value === null) continue;
    if (!facts.numbers.has(value)) add('percent', formatValue(value));
  }

  // Bare large numbers (years, amounts without a unit). Currency-adjacent
  // matches were already verified above, but re-checking is harmless.
  for (const match of numericText.matchAll(/\b\d{1,3}(?:,\d{3})+\b|\b\d{4,}\b/g)) {
    const value = parsePlainNumber(match[0]);
    if (value === null || value < 1_000) continue;
    if (priceMatches.has(`${value}`)) continue;
    if (!facts.numbers.has(value)) add('number', formatValue(value));
  }

  return { ok: violations.length === 0, violations };
}

export interface GroundingFacts {
  numbers: Set<number>;
  bedrooms: Set<number>;
  references: Set<string>;
  /** Normalized portal URLs their hosts that the model may quote. */
  urls: Set<string>;
  /** Numbers belonging to each referenced listing (cross-listing mixing check). */
  perReferenceNumbers: Map<string, Set<number>>;
}

export function collectGroundingFacts(source: GroundingSource): GroundingFacts {
  const numbers = new Set<number>();
  const bedrooms = new Set<number>();
  const references = new Set<string>();
  const urls = new Set<string>();
  const perReferenceNumbers = new Map<string, Set<number>>();

  for (const hit of source.listings) {
    const listing = hit.listing;
    addNumber(numbers, listing.price);
    addNumber(numbers, listing.sizeSqft);
    if (listing.bedrooms !== null) {
      addNumber(numbers, listing.bedrooms);
      bedrooms.add(listing.bedrooms);
    }
    collectNumbersFromText(numbers, listing.area);
    collectNumbersFromText(numbers, listing.paymentPlanNotes ?? '');
    collectNumbersFromText(numbers, hit.title);
    const ref = normalizeReference(hit.reference);
    references.add(ref);
    const own = new Set<number>();
    addNumber(own, listing.price);
    addNumber(own, listing.sizeSqft);
    if (listing.bedrooms !== null) addNumber(own, listing.bedrooms);
    perReferenceNumbers.set(ref, own);
    if (listing.portalUrl) {
      urls.add(normalizeUrlToken(listing.portalUrl));
      const host = extractHost(listing.portalUrl);
      if (host) urls.add(host);
    }
  }
  for (const faq of source.faqs) {
    collectNumbersFromText(numbers, faq.title);
    collectNumbersFromText(numbers, faq.content);
  }
  collectNumbersFromValue(numbers, source.tenantConfig);

  return { numbers, bedrooms, references, urls, perReferenceNumbers };
}

function normalizeUrlToken(value: string): string {
  return value.toLowerCase().replace(/\/+$/, '');
}

function extractHost(value: string): string | undefined {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

function addNumber(target: Set<number>, raw: string | number | null | undefined): void {
  if (raw === null || raw === undefined) return;
  const value = typeof raw === 'number' ? raw : Number(String(raw).replace(/,/g, ''));
  if (Number.isFinite(value)) target.add(round(value));
}

function collectNumbersFromValue(target: Set<number>, value: unknown, depth = 0): void {
  if (depth > 5 || value === null || value === undefined) return;
  if (typeof value === 'number') {
    if (Number.isFinite(value)) target.add(round(value));
    return;
  }
  if (typeof value === 'string') {
    collectNumbersFromText(target, value);
    return;
  }
  if (Array.isArray(value)) {
    for (const entry of value) collectNumbersFromValue(target, entry, depth + 1);
    return;
  }
  if (typeof value === 'object') {
    for (const entry of Object.values(value as Record<string, unknown>)) {
      collectNumbersFromValue(target, entry, depth + 1);
    }
  }
}

export function collectNumbersFromText(target: Set<number>, raw: string): void {
  const text = toAsciiDigits(raw);
  let remaining = text;
  for (const match of text.matchAll(/\d{1,3}(?:,\d{3})+(?:\.\d+)?/g)) {
    const value = parsePlainNumber(match[0]);
    if (value !== null) target.add(value);
    remaining = remaining.replace(match[0], ' ');
  }
  for (const match of remaining.matchAll(/\d+(?:[.,]\d+)?/g)) {
    const value = parsePlainNumber(match[0]);
    if (value !== null) target.add(value);
  }
}

function parseAmountWithUnit(rawNumber: string, fullMatch: string): number | null {
  const value = parsePlainNumber(rawNumber);
  if (value === null) return null;
  const lower = fullMatch.toLowerCase();
  if (/million|m(?![a-z])|مليون/u.test(lower)) return round(value * 1_000_000);
  if (/thousand|k(?![a-z])|الف|ألف/u.test(lower)) return round(value * 1_000);
  return value;
}

function parsePlainNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const normalized = raw.replace(/,/g, '').replace('٫', '.');
  const value = Number(normalized);
  return Number.isFinite(value) ? round(value) : null;
}

function round(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function normalizeReference(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function formatValue(value: number): string {
  return String(value);
}

function containsPromptLeak(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    text.includes(PROMPT_SENTINEL) ||
    lower.includes('system prompt') ||
    lower.includes('ignore previous instructions') ||
    lower.includes('تعليمات النظام') ||
    text.includes('<<<') ||
    text.includes('>>>')
  );
}
