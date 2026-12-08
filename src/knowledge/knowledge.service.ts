import { Injectable } from '@nestjs/common';
import { logger } from '../common/logger';
import { PrismaService } from '../common/prisma.service';
import { LlmFactory } from '../llm/llm.factory';
import type { EmbeddingProvider } from '../llm/llm-provider.interface';
import { MissingApiKeyError } from '../llm/llm-provider.interface';
import { assertDataPolicyAllowed } from '../llm/data-policy';
import { assertEmbeddingDimension } from '../llm/embedding-dimension';
import { resolveReplyConfig } from '../reply/reply.config';
import { UsageService } from '../usage/usage.service';
import { TenantsService } from '../tenants/tenants.service';
import {
  buildFaqEmbeddingText,
  buildListingEmbeddingText,
  contentHash,
} from './embedding-text';
import type { ListingEmbeddingInput } from './embedding-text';
import { resolveThresholds } from './retrieval.constants';
import { scoreConfidence, topGap } from './confidence';
import type { KnowledgeService as KnowledgeServiceInterface } from './knowledge.service.interface';
import type { RetrievalFilters, RetrievalInput, RetrievalResult, ListingHit, FaqHit } from './retrieval.types';
import type { Listing } from '@prisma/client';

/**
 * Real knowledge base: deterministic embedding text → content hash →
 * skip-if-unchanged Mistral embeddings (batched, retried) → pgvector HNSW
 * search with structured pre-filters. Every SQL statement filters by
 * tenant_id — there is no code path that reads across tenants.
 *
 * Vector params travel as Postgres text literals cast with ::vector
 * (pgvector accepts '[0.1,0.2,...]').
 */

const DEFAULT_TOP_K = 5;
const MAX_TOP_K = 20;

@Injectable()
export class KnowledgeService implements KnowledgeServiceInterface {
  constructor(
    private readonly prisma: PrismaService,
    private readonly llmFactory: LlmFactory,
    private readonly usage: UsageService,
    private readonly tenants: TenantsService,
  ) {}

  /**
   * Resolve the tenant's embedding provider/model from reply_config (or env),
   * and enforce the data policy before any embedding content leaves the app.
   */
  private async embeddingTarget(
    tenantId: string,
  ): Promise<{ provider: EmbeddingProvider; model: string }> {
    const tenant = await this.tenants.getTenantById(tenantId);
    const config = resolveReplyConfig(tenant?.replyConfig);
    const name = this.llmFactory.embeddingProviderName(config.embeddingProvider);
    const provider = this.llmFactory.createEmbedding(name);
    const model = config.embeddingModel ?? this.llmFactory.defaultEmbeddingModel(name);
    assertDataPolicyAllowed({
      providerName: provider.name,
      policy: this.llmFactory.dataPolicyFor(provider.name),
      isDemoTenant: tenant?.isDemo ?? false,
      allowRealTenantOverride: this.llmFactory.allowRealTenantData(),
    });
    return { provider, model };
  }

  // ── Embedding management ────────────────────────────────────────────────

  async embedListing(tenantId: string, listingId: string): Promise<boolean> {
    const listing = await this.prisma.listing.findFirst({
      where: { id: listingId, tenantId },
    });
    if (!listing) {
      logger.warn({ msg: 'embedListing: listing not found for tenant', listingId });
      return false;
    }
    const aliases = await this.loadAreaAliases(tenantId, listing.area);
    const text = buildListingEmbeddingText(toEmbeddingInput(listing), aliases);
    const target = await this.embeddingTarget(tenantId);
    const hash = contentHash(text, target.model);
    // Skip only when both the content hash AND the model id still match.
    if (listing.contentHash === hash && listing.embeddingModel === target.model) return false;
    await this.embedAndStore(text, {
      table: 'listings',
      id: listingId,
      tenantId,
      hash,
      kind: 'listing',
      provider: target.provider,
      model: target.model,
    });
    return true;
  }

  async embedFaqChunk(tenantId: string, chunkId: string): Promise<boolean> {
    const chunk = await this.prisma.faqChunk.findFirst({
      where: { id: chunkId, tenantId },
    });
    if (!chunk) {
      logger.warn({ msg: 'embedFaqChunk: chunk not found for tenant', chunkId });
      return false;
    }
    const text = buildFaqEmbeddingText(chunk.title, chunk.content);
    const target = await this.embeddingTarget(tenantId);
    const hash = contentHash(text, target.model);
    if (chunk.contentHash === hash && chunk.embeddingModel === target.model) return false;
    await this.embedAndStore(text, {
      table: 'faq_chunks',
      id: chunkId,
      tenantId,
      hash,
      kind: 'faq',
      provider: target.provider,
      model: target.model,
    });
    return true;
  }

