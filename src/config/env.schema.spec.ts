import { parseEnv } from './env.schema';

const validEnv = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  ENCRYPTION_KEY: 'a'.repeat(64),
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
    const prodBase = {
      ...validEnv,
      NODE_ENV: 'production',
      WHATSAPP_APP_SECRET: 'sig-secret',
      // L1: verify token is now required in production.
      WHATSAPP_VERIFY_TOKEN: 'verify-token',
      ADMIN_API_KEY: 'k'.repeat(32),
    };
    expect(() => parseEnv({ ...prodBase })).toThrow(
      /MISTRAL_API_KEY is required when NODE_ENV=production/,
    );
    expect(() =>
      parseEnv({
        ...prodBase,
        MISTRAL_API_KEY: 'test-key',
      }),
    ).not.toThrow();
  });

  it('requires a 32+ character ADMIN_API_KEY in production', () => {
    const prodBase = {
      ...validEnv,
      NODE_ENV: 'production',
      MISTRAL_API_KEY: 'test-key',
      WHATSAPP_APP_SECRET: 'sig-secret',
      // L1: required in production; included so this test targets the key length.
      WHATSAPP_VERIFY_TOKEN: 'verify-token',
    };
    expect(() => parseEnv(prodBase)).toThrow(
      /ADMIN_API_KEY is required when NODE_ENV=production/,
    );
    expect(() => parseEnv({ ...prodBase, ADMIN_API_KEY: 'too-short' })).toThrow(
      /Invalid environment configuration/,
    );
    expect(() => parseEnv({ ...prodBase, ADMIN_API_KEY: 'k'.repeat(32) })).not.toThrow();
  });

  it('rejects WHATSAPP_APP_SECRET missing in production', () => {
    expect(() =>
      parseEnv({
        ...validEnv,
        NODE_ENV: 'production',
        MISTRAL_API_KEY: 'k',
      }),
    ).toThrow(/WHATSAPP_APP_SECRET is required when NODE_ENV=production/);
  });

  it('rejects an ENCRYPTION_KEY that does not decode to 32 bytes', () => {
    expect(() => parseEnv({ ...validEnv, ENCRYPTION_KEY: 'a'.repeat(32) })).toThrow(
      /ENCRYPTION_KEY must decode to exactly 32 bytes/,
    );
  });

  it('coerces PORT from a string', () => {
    expect(parseEnv({ ...validEnv, PORT: '4000' }).PORT).toBe(4000);
  });
});
