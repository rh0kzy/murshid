import { Module } from '@nestjs/common';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { LlmModule } from '../llm/llm.module';
import { UsageModule } from '../usage/usage.module';
import { AreaResolverService } from './area-resolver.service';
import { ReplyEngineService } from './reply-engine.service';

/** Multilingual, grounded reply engine (understanding + generation + verifier). */
@Module({
  imports: [LlmModule, KnowledgeModule, UsageModule],
  providers: [ReplyEngineService, AreaResolverService],
  exports: [ReplyEngineService, AreaResolverService],
})
export class ReplyModule {}
