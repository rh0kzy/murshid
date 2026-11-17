import { parseEnv } from './env.schema';

const validEnv = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
};

describe('env schema validation', () => {
  it('parses a valid environment with defaults', () => {
    const env = parseEnv(validEnv);
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.LLM_PROVIDER).toBe('mistral');
    expect(env.MISTRAL_MODEL).toBe('mistral-small-latest');
  });

  it('fails fast with a clear error when DATABASE_URL is missing', () => {
    const { DATABASE_URL: _omit, ...rest } = validEnv;
    expect(() => parseEnv(rest)).toThrow(/DATABASE_URL is required/);
  });

  it('fails fast when REDIS_URL is missing', () => {
    const { REDIS_URL: _omit, ...rest } = validEnv;
    expect(() => parseEnv(rest)).toThrow(/REDIS_URL is required/);
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(() => parseEnv({ ...validEnv, NODE_ENV: 'staging' })).toThrow(
      /Invalid environment configuration/,
    );
  });

  it('rejects MISTRAL_API_KEY missing in production but allows it in development', () => {
    expect(() => parseEnv({ ...validEnv, NODE_ENV: 'production' })).toThrow(
      /MISTRAL_API_KEY is required when NODE_ENV=production/,
    );
    expect(() =>
      parseEnv({
        ...validEnv,
        NODE_ENV: 'production',
        MISTRAL_API_KEY: 'test-key',
      }),
    ).not.toThrow();
  });

  it('coerces PORT from a string', () => {
    expect(parseEnv({ ...validEnv, PORT: '4000' }).PORT).toBe(4000);
  });
});
