import { webhookJobId } from './inbound-queue.producer';
import { embeddingJobId } from './embeddings-queue.producer';

describe('queue job idempotency keys', () => {
  it('derives a stable webhook job id from the envelope', () => {
    const job = { channel: 'whatsapp' as const, rawPayload: { id: 'wamid-1' }, receivedAt: 't1' };
    expect(webhookJobId(job)).toBe(webhookJobId({ ...job }));
    expect(webhookJobId(job)).not.toBe(webhookJobId({ ...job, rawPayload: { id: 'wamid-2' } }));
  });

  it('derives a stable embedding job id from tenant, kind and target', () => {
    const a = embeddingJobId({ kind: 'listing', tenantId: 't1', id: 'l1' });
    expect(a).toBe(embeddingJobId({ kind: 'listing', tenantId: 't1', id: 'l1' }));
    expect(a).not.toBe(embeddingJobId({ kind: 'listing', tenantId: 't2', id: 'l1' }));
  });
});
