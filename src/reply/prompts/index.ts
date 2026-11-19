export { buildUnderstandingPrompt, UNDERSTANDING_PROMPT_VERSION } from './understanding.v1';
export {
  buildGenerationPrompt,
  GENERATION_PROMPT_VERSION,
  INSUFFICIENT_GROUNDING_MARKER,
} from './generation.v2';
export {
  PROMPT_SENTINEL,
  createPromptNonce,
  strictJsonMessage,
  strictPlainTextMessage,
} from './prompt-utils';

export const PROMPT_VERSIONS = {
  understanding: 'understanding.v1',
  generation: 'generation.v2',
} as const;
