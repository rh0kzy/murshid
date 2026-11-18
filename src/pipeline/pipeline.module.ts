import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module';
import { ConversationsModule } from '../conversations/conversations.module';
import { HandoffModule } from '../handoff/handoff.module';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { LeadsModule } from '../leads/leads.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReplyModule } from '../reply/reply.module';
import { UsageModule } from '../usage/usage.module';
import { PipelineOrchestrator } from './pipeline.orchestrator';
import { BudgetGuardStep } from './steps/budget-guard.step';
import { DedupeStep } from './steps/dedupe.step';
import { ReplyEngineStep } from './steps/reply-engine.step';
import { ReplyOrHandoffStep } from './steps/reply-or-handoff.step';
import { StateGuardStep } from './steps/state-guard.step';

@Module({
  imports: [
    ChannelsModule,
    ConversationsModule,
    HandoffModule,
    KnowledgeModule,
    LeadsModule,
    NotificationsModule,
    ReplyModule,
    UsageModule,
  ],
  providers: [
    PipelineOrchestrator,
    DedupeStep,
    StateGuardStep,
    BudgetGuardStep,
    ReplyEngineStep,
    ReplyOrHandoffStep,
  ],
  exports: [PipelineOrchestrator],
})
export class PipelineModule {}
