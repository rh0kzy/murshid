import { Injectable } from '@nestjs/common';
import { correlation } from '../common/correlation';
import type { PipelineContext } from './pipeline-step.interface';
import { PipelineStep } from './pipeline-step.interface';
import { runPipelineSteps } from './pipeline.runner';
import { ConfidenceCheckStep } from './steps/confidence-check.step';
import { DedupeStep } from './steps/dedupe.step';
import { LanguageDetectionStep } from './steps/language-detection.step';
import { ReplyOrHandoffStep } from './steps/reply-or-handoff.step';
import { RetrievalStep } from './steps/retrieval.step';
import { SentimentStep } from './steps/sentiment.step';
import { VoiceTranscriptionStep } from './steps/voice-transcription.step';

/**
 * Ordered inbound pipeline:
 * dedupe → language detection → voice transcription → sentiment →
 * retrieval → confidence check → reply or handoff.
 *
 * The order is fixed by constructor injection (order is part of the
 * contract, not discovered dynamically). No business logic lives here:
 * steps are injected services and this class only sequences them (see
 * pipeline.runner.ts) and attaches correlation ids.
 */
@Injectable()
export class PipelineOrchestrator {
  private readonly steps: readonly PipelineStep[];

  constructor(
    dedupe: DedupeStep,
    languageDetection: LanguageDetectionStep,
    voiceTranscription: VoiceTranscriptionStep,
    sentiment: SentimentStep,
    retrieval: RetrievalStep,
    confidenceCheck: ConfidenceCheckStep,
    replyOrHandoff: ReplyOrHandoffStep,
  ) {
    this.steps = [
      dedupe,
      languageDetection,
      voiceTranscription,
      sentiment,
      retrieval,
      confidenceCheck,
      replyOrHandoff,
    ];
  }

  process(context: PipelineContext): Promise<void> {
    correlation.patch({
      tenantId: context.tenantId,
      conversationId: context.conversationId,
    });
    return runPipelineSteps(this.steps, context);
  }
}
