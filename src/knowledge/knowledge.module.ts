import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module';
import { UsageModule } from '../usage/usage.module';
import { KnowledgeService } from './knowledge.service';

@Module({
  imports: [LlmModule, UsageModule],
  providers: [KnowledgeService],
  exports: [KnowledgeService],
})
export class KnowledgeModule {}