  private async embedAndStore(
    text: string,
    target: {
      table: 'listings' | 'faq_chunks';
      id: string;
      tenantId: string;
      hash: string;
      kind: string;
      provider: EmbeddingProvider;
      model: string;
    },
  ): Promise<void> {
    const embedding = await this.embedWithUsage(text, target.tenantId, target.provider, target.model);
    const vectorLiteral = toVectorLiteral(embedding);
    // Tenant-guarded UPDATE: the WHERE clause carries tenant_id at all times.
    const updated = await this.prisma.$executeRawUnsafe(
      `UPDATE ${target.table} SET embedding = $1::vector, content_hash = $2, embedding_model = $3 WHERE id = $4 AND tenant_id = $5`,
      vectorLiteral,
      target.hash,
      target.model,
      target.id,
      target.tenantId,
    );
    if (updated === 0) {
      throw new Error(`${target.kind} ${target.id} not found for tenant ${target.tenantId}`);
    }
  }

  /** Provider call + usage logging. Throws MissingApiKeyError when unconfigured. */
  private async embedWithUsage(
    text: string,
    tenantId: string,
    provider: EmbeddingProvider,
    model: string,
  ): Promise<number[]> {
    try {
      const result = await provider.embedBatch({ texts: [text], model });
      assertEmbeddingDimension(result.embeddings[0] ?? [], this.llmFactory.embeddingDimensions(), model);
      await this.usage.record(tenantId, {
        kind: 'llm_embedding',
        tokensIn: result.tokensIn,
        model: result.model,
      });
      return result.embeddings[0]!;
    } catch (error) {
      if (error instanceof MissingApiKeyError) {
        logger.warn({
          msg: 'embedding skipped: LLM API key not configured (content will embed once a key is set)',
          tenantId,
        });
      }
      throw error;
    }
  }

  async reembedTenant(tenantId: string): Promise<{ listings: number; faqs: number }> {
    // Called from the embeddings queue worker; embeds serially (rate-limit friendly).
    const listings = await this.prisma.listing.findMany({ where: { tenantId }, select: { id: true } });
    let listingCount = 0;
    for (const listing of listings) {
      try {
        if (await this.embedListing(tenantId, listing.id)) listingCount++;
      } catch (error) {
        logger.warn({
          msg: 'reembedTenant: listing embedding failed (continuing)',
          listingId: listing.id,
          reason: String((error as Error).message).slice(0, 120),
        });
      }
    }
    const faqs = await this.prisma.faqChunk.findMany({ where: { tenantId }, select: { id: true } });
    let faqCount = 0;
    for (const faq of faqs) {
      try {
        if (await this.embedFaqChunk(tenantId, faq.id)) faqCount++;
      } catch (error) {
        logger.warn({
          msg: 'reembedTenant: faq embedding failed (continuing)',
          chunkId: faq.id,
          reason: String((error as Error).message).slice(0, 120),
        });
      }
    }
    return { listings: listingCount, faqs: faqCount };
  }

  // ── Retrieval ───────────────────────────────────────────────────────────

  async retrieve(input: RetrievalInput): Promise<RetrievalResult> {
    const topK = Math.min(input.topK ?? DEFAULT_TOP_K, MAX_TOP_K);
    try {
      const target = await this.embeddingTarget(input.tenantId);
      await this.assertNoMixedModels(input.tenantId, target.model);
      const embedding = await this.embedQuery(input, target);
      const [initialListings, faqs] = await Promise.all([
        this.searchListings(input, embedding, topK),
        this.searchFaqs(input, embedding, topK),
      ]);
      let listings = initialListings;
      if (listings.length === 0 && input.relaxBudgetOnEmpty && hasBudgetFilter(input.filters)) {
        listings = await this.searchListings(
          { ...input, filters: withoutBudgetFilters(input.filters ?? {}) },
          embedding,
          topK,
        );
        if (listings.length > 0) {
          logger.info({
            msg: 'retrieval: remembered budget excluded all listings; relaxed price bounds',
            tenantId: input.tenantId,
            relaxedHits: listings.length,
          });
        }
      }
      const gap = topGap(listings, faqs);
      const topScore = listings[0]?.score ?? faqs[0]?.score ?? null;
      const thresholds = await this.getThresholds(input.tenantId);
      return {
        listings,
        faqs,
        confidence: scoreConfidence(topScore, gap, thresholds),
        topScore,
        gap,
        unavailable: false,
      };
    } catch (error) {
      // Retrieval/embedding failures must never crash the pipeline: the
      // caller gets an explicit "retrieval unavailable" result to hand off.
      logger.warn({
        msg: 'retrieval unavailable',
        tenantId: input.tenantId,
        reason: String((error as Error).message).slice(0, 160),
      });
      return { listings: [], faqs: [], confidence: 'low', topScore: null, gap: null, unavailable: true, unavailableReason: String((error as Error).message).slice(0, 200) };
    }
  }

