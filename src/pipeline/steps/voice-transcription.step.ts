import { Injectable } from '@nestjs/common';
import { NotImplementedError } from '../../common/not-implemented.error';
import type { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * Step 3 — voice transcription (voice notes are the norm on WhatsApp in the Gulf).
 */
@Injectable()
export class VoiceTranscriptionStep implements PipelineStep {
  readonly name = 'voice-transcription';

  async execute(_context: PipelineContext): Promise<void> {
    // TODO(pipeline/voice): if the message has mediaUrl pointing to an
    // audio note, transcribe it and replace the empty text with the
    // transcript. Downstream steps only ever see text.
    throw new NotImplementedError('VoiceTranscriptionStep');
  }
}
