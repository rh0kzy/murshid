import { isInQuietHours, resolveAlertConfig } from './alert.config';

describe('alert config & quiet hours', () => {
  it('resolves defaults', () => {
    const c = resolveAlertConfig(null, 'Asia/Dubai');
    expect(c.cooldownMinutes).toBe(60);
    expect(c.channelPreferences.length).toBeGreaterThan(0);
    expect(c.agentWhatsAppCommandsEnabled).toBe(false);
  });

  it('detects quiet hours in overnight window (timezone aware)', () => {
    const cfg = { timezone: 'UTC', days: [0,1,2,3,4,5,6], start: '22:00', end: '08:00', enabled: true };
    // 23:30 UTC is inside 22:00-08:00
    expect(isInQuietHours(cfg, new Date('2026-01-05T23:30:00Z'))).toBe(true);
    // 03:00 UTC inside
    expect(isInQuietHours(cfg, new Date('2026-01-06T03:00:00Z'))).toBe(true);
    // 12:00 UTC outside
    expect(isInQuietHours(cfg, new Date('2026-01-06T12:00:00Z'))).toBe(false);
  });

  it('bypass flag is represented in config for urgent leads/human requests', () => {
    const c = resolveAlertConfig({ bypassQuietHoursForUrgent: true }, 'UTC');
    expect(c.bypassQuietHoursForUrgent).toBe(true);
  });
});