  /**
   * Refuse to rank vectors produced by different models. If any embedded row
   * for this tenant carries a different model id, re-embedding is required.
   */
  private async assertNoMixedModels(tenantId: string, model: string): Promise<void> {
    for (const table of ['listings', 'faq_chunks']) {
      const rows = await this.prisma.$queryRawUnsafe<Array<{ embedding_model: string | null }>>(
        `SELECT DISTINCT embedding_model FROM ${table} WHERE tenant_id = $1 AND embedding IS NOT NULL`,
        tenantId,
      );
      const foreign = rows
        .map((row) => row.embedding_model)
        .filter((value): value is string => Boolean(value) && value !== model);
      if (foreign.length > 0) {
        throw new Error(
          `Mixed embedding models in ${table} for tenant ${tenantId}: found ${foreign.join(', ')}, expected ${model}. Re-embed this tenant before retrieval.`,
        );
      }
    }
  }

  private async embedQuery(
    input: RetrievalInput,
    target: { provider: EmbeddingProvider; model: string },
  ): Promise<number[]> {
    const result = await target.provider.embedBatch({
      texts: [normalizeForQuery(input.query)],
      model: target.model,
    });
    return result.embeddings[0]!;
  }

  private async searchListings(
    input: RetrievalInput,
    embedding: number[],
    topK: number,
  ): Promise<ListingHit[]> {
    const clauses = ['l."tenant_id" = $1', `l."status" = 'active'`];
    const params: unknown[] = [input.tenantId];
    let paramIndex = 2;
    const filters = input.filters ?? {};
    const vectorParam = paramIndex++;
    params.push(toVectorLiteral(embedding));

    if (filters.purpose) {
      clauses.push(`l."purpose" = $${paramIndex++}::"ListingPurpose"`);
      params.push(filters.purpose);
    }
    if (filters.priceMin !== undefined) {
      clauses.push(`l."price" >= $${paramIndex++}`);
      params.push(filters.priceMin);
    }
    if (filters.priceMax !== undefined) {
      clauses.push(`l."price" <= $${paramIndex++}`);
      params.push(filters.priceMax);
    }
    if (filters.bedrooms !== undefined) {
      clauses.push(`l."bedrooms" >= $${paramIndex++}`);
      params.push(filters.bedrooms);
    }
    if (filters.propertyType) {
      clauses.push(`l."property_type" = $${paramIndex++}`);
      params.push(filters.propertyType);
    }
    if (filters.area) {
      const canonical = await this.canonicalizeArea(input.tenantId, filters.area);
      clauses.push(`l."area" = $${paramIndex++}`);
      params.push(canonical);
    }

    const rows = await this.prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT l."id", l."reference", l."title", l."purpose", l."price", l."currency",
              l."area", l."bedrooms", l."size_sqft" AS "sizeSqft", l."status",
              l."payment_plan_notes" AS "paymentPlanNotes", l."portal_url" AS "portalUrl",
              1 - (l."embedding" <=> $${vectorParam}::vector) AS score
       FROM "listings" l
       WHERE ${clauses.join(' AND ')} AND l."embedding" IS NOT NULL
       ORDER BY l."embedding" <=> $${vectorParam}::vector
       LIMIT $${paramIndex++}`,
      ...params,
      topK,
    );
    return rows.map(toListingHit);
  }

  private async searchFaqs(
    input: RetrievalInput,
    embedding: number[],
    topK: number,
  ): Promise<FaqHit[]> {
    const rows = await this.prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT f."id", f."title", f."language", f."content",
              1 - (f."embedding" <=> $2::vector) AS score
       FROM "faq_chunks" f
       WHERE f."tenant_id" = $1 AND f."status" = 'active' AND f."embedding" IS NOT NULL
       ORDER BY f."embedding" <=> $2::vector
       LIMIT $3`,
      input.tenantId,
      toVectorLiteral(embedding),
      topK,
    );
    return rows.map(toFaqHit);
  }

  // ── Area aliases + thresholds ───────────────────────────────────────────

  private async canonicalizeArea(tenantId: string, area: string): Promise<string> {
    const trimmed = area.trim();
    const aliasRow = await this.prisma.areaAlias.findFirst({
      where: { tenantId, alias: { equals: trimmed, mode: 'insensitive' } },
      select: { canonicalName: true },
    });
    if (aliasRow) return aliasRow.canonicalName;
    // The model often returns a short area ("Marina", "Dubai Hills") while
    // listings store the full community name. Resolve against the tenant's
    // real listing areas: exact first, then a UNIQUE partial match; an
    // ambiguous name is left as-is rather than silently filtering to zero.
    const areas = await this.prisma.listing.findMany({
      where: { tenantId },
      distinct: ['area'],
      select: { area: true },
    });
    const names = areas.map((row) => row.area);
    const lower = trimmed.toLowerCase();
    const exact = names.find((name) => name.toLowerCase() === lower);
    if (exact) return exact;
    const partial = names.filter(
      (name) => name.toLowerCase().includes(lower) || lower.includes(name.toLowerCase()),
    );
    return partial.length === 1 ? partial[0]! : trimmed;
  }

  private async loadAreaAliases(tenantId: string, area: string): Promise<string[]> {
    const rows = await this.prisma.areaAlias.findMany({
      where: { tenantId, canonicalName: area },
      select: { alias: true },
    });
    return rows.map((r) => r.alias);
  }

  private async getThresholds(tenantId: string) {
    const tenant = await this.tenants.getTenantById(tenantId);
    return resolveThresholds(tenant?.retrievalConfig);
  }
}

