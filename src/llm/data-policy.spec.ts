import {
  DataPolicyViolationError,
  assertDataPolicyAllowed,
  dataPolicyForProvider,
} from './data-policy';
import type { DataPolicyEnv } from './data-policy';

const env: DataPolicyEnv = {
  MISTRAL_DATA_POLICY: 'private',
  OPENAI_COMPATIBLE_DATA_POLICY: 'may-train-on-prompts',
  OLLAMA_DATA_POLICY: 'private',
  ALLOW_REAL_TENANT_DATA_ON_MAY_TRAIN_PROVIDERS: false,
};

describe('data-policy guard', () => {
  it('allows a private provider for a real tenant', () => {
    expect(() =>
      assertDataPolicyAllowed({
        providerName: 'mistral',
        policy: 'private',
        isDemoTenant: false,
        allowRealTenantOverride: false,
      }),
    ).not.toThrow();
  });

  it('allows a may-train provider for a demo tenant', () => {
    expect(() =>
      assertDataPolicyAllowed({
        providerName: 'openai-compatible',
        policy: 'may-train-on-prompts',
        isDemoTenant: true,
        allowRealTenantOverride: false,
      }),
    ).not.toThrow();
  });

  it('blocks a may-train provider for a real tenant', () => {
    expect(() =>
      assertDataPolicyAllowed({
        providerName: 'openai-compatible',
        policy: 'may-train-on-prompts',
        isDemoTenant: false,
        allowRealTenantOverride: false,
      }),
    ).toThrow(DataPolicyViolationError);
  });

  it('the error names the provider and the danger', () => {
    try {
      assertDataPolicyAllowed({
        providerName: 'openai-compatible',
        policy: 'may-train-on-prompts',
        isDemoTenant: false,
        allowRealTenantOverride: false,
      });
      throw new Error('expected a violation');
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toMatch(/openai-compatible/);
      expect(message).toMatch(/may-train-on-prompts/);
      expect(message).toMatch(/demo tenant/i);
    }
  });

  it('allows a may-train provider for a real tenant only with the loud override', () => {
    expect(() =>
      assertDataPolicyAllowed({
        providerName: 'openai-compatible',
        policy: 'may-train-on-prompts',
        isDemoTenant: false,
        allowRealTenantOverride: true,
      }),
    ).not.toThrow();
  });

  it('maps configured provider names to their policy', () => {
    expect(dataPolicyForProvider('mistral', env)).toBe('private');
    expect(dataPolicyForProvider('openai-compatible', env)).toBe('may-train-on-prompts');
    expect(dataPolicyForProvider('ollama', env)).toBe('private');
  });

  it('rejects an unknown provider name', () => {
    expect(() => dataPolicyForProvider('unknown', env)).toThrow(/Unknown provider/);
  });
});
