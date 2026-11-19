export { buildUnderstandingPrompt, UNDERSTANDING_PROMPT_VERSION } from './understanding.v1';
export { buildGenerationPrompt, GENERATION_PROMPT_VERSION } from './generation.v1';
export { PROMPT_SENTINEL, createPromptNonce, strictJsonMessage } from './prompt-utils';

export const PROMPT_VERSIONS = {
  understanding: 'understanding.v1',
  generation: 'generation.v1',
} as const;
