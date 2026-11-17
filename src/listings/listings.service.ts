import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { EmbeddingsQueueProducer } from '../queue/embeddings-queue.producer';
import { parseListingRow } from './listings.dto';
import type { ParsedListingInput } from './listings.dto';
import type {
  ImportReport,
  ListingInput,
  ListingRecord,
} from './listings.types';
import type { Listing } from '@prisma/client';

/**
 * Tenant-scoped listing management. Every method takes tenantId explicitly.
 * Import is idempotent by (tenant, reference): re-importing the same file
 * produces the same state — existing rows are updated, not duplicated, and
 * unchanged rows are reported as skipped.
 *
 * Re-embedding NEVER happens in the request: the service only enqueues
 * embedding jobs for created/updated rows.
 */
@Injectable()
export class ListingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddingsQueue: EmbeddingsQueueProducer,
  ) {}

  async create(tenantId: string, input: ListingInput): Promise<ListingRecord> {
    const listing = await this.prisma.listing.create({
      data: { tenantId, ...input, bedrooms: input.bedrooms ?? null },
    });
    await this.queueEmbedding(tenantId, listing.id);
    return toRecord(listing);
  }

  async update(tenantId: string, listingId: string, input: ListingInput): Promise<ListingRecord> {
    const listing = await this.prisma.listing.findFirst({
      where: { id: listingId, tenantId },
    });
    if (!listing) throw new Error(`Listing ${listingId} not found for tenant ${tenantId}`);
    const updated = await this.prisma.listing.update({
      where: { id: listingId },
      data: {
        ...input,
        bedrooms: input.bedrooms ?? null,
        contentHash: null, // force re-embedding of changed content
      },
    });
    await this.queueEmbedding(tenantId, updated.id);
    return toRecord(updated);
  }

  async delete(tenantId: string, listingId: string): Promise<boolean> {
    const deleted = await this.prisma.listing.deleteMany({
      where: { id: listingId, tenantId },
    });
    return deleted.count > 0;
  }

  async list(tenantId: string, limit = 50, offset = 0): Promise<ListingRecord[]> {
    const rows = await this.prisma.listing.findMany({
      where: { tenantId },
      orderBy: { reference: 'asc' },
      take: Math.min(limit, 200),
      skip: offset,
    });
    return rows.map(toRecord);
  }

  /**
   * Bulk import (CSV or JSON already normalized to row objects).
   * Idempotent by (tenant, reference). Per-row failures carry reasons and
   * never abort the whole import.
   */
  async import(tenantId: string, rawRows: Array<Record<string, unknown>>): Promise<ImportReport> {
    const report: ImportReport = {
      created: 0,
      updated: 0,
      skipped: 0,
      failed: [],
      embeddingJobsQueued: 0,
    };

    for (let index = 0; index < rawRows.length; index++) {
      const row = rawRows[index]!;
      const parsed = parseListingRow(row);
      if (!parsed.ok) {
        report.failed.push({
          reference: String(row['reference'] ?? `row ${index + 1}`),
          row: index + 1,
          reason: parsed.reason,
        });
        continue;
      }
      const input = parsed.value;
      try {
        const existing = await this.prisma.listing.findUnique({
          where: { tenantId_reference: { tenantId, reference: input.reference } },
        });
        if (!existing) {
          const created = await this.prisma.listing.create({
            data: { tenantId, ...input, bedrooms: input.bedrooms ?? null },
          });
          report.created++;
          await this.queueEmbedding(tenantId, created.id);
          continue;
        }
        const changes = diffListing(existing, input);
        if (changes === null) {
          report.skipped++; // identical content — nothing to do
          continue;
        }
        const updated = await this.prisma.listing.update({
          where: { id: existing.id },
          data: { ...changes, contentHash: null },
        });
        report.updated++;
        await this.queueEmbedding(tenantId, updated.id);
      } catch (error) {
        report.failed.push({
          reference: input.reference,
          row: index + 1,
          reason: String((error as Error).message).slice(0, 200),
        });
      }
    }
    return report;
  }

  private async queueEmbedding(tenantId: string, listingId: string): Promise<void> {
    await this.embeddingsQueue.enqueueEmbedding({ kind: 'listing', tenantId, id: listingId });
  }
}

/** Fields that differ; null means "identical" (skip). */
function diffListing(existing: Listing, input: ParsedListingInput): Partial<ListingInput> | null {
  const changes: Partial<ListingInput> = {};
  const compare = (key: keyof ListingInput, dbValue: unknown): void => {
    const incoming = input[key];
    const normalized = incoming === undefined ? undefined : incoming === null ? null : incoming;
    if (normalized !== undefined && normalized !== dbValue) {
      (changes as Record<string, unknown>)[key] = normalized;
    }
  };
  compare('title', existing.title);
  compare('propertyType', existing.propertyType);
  compare('purpose', existing.purpose);
  compare('price', Number(existing.price));
  compare('currency', existing.currency);
  compare('area', existing.area);
  compare('bedrooms', existing.bedrooms);
  compare('sizeSqft', existing.sizeSqft);
  compare('status', existing.status);
  compare('viewingAvailability', existing.viewingAvailability);
  compare('paymentPlanNotes', existing.paymentPlanNotes);
  compare('photoUrl', existing.photoUrl);
  compare('portalUrl', existing.portalUrl);
  compare('description', existing.description);
  compare('descriptionAr', existing.descriptionAr);
  compare('descriptionEn', existing.descriptionEn);
  return Object.keys(changes).length > 0 ? changes : null;
}

function toRecord(listing: Listing): ListingRecord {
  return {
    id: listing.id,
    reference: listing.reference,
    title: listing.title,
    propertyType: listing.propertyType,
    purpose: listing.purpose,
    price: Number(listing.price),
    currency: listing.currency,
    area: listing.area,
    bedrooms: listing.bedrooms,
    sizeSqft: listing.sizeSqft,
    status: listing.status,
    viewingAvailability: listing.viewingAvailability,
    paymentPlanNotes: listing.paymentPlanNotes,
    photoUrl: listing.photoUrl,
    portalUrl: listing.portalUrl,
    description: listing.description,
    descriptionAr: listing.descriptionAr,
    descriptionEn: listing.descriptionEn,
  };
}
