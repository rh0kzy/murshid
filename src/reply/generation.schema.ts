import { z } from 'zod';
import { INSUFFICIENT_GROUNDING_MARKER } from './prompts/generation.v2';
import { extractJsonObject } from './understanding.schema';

const GenerationSchema = z.object({
  reply: z.string().min(1),
  grounded: z.boolean().default(true),
});

export interface ParsedGeneration {
  reply: string;
  grounded: boolean;
}

/**
 * Parse the generation step. v2 asks for PLAIN TEXT because a WhatsApp reply is
 * plain text; JSON is only accepted for backwards compatibility (older prompts
 * or a model that ignores the contract). Invalid/truncated JSON is rejected
 * instead of being sent as-is, so the retry and safe fallback still apply.
 */
export function parseGeneration(raw: string): ParsedGeneration | null {
  const text = raw.trim();
  if (!text) return null;

  // The marker is the plain-text equivalent of {"grounded": false}.
  if (text.includes(INSUFFICIENT_GROUNDING_MARKER)) {
    return { reply: '', grounded: false };
  }

  const fenced = /^```(?:json|text)?\s*([\s\S]*?)\s*```$/i.exec(text);
  const candidate = (fenced?.[1] ?? text).trim();
  if (!candidate) return null;

  if (looksLikeReplyJson(candidate)) {
    const json = extractJsonObject(candidate);
    if (json === null) return null;
    const normalized = normalizeGenerationKeys(json);
    // An explicit "not grounded" with an empty reply is a safe handoff signal,
    // not a generation failure.
    if (
      normalized !== null &&
      typeof normalized === 'object' &&
      (normalized as Record<string, unknown>)['grounded'] === false &&
      !String((normalized as Record<string, unknown>)['reply'] ?? '').trim()
    ) {
      return { reply: '', grounded: false };
    }
    const parsed = GenerationSchema.safeParse(normalized);
    if (!parsed.success) return null;
    return { reply: parsed.data.reply.trim(), grounded: parsed.data.grounded };
  }

  return { reply: candidate, grounded: true };
}

/**
 * Gemini sometimes names the field "response" (observed with the old JSON
 * generation prompt). Accept only known reply-bearing keys; everything else
 * stays a contract violation and goes through the retry/fallback path.
 */
function normalizeGenerationKeys(json: unknown): unknown {
  if (json === null || typeof json !== 'object' || Array.isArray(json)) return json;
  const source = json as Record<string, unknown>;
  if (typeof source['reply'] === 'string' && source['reply'].trim()) return source;
  for (const key of ['response', 'text', 'message', 'answer'] as const) {
    if (typeof source[key] === 'string' && (source[key] as string).trim()) {
      return { ...source, reply: source[key] };
    }
  }
  return source;
}

function looksLikeReplyJson(value: string): boolean {
  if (value.startsWith('{') || value.startsWith('[')) return true;
  // Prose before a JSON object ("Here is the reply: {...}").
  return /\{\s*"reply"\s*:/i.test(value);
}

/** WhatsApp plain text: strip markdown noise and cap the length. */
export function sanitizeReply(raw: string, maxChars: number): string {
  let text = raw
    .replace(/\r/g, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/[*_~#>]+/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  if (text.length > maxChars) {
    text = text.slice(0, maxChars).trimEnd();
  }
  return text;
}