// ── helpers ───────────────────────────────────────────────────────────────

function toEmbeddingInput(listing: Listing): ListingEmbeddingInput {
  return {
    reference: listing.reference,
    title: listing.title,
    propertyType: listing.propertyType,
    purpose: listing.purpose,
    price: listing.price.toString(),
    currency: listing.currency,
    area: listing.area,
    bedrooms: listing.bedrooms,
    sizeSqft: listing.sizeSqft,
    status: listing.status,
    viewingAvailability: listing.viewingAvailability,
    paymentPlanNotes: listing.paymentPlanNotes,
    description: listing.description,
    descriptionAr: listing.descriptionAr,
    descriptionEn: listing.descriptionEn,
  };
}

function toVectorLiteral(embedding: number[]): string {
  return `[${embedding.map((v) => Number(v.toFixed(7))).join(',')}]`;
}

function normalizeForQuery(text: string): string {
  // The model sees original text; normalization here only cleans user noise.
  return text.replace(/\s+/gu, ' ').trim();
}

function num(value: unknown): number {
  return Number(value ?? 0);
}

function toListingHit(row: Record<string, unknown>): ListingHit {
  return {
    kind: 'listing',
    listingId: String(row['id']),
    reference: String(row['reference']),
    title: String(row['title']),
    score: Math.round(num(row['score']) * 10_000) / 10_000,
    listing: {
      purpose: String(row['purpose']),
      price: String(row['price']),
      currency: String(row['currency']),
      area: String(row['area']),
      bedrooms: row['bedrooms'] === null || row['bedrooms'] === undefined ? null : num(row['bedrooms']),
      sizeSqft: num(row['sizeSqft']),
      status: String(row['status']),
      paymentPlanNotes: (row['paymentPlanNotes'] as string | null) ?? null,
      portalUrl: (row['portalUrl'] as string | null) ?? null,
    },
  };
}

/** True when the filters carry any price bound. */
export function hasBudgetFilter(filters: RetrievalFilters | undefined): boolean {
  return filters?.priceMin !== undefined || filters?.priceMax !== undefined;
}

/** Copy of the filters with price bounds removed; structural filters kept. */
export function withoutBudgetFilters(filters: RetrievalFilters): RetrievalFilters {
  return { ...filters, priceMin: undefined, priceMax: undefined };
}

function toFaqHit(row: Record<string, unknown>): FaqHit {
  return {
    kind: 'faq',
    chunkId: String(row['id']),
    title: String(row['title']),
    language: String(row['language']),
    content: String(row['content']),
    score: Math.round(num(row['score']) * 10_000) / 10_000,
  };
}
