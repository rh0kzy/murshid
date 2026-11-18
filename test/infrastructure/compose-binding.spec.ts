import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('dev compose port exposure', () => {
  const compose = readFileSync(resolve(process.cwd(), 'docker-compose.yml'), 'utf8');

  it.each([
    ['Postgres', '127.0.0.1:5432:5432'],
    ['Redis', '127.0.0.1:6379:6379'],
    ['app', '127.0.0.1:3000:3000'],
  ])('binds %s to localhost only', (_name, binding) => {
    expect(compose).toContain(binding);
  });

  it('does not publish any service on all interfaces', () => {
    expect(compose).not.toMatch(/-\s*['"]\d+:\d+['"]/);
  });
});
