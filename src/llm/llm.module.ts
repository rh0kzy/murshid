import { Module } from '@nestjs/common';
import { LlmFactory } from './llm.factory';
import { MistralProvider } from './mistral.provider';

@Module({
  providers: [MistralProvider, LlmFactory],
  exports: [LlmFactory, MistralProvider],
})
export class LlmModule {}
