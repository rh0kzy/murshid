import {
  CUSTOMER_SERVICE_WINDOW_HOURS,
  isWithinCustomerServiceWindow,
} from './conversations.service.interface';

const NOW = new Date('2026-11-17T12:00:00Z');
const hoursAgo = (h: number): Date => new Date(NOW.getTime() - h * 3_600_000);

describe('24-hour customer service window', () => {
  it('allows free-form replies within 24h of the last inbound message', () => {
    expect(isWithinCustomerServiceWindow(hoursAgo(1), NOW)).toBe(true);
    expect(isWithinCustomerServiceWindow(hoursAgo(23), NOW)).toBe(true);
    expect(isWithinCustomerServiceWindow(hoursAgo(24), NOW)).toBe(true); // boundary inclusive
  });

  it('blocks free-form replies outside 24h', () => {
    expect(isWithinCustomerServiceWindow(hoursAgo(25), NOW)).toBe(false);
    expect(isWithinCustomerServiceWindow(hoursAgo(72), NOW)).toBe(false);
  });

  it('blocks when there is no inbound message yet', () => {
    expect(isWithinCustomerServiceWindow(null, NOW)).toBe(false);
    expect(isWithinCustomerServiceWindow(undefined, NOW)).toBe(false);
  });

  it('treats future timestamps (clock skew) as inside the window', () => {
    expect(isWithinCustomerServiceWindow(new Date(NOW.getTime() + 60_000), NOW)).toBe(true);
  });

  it('uses a 24-hour window', () => {
    expect(CUSTOMER_SERVICE_WINDOW_HOURS).toBe(24);
  });
});
