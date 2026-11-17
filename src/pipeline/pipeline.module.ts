import { Module } from '@nestjs/common';
import { PipelineOrchestrator } from './pipeline.orchestrator';
import { ConfidenceCheckStep } from './steps/confidence-check.step';
import { DedupeStep } from './steps/dedupe.step';
import { LanguageDetectionStep } from './steps/language-detection.step';
import { ReplyOrHandoffStep } from './steps/reply-or-handoff.step';
import { RetrievalStep } from './steps/retrieval.step';
import { SentimentStep } from './steps/sentiment.step';
import { VoiceTranscriptionStep } from './steps/voice-transcription.step';

@Module({
  providers: [
    PipelineOrchestrator,
    DedupeStep,
    LanguageDetectionStep,
    VoiceTranscriptionStep,
    SentimentStep,
    RetrievalStep,
    ConfidenceCheckStep,
    ReplyOrHandoffStep,
  ],
  exports: [PipelineOrchestrator],
})
export class PipelineModule {}
