/**
 * Defensive helper: pull the account reference (Meta `phone_number_id`) out of
 * an already signature-verified webhook body. It is used only as a rate-limit
 * key, never for tenant resolution or trust decisions.
 */
export function extractAccountRef(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const entries = (payload as Record<string, unknown>)['entry'];
  if (!Array.isArray(entries)) return undefined;
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const changes = (entry as Record<string, unknown>)['changes'];
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      if (!change || typeof change !== 'object') continue;
      const value = (change as Record<string, unknown>)['value'];
      if (!value || typeof value !== 'object') continue;
      const metadata = (value as Record<string, unknown>)['metadata'];
      if (!metadata || typeof metadata !== 'object') continue;
      const id = (metadata as Record<string, unknown>)['phone_number_id'];
      if (typeof id === 'string' && id.length > 0) return id;
    }
  }
  return undefined;
}
