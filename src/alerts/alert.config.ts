export type AlertChannelName = 'whatsapp' | 'email' | 'log';

export interface QuietHoursConfig {
  /** IANA timezone; defaults to tenant timezone when omitted. */
  timezone?: string;
  /** 0=Sun..6=Sat (JS). e.g. [0,1,2,3,4,5,6] for every day. */
  days: number[];
  /** "HH:mm" 24h local time. */
  start: string;
  /** "HH:mm" 24h local time. */
  end: string;
  /** If false, quiet hours disabled. */
  enabled?: boolean;
}

export interface AlertScoringRef {
  // scoring config lives under alertConfig.scoring; resolved by leads/scoring module.
  [key: string]: unknown;
}

export interface WhatsAppTemplateConfig {
  name: string;
  language: string; // e.g. en_US, ar
  /** Optional explicit parameter order override; default uses standard order. */
  parameterOrder?: string[];
}

export interface AgentContactsConfig {
  /** Agent's WhatsApp number in international format. */
  whatsappNumber?: string;
  /** Agent email for SMTP delivery. */
  email?: string;
}

export interface AlertConfig {
  cooldownMinutes: number;
  quietHours?: QuietHoursConfig | null;
  /** Hot leads and explicit human requests bypass quiet hours when true. */
  bypassQuietHoursForUrgent: boolean;
  channelPreferences: AlertChannelName[];
  /** Agent contact details for delivery channels. */
  agent: AgentContactsConfig;
  /** Required for out-of-window WhatsApp alerts. */
  whatsappTemplate?: WhatsAppTemplateConfig | null;
  /** Tenant flag, default off. */
  agentWhatsAppCommandsEnabled: boolean;
  /** Scoring overrides (weights/thresholds) consumed by lead scoring. */
  scoring?: Record<string, unknown>;
}

export const DEFAULT_ALERT_CONFIG: AlertConfig = {
  cooldownMinutes: 60,
  quietHours: null,
  bypassQuietHoursForUrgent: true,
  channelPreferences: ['whatsapp', 'email', 'log'],
  agent: {},
  whatsappTemplate: null,
  agentWhatsAppCommandsEnabled: false,
};

function asString(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}
function asBool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}
function asInt(v: unknown, fallback: number, min: number, max: number): number {
  return typeof v === 'number' && Number.isFinite(v)
    ? Math.min(max, Math.max(min, Math.round(v)))
    : fallback;
}

export function resolveAlertConfig(raw: unknown, tenantTimezone?: string): AlertConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_ALERT_CONFIG, agent: {} };
  const o = raw as Record<string, unknown>;
  const agentRaw = (o['agent'] && typeof o['agent'] === 'object' ? o['agent'] : {}) as Record<string, unknown>;
  const rawPrefs = o['channelPreferences'];
  const prefs = Array.isArray(rawPrefs)
    ? (rawPrefs as unknown[]).filter(
        (c): c is AlertChannelName => c === 'whatsapp' || c === 'email' || c === 'log',
      )
    : DEFAULT_ALERT_CONFIG.channelPreferences;
  const qhRaw = o['quietHours'] && typeof o['quietHours'] === 'object' ? (o['quietHours'] as Record<string, unknown>) : null;
  let quietHours: QuietHoursConfig | null = null;
  if (qhRaw) {
    const days = Array.isArray(qhRaw['days'])
      ? (qhRaw['days'] as unknown[]).filter((d): d is number => typeof d === 'number' && d >= 0 && d <= 6)
      : [];
    const start = asString(qhRaw['start']) ?? '22:00';
    const end = asString(qhRaw['end']) ?? '08:00';
    quietHours = {
      timezone: asString(qhRaw['timezone']) ?? tenantTimezone,
      days: days.length ? days : [0, 1, 2, 3, 4, 5, 6],
      start,
      end,
      enabled: asBool(qhRaw['enabled'], true),
    };
  }
  const tplRaw = o['whatsappTemplate'] && typeof o['whatsappTemplate'] === 'object' ? (o['whatsappTemplate'] as Record<string, unknown>) : null;
  const whatsappTemplate = tplRaw && asString(tplRaw['name']) && asString(tplRaw['language'])
    ? {
        name: asString(tplRaw['name'])!,
        language: asString(tplRaw['language'])!,
        parameterOrder: Array.isArray(tplRaw['parameterOrder'])
          ? (tplRaw['parameterOrder'] as unknown[]).filter((p): p is string => typeof p === 'string')
          : undefined,
      }
    : null;

  return {
    cooldownMinutes: asInt(o['cooldownMinutes'], DEFAULT_ALERT_CONFIG.cooldownMinutes, 0, 7 * 24 * 60),
    quietHours,
    bypassQuietHoursForUrgent: asBool(
      o['bypassQuietHoursForUrgent'],
      DEFAULT_ALERT_CONFIG.bypassQuietHoursForUrgent,
    ),
    channelPreferences: prefs.length ? prefs : [...DEFAULT_ALERT_CONFIG.channelPreferences],
    agent: {
      whatsappNumber: asString(agentRaw['whatsappNumber']),
      email: asString(agentRaw['email']),
    },
    whatsappTemplate,
    agentWhatsAppCommandsEnabled: asBool(
      o['agentWhatsAppCommandsEnabled'],
      DEFAULT_ALERT_CONFIG.agentWhatsAppCommandsEnabled,
    ),
    scoring: o['scoring'] && typeof o['scoring'] === 'object' ? (o['scoring'] as Record<string, unknown>) : undefined,
  };
}

/** Returns whether `now` falls inside quiet hours for the configured timezone. */
export function isInQuietHours(config: QuietHoursConfig | null | undefined, now: Date = new Date()): boolean {
  if (!config || config.enabled === false) return false;
  const tz = config.timezone || 'UTC';
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hour12: false,
    }).formatToParts(now);
  } catch {
    return false;
  }
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const hour = parseInt(get('hour'), 10);
  const minute = parseInt(get('minute'), 10);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return false;
  const current = hour * 60 + minute;
  const sp = config.start.split(':');
  const ep = config.end.split(':');
  const sh = parseInt(sp[0] ?? '22', 10);
  const sm = parseInt(sp[1] ?? '0', 10);
  const eh = parseInt(ep[0] ?? '8', 10);
  const em = parseInt(ep[1] ?? '0', 10);
  const startM = (Number.isFinite(sh) ? sh : 22) * 60 + (Number.isFinite(sm) ? sm : 0);
  const endM = (Number.isFinite(eh) ? eh : 8) * 60 + (Number.isFinite(em) ? em : 0);
  // Day-of-week mapping from short name
  const wd = get('weekday');
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const day = map[wd] ?? now.getUTCDay();
  if (!config.days.includes(day)) return false;
  if (startM === endM) return false;
  if (startM < endM) return current >= startM && current < endM;
  // overnight window, e.g. 22:00-08:00
  return current >= startM || current < endM;
}
