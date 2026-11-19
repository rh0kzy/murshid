import { resolveTenantArg } from '../scripts/script-tenant';
import { DEMO_SLUG } from '../scripts/seed-demo';

const DEFAULT = DEMO_SLUG;

describe('script tenant argument', () => {
  it('defaults to the demo tenant when no --tenant is given', () => {
    expect(resolveTenantArg([], DEFAULT)).toBe(DEFAULT);
    expect(resolveTenantArg(['--all'], DEFAULT)).toBe(DEFAULT);
  });

  it('accepts --tenant <id-or-slug>', () => {
    expect(resolveTenantArg(['--tenant', 'real-agency'], DEFAULT)).toBe('real-agency');
  });

  it('accepts --tenant=<id-or-slug>', () => {
    expect(resolveTenantArg(['--tenant=real-agency'], DEFAULT)).toBe('real-agency');
  });

  it('rejects a missing --tenant value', () => {
    expect(() => resolveTenantArg(['--tenant'], DEFAULT)).toThrow(/--tenant requires a value/);
    expect(() => resolveTenantArg(['--tenant', '--all'], DEFAULT)).toThrow(/--tenant requires a value/);
  });

  it('rejects an empty --tenant= value', () => {
    expect(() => resolveTenantArg(['--tenant='], DEFAULT)).toThrow(/--tenant requires a value/);
  });
});
