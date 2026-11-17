import { maskPhoneNumber } from '../common/pii';
import type { AlertContext, RenderedAlert } from './alert.types';

function clean(v: string | undefined | null, max = 120): string {
  if (!v) return '';
  return v.replace(/\s+/g, ' ').trim().slice(0, max);
}

function who(ctx: AlertContext): string {
  const name = clean(ctx.customerName ?? ctx.lead?.name, 60);
  const phone = ctx.customerPhone ?? ctx.lead?.phone;
  const masked = phone ? maskPhoneNumber(phone) : '';
  if (name && masked) return `${name} (${masked})`;
  if (name) return name;
  if (masked) return masked;
  return 'Unknown customer';
}

function wants(ctx: AlertContext): string {
  const l = ctx.lead;
  const parts: string[] = [];
  if (l?.intent) parts.push(l.intent === 'buy' ? 'Buy' : 'Rent');
  if (l?.bedrooms != null) parts.push(`${l.bedrooms}BR`);
  if (l?.propertyType) parts.push(clean(l.propertyType, 30));
  if (l?.area) parts.push(`in ${clean(l.area, 40)}`);
  if (l?.budgetMin != null || l?.budgetMax != null) {
    const cur = l.currency || 'AED';
    if (l.budgetMin != null && l.budgetMax != null) parts.push(`${l.budgetMin}-${l.budgetMax} ${cur}`);
    else parts.push(`${l.budgetMax ?? l.budgetMin} ${cur}`);
  }
  if (l?.listingOfInterest) parts.push(`listing ${clean(l.listingOfInterest, 30)}`);
  return parts.join(', ') || 'Property inquiry';
}

export function buildWaMeLink(phone: string | undefined | null): string | undefined {
  if (!phone) return undefined;
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.length < 6) return undefined;
  return `https://wa.me/${digits}`;
}

export function renderAlert(ctx: AlertContext): RenderedAlert {
  const whoStr = who(ctx);
  const what = wants(ctx);
  const timeline = clean(ctx.lead?.timeline, 40) || '—';
  const why = clean(ctx.why, 160) || 'Hot lead';
  const gist = clean(ctx.lastMessageGist, 140) || '—';
  const link = buildWaMeLink(ctx.customerPhone ?? ctx.lead?.phone);
  const shortSummary = `${what}${ctx.lead?.area ? '' : ''}`;

  const lines = [
    `🔥 ${triggerLabel(ctx.trigger)}: ${whoStr}`,
    `Wants: ${what}`,
    `Timeline: ${timeline}`,
    `Why: ${why}`,
    `Last msg: ${gist}`,
    link ? `Chat: ${link}` : undefined,
  ].filter(Boolean) as string[];

  const text = lines.join('\n');
  const subject = `${triggerLabel(ctx.trigger)} lead: ${clean(ctx.lead?.area || ctx.lead?.name || 'customer', 40)}`;

  // Template params (stable order): who, intent+what, budget, area, timeline, summary
  const budget =
    ctx.lead?.budgetMax != null || ctx.lead?.budgetMin != null
      ? `${ctx.lead?.budgetMax ?? ctx.lead?.budgetMin} ${ctx.lead?.currency || 'AED'}`
      : '—';
  const templateParams = [
    clean(whoStr, 60),
    clean(what, 60),
    clean(budget, 30),
    clean(ctx.lead?.area, 40) || '—',
    clean(timeline, 30),
    clean(why, 60),
  ];

  return { subject, text, templateParams, waMeLink: link, shortSummary };
}

function triggerLabel(trigger: string): string {
  switch (trigger) {
    case 'lead_hot':
      return 'Hot lead';
    case 'lead_upgraded':
      return 'Lead upgraded';
    case 'handoff':
      return 'Handoff';
    case 'viewing_request':
      return 'Viewing request';
    default:
      return 'Alert';
  }
}

export function renderTemplateText(params: string[]): string {
  // Generic fallback rendering matching documented template shape.
  const [who, what, budget, area, timeline, why] = params;
  return [
    `Murshid alert: ${who}`,
    `Wants: ${what}`,
    `Budget: ${budget} | Area: ${area}`,
    `Timeline: ${timeline}`,
    `Why: ${why}`,
  ].join('\n');
}
