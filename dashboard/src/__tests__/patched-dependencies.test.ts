import pkg from '../../package.json';

function atLeast(version: string, minimum: string): boolean {
  const parse = (v: string) => v.replace(/^[^\d]*/, '').split('.').map((p) => Number.parseInt(p, 10) || 0);
  const [a, b] = [parse(version), parse(minimum)];
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
}

describe('patched dashboard framework', () => {
  it('uses a Next.js release with the RCE advisories fixed', () => {
    expect(atLeast(pkg.dependencies.next, '15.5.28')).toBe(true);
  });

  it('keeps eslint-config-next on the same patched major', () => {
    expect(atLeast(pkg.devDependencies['eslint-config-next'], '15.5.28')).toBe(true);
  });
});
