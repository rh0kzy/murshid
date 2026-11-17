import { Injectable } from '@nestjs/common';
import { logger } from '../../common/logger';
import { PipelineContext, PipelineStep } from '../pipeline-step.interface';

/**
 * Step 2 — language detection.
 *
 * TEMPORARY heuristic: Arabic when the text contains mostly Arabic-script
 * characters, English otherwise (mixed-script Gulf messages fall back to
 * English — the dominant business language). TODO(pipeline/language):
 * replace with a real detector covering ar/en/fr with mixed-script support,
 * constrained to the tenant's configured languages.
 */
@Injectable()
export class LanguageDetectionStep implements PipelineStep {
  readonly name = 'language-detection';

  async execute(context: PipelineContext): Promise<void> {
    const text = context.event.text;
    if (!text || text.length === 0) {
      // Voice notes before transcription carry no text yet.
      context.language = 'en';
      return;
    }
    context.language = detectLanguageTemporarily(text);
    logger.debug({ msg: 'language detected', language: context.language });
  }
}

/** TEMPORARY — see class comment. Exported for unit tests. */
export function detectLanguageTemporarily(text: string): 'ar' | 'en' {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length === 0) return 'en';
  const arabicLetters = text.match(/[\u0600-\u06FF\u0750-\u077F]/gu) ?? [];
  return arabicLetters.length / letters.length >= 0.5 ? 'ar' : 'en';
}
