/**
 * Local replay: simulates a customer conversation reaching hot status and
 * shows the resulting notification record(s) and rendered alert text.
 *
 * Usage:
 *   pnpm ts-node scripts/replay-hot-lead-alert.ts
 *
 * Requires DATABASE_URL and REDIS_URL pointing to running services (docker compose).
 * Does NOT send live WhatsApp/email; uses log channel by forcing config.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { computeLeadScore, resolveScoringConfig } from '../src/leads/lead-scoring';
import { renderAlert } from '../src/alerts/alert-renderer';

async function main() {
  const prisma = new PrismaClient();
  const tenantId = 'replay-tenant';
  const phone = '+971500009999';

  await prisma.notification.deleteMany({ where: { tenantId } });
  await prisma.lead.deleteMany({ where: { tenantId } });
  await prisma.conversation.deleteMany({ where: { tenantId } });
  await prisma.tenant.deleteMany({ where: { id: tenantId } });

  await prisma.tenant.create({
    data: {
      id: tenantId,
      slug: 'replay-tenant',
      name: 'Replay Agency',
      languages: ['en', 'ar'],
      timezone: 'Asia/Dubai',
      openingHours: {},
      escalation: {},
      alertConfig: {
        channelPreferences: ['log'],
        cooldownMinutes: 60,
        bypassQuietHoursForUrgent: true,
        agent: { whatsappNumber: '+971500000010', email: 'agent@example.com' },
      },
    },
  });
  const conv = await prisma.conversation.create({
    data: { tenantId, channel: 'whatsapp', channelContactRef: phone, language: 'en' },
  });

  // Simulate turn 1 (cold/warm signals building)
  const merged1 = { intent: 'buy', area: 'Dubai Marina', bedrooms: 2, budgetMax: 2500000, timeline: 'this month' } as any;
  const score1 = computeLeadScore(merged1, { inboundTurns: 2 }, resolveScoringConfig(undefined));
  console.log('Turn 1 score:', score1);

  // Simulate turn 2 reaching hot (viewing request + repeated engagement)
  const merged2 = { ...merged1, timeline: 'this week' } as any;
  const score2 = computeLeadScore(merged2, { viewingRequest: true, explicitViewingIntent: true, inboundTurns: 4, askedForHuman: false }, resolveScoringConfig(undefined));
  console.log('Turn 2 score:', score2);

  const lead = await prisma.lead.create({
    data: {
      tenantId,
      conversationId: conv.id,
      phone,
      intent: 'buy',
      area: 'Dubai Marina',
      bedrooms: 2,
      budgetMax: 2500000,
      currency: 'AED',
      timeline: 'this week',
      language: 'en',
      score: score2.score as any,
      scoreReasons: score2.reasons as any,
      status: 'new',
      firstContactAt: new Date(),
    },
  });

  const rendered = renderAlert({
    tenantId,
    conversationId: conv.id,
    lead: {
      id: lead.id, tenantId, conversationId: conv.id, intent: 'buy', area: 'Dubai Marina', bedrooms: 2,
      budgetMax: 2500000, currency: 'AED', timeline: 'this week', phone, language: 'en',
      score: score2.score as any, scoreReasons: score2.reasons, status: 'new',
    } as any,
    trigger: score2.score === 'hot' ? 'lead_hot' : 'lead_upgraded',
    why: `Score ${score2.score}: ${score2.reasons.join(', ')}`,
    lastMessageGist: 'I want to view a 2BR in Dubai Marina this week, budget 2.5M',
    customerPhone: phone,
    urgent: score2.score === 'hot',
  });

  const notif = await prisma.notification.create({
    data: {
      tenantId,
      leadId: lead.id,
      conversationId: conv.id,
      channel: 'log',
      trigger: score2.score === 'hot' ? 'lead_hot' : 'lead_upgraded',
      dedupeKey: `${tenantId}:${lead.id}:lead_hot:lead_hot`,
      status: 'queued',
      payload: { rendered, why: rendered.shortSummary } as any,
    },
  });

  console.log('\n=== RENDERED ALERT TEXT ===\n');
  console.log(rendered.text);
  console.log('\n=== NOTIFICATION RECORD ===');
  console.log(JSON.stringify({ id: notif.id, status: notif.status, channel: notif.channel, trigger: notif.trigger, dedupeKey: notif.dedupeKey, payload: notif.payload }, null, 2));

  await prisma.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
