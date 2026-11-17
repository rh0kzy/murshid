import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../common/prisma.service';
import { LeadsService } from './leads.service';
import type { LeadPipelineStatusValue, LeadScoreValue } from './leads.types';

const statusSchema = z.object({
  status: z.enum(['new', 'contacted', 'viewing_booked', 'won', 'lost', 'spam']),
});
const noteSchema = z.object({ body: z.string().min(1).max(4000) });

@Controller('tenants/:tenantId/leads')
export class LeadsController {
  constructor(
    private readonly leads: LeadsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  async list(
    @Param('tenantId') tenantId: string,
    @Query('status') status?: string,
    @Query('score') score?: string,
    @Query('language') language?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.leads.list(tenantId, {
      status: isStatus(status) ? status : undefined,
      score: isScore(score) ? score : undefined,
      language: language || undefined,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }

  @Get(':leadId')
  async get(@Param('tenantId') tenantId: string, @Param('leadId') leadId: string) {
    const lead = await this.leads.get(tenantId, leadId);
    if (!lead) return { error: 'not_found' };
    const notes = await this.prisma.leadNote.findMany({
      where: { tenantId, leadId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    let timeline: Array<Record<string, unknown>> = [];
    if (lead.conversationId) {
      const msgs = await this.prisma.message.findMany({
        where: { tenantId, conversationId: lead.conversationId },
        orderBy: { createdAt: 'asc' },
        take: 200,
        select: { id: true, direction: true, type: true, body: true, createdAt: true, deliveryStatus: true },
      });
      timeline = msgs.map((m) => ({
        id: m.id,
        direction: m.direction,
        type: m.type,
        body: m.body,
        deliveryStatus: m.deliveryStatus,
        createdAt: m.createdAt,
      }));
    }
    return { lead, notes, timeline };
  }

  @Patch(':leadId/status')
  async updateStatus(
    @Param('tenantId') tenantId: string,
    @Param('leadId') leadId: string,
    @Body() body: unknown,
  ) {
    const parsed = statusSchema.parse(body);
    const ok = await this.leads.setStatus(tenantId, leadId, parsed.status as LeadPipelineStatusValue);
    return { ok };
  }

  @Post(':leadId/notes')
  async addNote(
    @Param('tenantId') tenantId: string,
    @Param('leadId') leadId: string,
    @Body() body: unknown,
  ) {
    const parsed = noteSchema.parse(body);
    const note = await this.leads.addNote(tenantId, leadId, parsed.body);
    if (!note) return { ok: false, error: 'not_found' };
    return { ok: true, note };
  }
}

function isStatus(v: unknown): v is LeadPipelineStatusValue {
  return v === 'new' || v === 'contacted' || v === 'viewing_booked' || v === 'won' || v === 'lost' || v === 'spam';
}
function isScore(v: unknown): v is LeadScoreValue {
  return v === 'cold' || v === 'warm' || v === 'hot';
}
