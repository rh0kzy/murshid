import type { RaiseHandoffInput } from './handoff.types';
import type { HandoffRecord } from './handoff.types';

export interface HandoffService {
  raise(tenantId: string, input: RaiseHandoffInput): Promise<HandoffRecord>;
  close(tenantId: string, handoffId: string): Promise<boolean>;
  list(tenantId: string, status?: 'open' | 'acknowledged' | 'resolved'): Promise<HandoffRecord[]>;
}
