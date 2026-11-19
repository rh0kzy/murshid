import { logger } from '../common/logger';

/**
 * Data-protection policy of a provider. `may-train-on-prompts` means prompts
 * (which contain real customer messages) may be retained for training; such a
 * provider is only ever acceptable for the clearly labelled demo tenant, or
 * when an operator deliberately sets the loud override env variable.
 */
export type DataPolicy = 'private' | 'may-train-on-prompts';

export interface DataPolicyEnv {
  MISTRAL_DATA_POLICY: DataPolicy;
  OPENAI_COMPATIBLE_DATA_POLICY: DataPolicy;
  OLLAMA_DATA_POLICY: DataPolicy;
  ALLOW_REAL_TENANT_DATA_ON_MAY_TRAIN_PROVIDERS: boolean;
}

export class DataPolicyViolationError extends Error {
  constructor(providerName: string) {
    super(
      `DATA POLICY BLOCK: provider "${providerName}" is flagged may-train-on-prompts. ` +
        'Sending real tenant messages to it is forbidden. Use a demo tenant, ' +
        'configure a private provider, or set ALLOW_REAL_TENANT_DATA_ON_MAY_TRAIN_PROVIDERS=true ' +
        'only if you have verified the provider contract in writing.',
    );
    this.name = 'DataPolicyViolationError';
  }
}

/** Resolve the policy for a configured provider name (fails closed on unknown). */
export function dataPolicyForProvider(providerName: string, env: DataPolicyEnv): DataPolicy {
  switch (providerName) {
    case 'mistral':
      return env.MISTRAL_DATA_POLICY;
    case 'openai-compatible':
      return env.OPENAI_COMPATIBLE_DATA_POLICY;
    case 'ollama':
      return env.OLLAMA_DATA_POLICY;
    default:
      throw new Error(`Unknown provider "${providerName}" has no data policy configured`);
  }
}

export interface DataPolicyCheck {
  providerName: string;
  policy: DataPolicy;
  isDemoTenant: boolean;
  allowRealTenantOverride: boolean;
}

/** Throw when a may-train provider would receive real tenant data. */
export function assertDataPolicyAllowed(check: DataPolicyCheck): void {
  if (check.policy !== 'may-train-on-prompts') return;
  if (check.isDemoTenant || check.allowRealTenantOverride) return;
  const error = new DataPolicyViolationError(check.providerName);
  logger.error({
    msg: 'data policy blocked an LLM call',
    provider: check.providerName,
    policy: check.policy,
    isDemoTenant: check.isDemoTenant,
    reason: error.message,
  });
  throw error;
}
