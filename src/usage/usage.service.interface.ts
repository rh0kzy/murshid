/**
 * Per-tenant usage accounting (tokens, conversations, estimated cost).
 * Feeds future billing and per-tenant quotas — free tier today, metered later.
 */
export interface UsageRecordInput {
  kind: 'llm_completion' | 'llm_embedding' | 'conversation' | 'message';
  tokensIn?: number;
  tokensOut?: number;
  model?: string;
  /** Cost estimate in USD computed from provider pricing at write time. */
  costEstimate?: number;
  conversationId?: string;
  /** Pipeline step that produced the usage: understanding | generation. */
  step?: string;
  /** Wall-clock latency of that step, in milliseconds. */
  latencyMs?: number;
}

export interface UsageService {
  /** Write one usage_logs row. Non-fatal: accounting never breaks the flow. */
  record(tenantId: string, input: UsageRecordInput): Promise<void>;

  /** Aggregate for the current billing period. */
  monthlyTotal(tenantId: string): Promise<{
    tokensIn: number;
    tokensOut: number;
    costEstimate: number;
  }>;
}
