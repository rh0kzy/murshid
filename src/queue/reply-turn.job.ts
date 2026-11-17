import type { ChannelName } from '../channels/channel-connector.interface';

/**
 * Debounced reply turn. One job per burst of rapid customer messages: the
 * worker re-checks the latest inbound timestamp and only claims messages once
 * the tenant's debounce window has elapsed.
 */
export interface ReplyTurnJob {
  tenantId: string;
  conversationId: string;
  channel: ChannelName;
  accountRef: string;
  senderRef: string;
  /** Latest persisted inbound message id at scheduling time. */
  latestMessageId: string;
  /** Number of scheduling rounds, a hard stop against infinite re-queues. */
  round?: number;
}
