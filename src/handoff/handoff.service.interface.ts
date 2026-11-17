import type { RaiseHandoffInput } from './handoff.types';
import type { HandoffRecord } from './handoff.types';

export interface HandoffService {
  /** TODO(handoff): create the record + notify the tenant's agent (channel TBD). */
  raise(tenantId: string, input: RaiseHandoffInput): Promise<HandoffRecord>;
}
