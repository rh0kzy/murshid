import { Injectable } from '@nestjs/common';
import type { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * Step 3 — voice transcription (voice notes are the norm on WhatsApp in the Gulf).
 * Pass-through stub: the media id + mime type are already persisted; the
 * pipeline continues while transcription is not implemented.
 */
@Injectable()
export class VoiceTranscriptionStep implements PipelineStep {
  readonly name = 'voice-transcription';

  async execute(_context: PipelineContext): Promise<void> {
    // TODO(pipeline/voice): for audio messages, download the media via the
    // Graph media endpoint (using tenant credentials), transcribe it, and
    // set the transcript on the message row so downstream steps see text.
  }
}
