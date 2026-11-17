import { Injectable } from '@nestjs/common';
import { NotImplementedError } from '../../common/not-implemented.error';
import type { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * Step 7 — final decision: send the reply on the originating channel, or
 * escalate to a human agent (hot lead, low confidence, off-hours).
 */
@Injectable()
export class ReplyOrHandoffStep implements PipelineStep {
  readonly name = 'reply-or-handoff';

  async execute(_context: PipelineContext): Promise<void> {
    // TODO(pipeline/reply): if draftReply && confidence >= threshold →
    // channelConnector.send(...) + usage logging. Else →
    // handoffService.raise(...) so the human agent is alerted.
    // TODO(leads): persist/update the qualification fields extracted here.
    throw new NotImplementedError('ReplyOrHandoffStep');
  }
}
