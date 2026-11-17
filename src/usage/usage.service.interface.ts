/**
 * Per-tenant usage accounting (tokens, conversations, estimated cost).
 * Feeds future billing and per-tenant quotas — free tier today, metered later.
 */
export interface UsageRecordInput {
  kind: 'llm_completion' | 'llm_embedding' | 'conversation';
  tokensIn?: number;
  tokensOut?: number;
  model?: string;
  /** Cost estimate in USD computed from provider pricing at write time. */
  costEstimate?: number;
  conversationId?: string;
}

export interface UsageService {
  /** TODO(usage): write one usage_logs row; called after every LLM/embedding call. */
  record(tenantId: string, input: UsageRecordInput): Promise<void>;

  /** TODO(usage): aggregate for the current billing period. */
  monthlyTotal(tenantId: string): Promise<{
    tokensIn: number;
    tokensOut: number;
    costEstimate: number;
  }>;
}
