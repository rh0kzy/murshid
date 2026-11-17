import { Injectable } from '@nestjs/common';
import type { Lead } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import type { LeadsService as LeadsServiceInterface } from './leads.service.interface';
import type { LeadRecord, LeadUpsertInput } from './leads.types';

/**
 * Tenant-scoped lead persistence. Upsert key is (tenantId, phone) — the
 * customer's WhatsApp number — so repeated turns enrich one lead instead of
 * creating a new row. Missing fields never overwrite known values.
 */
@Injectable()
export class LeadsService implements LeadsServiceInterface {
  constructor(private readonly prisma: PrismaService) {}

  async upsert(tenantId: string, input: LeadUpsertInput): Promise<LeadRecord> {
    const phone = input.phone?.trim() || `${input.channelContactRef}`;
    const data = {
      conversationId: input.conversationId,
      intent:
        input.intent === 'buy' || input.intent === 'rent' ? input.intent : undefined,
      budgetMin: input.budgetMin ?? undefined,
      budgetMax: input.budgetMax ?? undefined,
      currency: input.currency ?? undefined,
      area: input.area ?? undefined,
      bedrooms: input.bedrooms ?? undefined,
      propertyType: input.propertyType ?? undefined,
      timeline: input.timeline ?? undefined,
      isInvestor: input.isInvestor ?? undefined,
      name: input.name ?? undefined,
    };
    const provided = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    );
    const row = await this.prisma.lead.upsert({
      where: { tenantId_phone: { tenantId, phone } },
      create: {
        tenantId,
        phone,
        ...provided,
        status: scoreLead(input),
      },
      update: {
        ...provided,
        // Do not downgrade an already warm/hot lead on a sparse turn.
        ...(hasQualification(input) ? { status: scoreLead(input) } : {}),
      },
    });
    return toRecord(row);
  }

  async setStatus(
    tenantId: string,
    leadId: string,
    status: LeadRecord['status'],
  ): Promise<void> {
    await this.prisma.lead.updateMany({
      where: { id: leadId, tenantId },
      data: { status },
    });
  }
}

/** Very small, explainable scoring: qualification completeness only. */
export function scoreLead(input: LeadUpsertInput): LeadRecord['status'] {
  let score = 0;
  if (input.intent) score += 1;
  if (input.budgetMax || input.budgetMin) score += 1;
  if (input.area) score += 1;
  if (input.bedrooms !== undefined && input.bedrooms !== null) score += 1;
  if (input.propertyType) score += 1;
  if (score >= 3) return 'warm';
  return 'cold';
}

function hasQualification(input: LeadUpsertInput): boolean {
  return Boolean(
    input.intent ||
      input.budgetMax ||
      input.budgetMin ||
      input.area ||
      input.bedrooms !== undefined ||
      input.propertyType,
  );
}

function toRecord(row: Lead): LeadRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    conversationId: row.conversationId ?? undefined,
    intent: (row.intent ?? undefined) as LeadRecord['intent'],
    budgetMin: row.budgetMin?.toNumber(),
    budgetMax: row.budgetMax?.toNumber(),
    currency: row.currency,
    area: row.area ?? undefined,
    bedrooms: row.bedrooms ?? undefined,
    propertyType: row.propertyType ?? undefined,
    timeline: row.timeline ?? undefined,
    isInvestor: row.isInvestor ?? undefined,
    name: row.name ?? undefined,
    phone: row.phone ?? undefined,
    status: row.status as LeadRecord['status'],
  };
}
