import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module';
import { ConversationsModule } from '../conversations/conversations.module';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { UsageModule } from '../usage/usage.module';
import { PipelineOrchestrator } from './pipeline.orchestrator';
import { ConfidenceCheckStep } from './steps/confidence-check.step';
import { DedupeStep } from './steps/dedupe.step';
import { LanguageDetectionStep } from './steps/language-detection.step';
import { ReplyOrHandoffStep } from './steps/reply-or-handoff.step';
import { RetrievalStep } from './steps/retrieval.step';
import { SentimentStep } from './steps/sentiment.step';
import { VoiceTranscriptionStep } from './steps/voice-transcription.step';

@Module({
  imports: [ChannelsModule, ConversationsModule, KnowledgeModule, UsageModule],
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
