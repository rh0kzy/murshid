import { parseEnv } from '../config/env.schema';
import { WhatsAppConnector } from './whatsapp.connector';

const env = {
  WHATSAPP_VERIFY_TOKEN: 'verify-token-123',
  WHATSAPP_APP_SECRET: 'secret',
  WHATSAPP_API_VERSION: 'v23.0',
  GRAPH_API_BASE_URL: 'https://graph.facebook.com',
} as never;

function connector() {
  return new WhatsAppConnector(env, {} as never, {} as never);
}

describe('webhook verification token', () => {
  it('accepts the exact token and echoes the challenge', () => {
    const result = connector().verifyWebhook({
      'hub.mode': 'subscribe',
      'hub.verify_token': 'verify-token-123',
      'hub.challenge': 'challenge-xyz',
    });
    expect(result).toEqual({ ok: true, challenge: 'challenge-xyz' });
  });

  it('rejects a token with a different suffix', () => {
    const result = connector().verifyWebhook({
      'hub.mode': 'subscribe',
      'hub.verify_token': 'verify-token-124',
      'hub.challenge': 'challenge-xyz',
    });
    expect(result.ok).toBe(false);
  });
});

describe('trust proxy configuration', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@localhost/db',
    REDIS_URL: 'redis://localhost:6379',
    ENCRYPTION_KEY: 'a'.repeat(64),
  };

  it('defaults to loopback so req.ip is correct locally', () => {
    expect(parseEnv(base).TRUST_PROXY).toBe('loopback');
  });

  it('accepts an explicit proxy hop count for tunnels', () => {
    expect(parseEnv({ ...base, TRUST_PROXY: '2' }).TRUST_PROXY).toBe(2);
  });

  it('accepts false when no proxy is in front', () => {
    expect(parseEnv({ ...base, TRUST_PROXY: 'false' }).TRUST_PROXY).toBe(false);
  });

  it('requires the verify token in production', () => {
    expect(() =>
      parseEnv({
        ...base,
        NODE_ENV: 'production',
        MISTRAL_API_KEY: 'k',
        WHATSAPP_APP_SECRET: 's',
        ADMIN_API_KEY: 'a'.repeat(32),
      }),
    ).toThrow(/WHATSAPP_VERIFY_TOKEN is required when NODE_ENV=production/);
  });
});
