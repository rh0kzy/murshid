import { Inject, Injectable } from '@nestjs/common';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { MistralProvider } from './mistral.provider';
import type { LlmProvider } from './llm-provider.interface';

/**
 * Chooses the LLM provider from configuration (LLM_PROVIDER). Adding a
 * provider = implement LlmProvider + one line here.
 */
@Injectable()
export class LlmFactory {
  constructor(
    private readonly mistral: MistralProvider,
    @Inject(ENV) private readonly env: Env,
  ) {}

  create(): LlmProvider {
    switch (this.env.LLM_PROVIDER) {
      case 'mistral':
        return this.mistral;
    }
  }
}
