import { Injectable } from '@nestjs/common';
import type { Lead, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { maskPhoneNumber } from '../common/pii';
import {
  computeLeadScore,
  isMeaningfulUpgrade,
  resolveScoringConfig,
  type LeadScoreValue,
} from './lead-scoring';
import type { LeadsService as LeadsServiceInterface } from './leads.service.interface';
import type {
  LeadListFilters,
  LeadPipelineStatusValue,
  LeadRecord,
  LeadUpsertInput,
  LeadUpsertResult,
} from './leads.types';

@Injectable()
export class LeadsService implements LeadsServiceInterface {
  constructor(private readonly prisma: PrismaService) {}

  async upsert(tenantId: string, input: LeadUpsertInput): Promise<LeadUpsertResult> {
    const phone = normalizePhone(input.phone ?? input.channelContactRef);
    if (!phone) {
      throw new Error('Lead upsert requires a phone/contact ref');
    }
    const existing = await this.prisma.lead.findUnique({
      where: { tenantId_phone: { tenantId, phone } },
    });

    const merged = mergeLead(existing, input, phone);
    const scoringConfig = resolveScoringConfig(input.scoringConfig);
    const computed = computeLeadScore(merged, input.signals, scoringConfig);
    const previousScore = (existing?.score as LeadScoreValue | undefined) ?? undefined;
    const scoreChanged = !existing || existing.score !== computed.score;
    const becameHot = computed.score === 'hot' && previousScore !== 'hot';
    const meaningfulUpgrade = isMeaningfulUpgrade(previousScore, computed.score);

    const createData: Prisma.LeadUncheckedCreateInput = {
      tenantId,
      phone,
      conversationId: pickString(input.conversationId),
      intent: pickIntent(input.intent),
      budgetMin: pickNumber(input.budgetMin),
      budgetMax: pickNumber(input.budgetMax),
      currency: pickString(input.currency) ?? existing?.currency ?? 'AED',
      area: pickString(input.area),
      bedrooms: pickInt(input.bedrooms),
      propertyType: pickString(input.propertyType),
      timeline: pickString(input.timeline),
      buyerType: pickBuyerType(input.buyerType),
      isInvestor: pickBool(input.isInvestor),
      name: pickString(input.name),
      language: pickString(input.language),
      sourceChannel: input.sourceChannel ?? undefined,
      listingOfInterest: pickString(input.listingOfInterest),
      score: computed.score,
      scoreReasons: computed.reasons as unknown as Prisma.InputJsonValue,
      scoreUpdatedAt: new Date(),
      status: 'new',
      firstContactAt: new Date(),
    };

    const updateData: Prisma.LeadUncheckedUpdateInput = buildMergeUpdate(existing, input, computed, {
      becameHot,
      meaningfulUpgrade,
    });

    const row = existing
      ? await this.prisma.lead.update({ where: { id: existing.id }, data: updateData })
      : await this.prisma.lead.create({ data: createData });

    return {
      lead: toRecord(row),
      previousScore,
      becameHot,
      meaningfulUpgrade: meaningfulUpgrade && scoreChanged,
      scoreChanged,
    };
  }

  async setStatus(
    tenantId: string,
    leadId: string,
    status: LeadPipelineStatusValue,
  ): Promise<boolean> {
    const res = await this.prisma.lead.updateMany({
      where: { id: leadId, tenantId },
      data: { status },
    });
    return res.count > 0;
  }

  async list(tenantId: string, filters: LeadListFilters): Promise<LeadRecord[]> {
    const rows = await this.prisma.lead.findMany({
      where: {
        tenantId,
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.score ? { score: filters.score } : {}),
        ...(filters.language ? { language: filters.language } : {}),
        ...(filters.from || filters.to
          ? {
              createdAt: {
                ...(filters.from ? { gte: filters.from } : {}),
                ...(filters.to ? { lte: filters.to } : {}),
              },
            }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: Math.min(Math.max(filters.limit ?? 50, 1), 200),
      skip: Math.max(filters.offset ?? 0, 0),
    });
    return rows.map(toRecord);
  }

  async get(tenantId: string, leadId: string): Promise<LeadRecord | null> {
    const row = await this.prisma.lead.findFirst({ where: { id: leadId, tenantId } });
    return row ? toRecord(row) : null;
  }

  async addNote(tenantId: string, leadId: string, body: string): Promise<{ id: string } | null> {
    const lead = await this.prisma.lead.findFirst({ where: { id: leadId, tenantId }, select: { id: true } });
    if (!lead) return null;
    const note = await this.prisma.leadNote.create({ data: { tenantId, leadId, body: body.slice(0, 4000) } });
    return { id: note.id };
  }

  async deleteByPhone(tenantId: string, phone: string): Promise<number> {
    const normalized = normalizePhone(phone);
    const res = await this.prisma.lead.deleteMany({ where: { tenantId, phone: normalized } });
    return res.count;
  }
}

function normalizePhone(value: string | null | undefined): string {
  if (!value) return '';
  const digits = value.replace(/[^\d+]/g, '').trim();
  return digits || value.trim();
}

function pickString(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t ? t : undefined;
}
function pickNumber(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}
function pickInt(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isInteger(v) ? v : undefined;
}
function pickBool(v: unknown): boolean | undefined {
  return typeof v === 'boolean' ? v : undefined;
}
function pickIntent(v: unknown): 'buy' | 'rent' | undefined {
  return v === 'buy' || v === 'rent' ? v : undefined;
}
function pickBuyerType(v: unknown): 'end_user' | 'investor' | undefined {
  return v === 'end_user' || v === 'investor' ? v : undefined;
}

/** Merge: only fill fields that are currently empty on the existing lead. */
function mergeLead(
  existing: Lead | null,
  input: LeadUpsertInput,
  phone: string,
): Record<string, unknown> {
  const cur = existing;
  const val = <T>(incoming: T | null | undefined, current: unknown): T | unknown | undefined => {
    if (current != null && !(typeof current === 'string' && current.trim() === '')) return current;
    if (incoming == null) return undefined;
    if (typeof incoming === 'string' && incoming.trim() === '') return undefined;
    return incoming;
  };
  return {
    intent: val(pickIntent(input.intent), cur?.intent),
    budgetMin: val(pickNumber(input.budgetMin), cur?.budgetMin?.toNumber()),
    budgetMax: val(pickNumber(input.budgetMax), cur?.budgetMax?.toNumber()),
    currency: val(pickString(input.currency), cur?.currency) ?? 'AED',
    area: val(pickString(input.area), cur?.area),
    bedrooms: val(pickInt(input.bedrooms), cur?.bedrooms),
    propertyType: val(pickString(input.propertyType), cur?.propertyType),
    timeline: val(pickString(input.timeline), cur?.timeline),
    buyerType: val(pickBuyerType(input.buyerType), cur?.buyerType),
    isInvestor: val(pickBool(input.isInvestor), cur?.isInvestor),
    name: val(pickString(input.name), cur?.name),
    language: val(pickString(input.language), cur?.language),
    listingOfInterest: val(pickString(input.listingOfInterest), cur?.listingOfInterest),
    phone,
  };
}

function buildMergeUpdate(
  existing: Lead | null,
  input: LeadUpsertInput,
  computed: { score: LeadScoreValue; reasons: string[] },
  flags: { becameHot: boolean; meaningfulUpgrade: boolean },
): Prisma.LeadUncheckedUpdateInput {
  const setIfEmpty = <T>(current: unknown, incoming: T | undefined): T | undefined => {
    if (current != null && !(typeof current === 'string' && (current as string).trim() === '')) return undefined;
    if (incoming == null) return undefined;
    if (typeof incoming === 'string' && incoming.trim() === '') return undefined;
    return incoming;
  };
  const data: Prisma.LeadUncheckedUpdateInput = {};
  const conv = pickString(input.conversationId);
  if (conv) data.conversationId = conv; // always associate latest conversation
  const intent = setIfEmpty(existing?.intent, pickIntent(input.intent));
  if (intent) data.intent = intent;
  const bmin = setIfEmpty(existing?.budgetMin, pickNumber(input.budgetMin));
  if (bmin != null) data.budgetMin = bmin;
  const bmax = setIfEmpty(existing?.budgetMax, pickNumber(input.budgetMax));
  if (bmax != null) data.budgetMax = bmax;
  const currency = setIfEmpty(existing?.currency, pickString(input.currency));
  if (currency) data.currency = currency;
  const area = setIfEmpty(existing?.area, pickString(input.area));
  if (area) data.area = area;
  const bedrooms = setIfEmpty(existing?.bedrooms, pickInt(input.bedrooms));
  if (bedrooms != null) data.bedrooms = bedrooms;
  const ptype = setIfEmpty(existing?.propertyType, pickString(input.propertyType));
  if (ptype) data.propertyType = ptype;
  const timeline = setIfEmpty(existing?.timeline, pickString(input.timeline));
  if (timeline) data.timeline = timeline;
  const btype = setIfEmpty(existing?.buyerType, pickBuyerType(input.buyerType));
  if (btype) data.buyerType = btype;
  const investor = setIfEmpty(existing?.isInvestor, pickBool(input.isInvestor));
  if (investor != null) data.isInvestor = investor;
  const name = setIfEmpty(existing?.name, pickString(input.name));
  if (name) data.name = name;
  const lang = setIfEmpty(existing?.language, pickString(input.language));
  if (lang) data.language = lang;
  if (!existing?.sourceChannel && input.sourceChannel) data.sourceChannel = input.sourceChannel;
  const loi = setIfEmpty(existing?.listingOfInterest, pickString(input.listingOfInterest));
  if (loi) data.listingOfInterest = loi;

  // Score always recomputed over merged state; never downgrade pipeline status.
  if (!existing || existing.score !== computed.score) {
    data.previousScore = existing?.score;
    data.score = computed.score;
    data.scoreUpdatedAt = new Date();
  }
  data.scoreReasons = computed.reasons as unknown as Prisma.InputJsonValue;
  if (flags.becameHot || flags.meaningfulUpgrade) {
    // markers for alert dedupe context can be read by alert service via returned flags
  }
  return data;
}

function toRecord(row: Lead): LeadRecord {
  const reasons = Array.isArray(row.scoreReasons)
    ? (row.scoreReasons.filter((r): r is string => typeof r === 'string') as string[])
    : [];
  return {
    id: row.id,
    tenantId: row.tenantId,
    conversationId: row.conversationId ?? undefined,
    intent: (row.intent ?? undefined) as LeadRecord['intent'],
    budgetMin: row.budgetMin != null ? Number(row.budgetMin) : undefined,
    budgetMax: row.budgetMax != null ? Number(row.budgetMax) : undefined,
    currency: row.currency,
    area: row.area ?? undefined,
    bedrooms: row.bedrooms ?? undefined,
    propertyType: row.propertyType ?? undefined,
    timeline: row.timeline ?? undefined,
    buyerType: (row.buyerType ?? undefined) as LeadRecord['buyerType'],
    isInvestor: row.isInvestor ?? undefined,
    name: row.name ?? undefined,
    phone: row.phone ?? undefined,
    language: row.language ?? undefined,
    sourceChannel: (row.sourceChannel ?? undefined) as LeadRecord['sourceChannel'],
    listingOfInterest: row.listingOfInterest ?? undefined,
    score: row.score as LeadRecord['score'],
    scoreReasons: reasons,
    previousScore: (row.previousScore ?? undefined) as LeadRecord['previousScore'],
    status: row.status as LeadRecord['status'],
    firstContactAt: row.firstContactAt?.toISOString(),
    createdAt: row.createdAt?.toISOString(),
    updatedAt: row.updatedAt?.toISOString(),
  };
}

// maskPhoneNumber imported for potential future logging; keep module side-effect free.
void maskPhoneNumber;
