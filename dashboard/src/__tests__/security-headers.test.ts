import config from '../../next.config.mjs';
import { buildContentSecurityPolicy } from '../lib/csp';

describe('dashboard security headers', () => {
  it('sends HSTS on every response', async () => {
    const headers = await (config as { headers: () => Promise<Array<{ headers: Array<{ key: string; value: string }> }>> }).headers();
    const all = headers.flatMap((rule) => rule.headers);
    const hsts = all.find((h) => h.key.toLowerCase() === 'strict-transport-security');
    expect(hsts?.value).toContain('max-age=');
    expect(hsts?.value).toContain('includeSubDomains');
  });

  it('builds a nonce-based strict CSP without unsafe-inline scripts', () => {
    const csp = buildContentSecurityPolicy('abc123');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' 'nonce-abc123'");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
  });
});
