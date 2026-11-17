import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Request/tenant correlation ids, propagated across the process (including
 * BullMQ callbacks) via AsyncLocalStorage. The structured logger mixes these
 * into every log line, so any record can be traced back to one request and
 * one tenant — a hard requirement in a multi-tenant system.
 */
export interface CorrelationContext {
  requestId: string;
  tenantId?: string;
  conversationId?: string;
}

class CorrelationStore {
  private readonly als = new AsyncLocalStorage<CorrelationContext>();

  run<T>(context: CorrelationContext, fn: () => T): T {
    return this.als.run(context, fn);
  }

  get(): CorrelationContext | undefined {
    return this.als.getStore();
  }

  /** Mutate the active context (e.g. once the tenant is resolved mid-request). */
  patch(patch: Partial<CorrelationContext>): void {
    const store = this.als.getStore();
    if (store) Object.assign(store, patch);
  }
}

export const correlation = new CorrelationStore();
