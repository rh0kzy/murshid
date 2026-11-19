import { createHash } from 'node:crypto';
import type { AreaAlias } from '@prisma/client';

/**
 * Deterministic embedding text. The EXACT format below is the retrieval
 * contract: changing it invalidates every stored embedding (the content hash
 * changes → next embedding run refreshes all rows). Keep the format stable;
 * bump EMBEDDING_TEXT_VERSION and recreate embeddings if it must change.
 */

export const EMBEDDING_TEXT_VERSION = 1;

/** Shape of the listing data the builder needs (subset of the Prisma row). */
export interface ListingEmbeddingInput {
  reference: string;
  title: string;
  propertyType: string;
  purpose: string;
  price: string | number;
  currency: string;
  area: string;
  bedrooms: number | null;
  sizeSqft: number;
  status: string;
  viewingAvailability: string | null;
  paymentPlanNotes: string | null;
  description: string;
  descriptionAr?: string | null;
  descriptionEn?: string | null;
}

function field(label: string, value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  return `${label}: ${value}`;
}

function joinFields(fields: string[]): string {
  return fields.filter((f) => f !== '').join(' | ');
}

/**
 * Structured fields first (they answer most buyer questions: price, area,
 * bedrooms, availability), then free text. The canonical area name wins, with
 * all its aliases appended once (so Arabic alias queries meet the same text).
 */
export function buildListingEmbeddingText(
  listing: ListingEmbeddingInput,
  aliases: string[] = [],
): string {
  const aliasPart = aliases.length > 0 ? ` (also: ${aliases.join(', ')})` : '';
  return joinFields([
    'listing',
    field('reference', listing.reference),
    field('type', listing.propertyType),
    field('purpose', listing.purpose),
    field('price', `${listing.price} ${listing.currency}`),
    field('area', `${listing.area}${aliasPart}`),
    field('bedrooms', listing.bedrooms),
    field('size', `${listing.sizeSqft} sqft`),
    field('status', listing.status),
    field('viewing', listing.viewingAvailability),
    field('payment plan', listing.paymentPlanNotes),
    field('title', listing.title),
    field('description', listing.description),
    field('description_en', listing.descriptionEn),
    field('description_ar', listing.descriptionAr),
  ]);
}

/** FAQ chunk text: title carries the intent, content the answer. */
export function buildFaqEmbeddingText(title: string, content: string): string {
  return joinFields(['faq', field('title', title), field('content', content)]);
}

/**
 * sha256 of (text version, embedding model, text) = change marker for
 * skip-if-unchanged logic. Including the model identifier means switching the
 * embedding model invalidates every stored vector (mixed-model vectors are
 * never compared as if they were compatible). The model argument defaults to
 * a sentinel so a call missed during migration still changes the hash and
 * forces a re-embed rather than silently reusing a stale vector.
 */
export function contentHash(text: string, embeddingModel = 'unspecified'): string {
  return createHash('sha256')
    .update(`${EMBEDDING_TEXT_VERSION}|${embeddingModel}|${text}`)
    .digest('hex');
}

/** Alias strings of one canonical area, normalized for consistent embedding. */
export function areaAliasesForEmbedding(aliases: AreaAlias[]): string[] {
  return aliases.map((a) => a.alias);
}
