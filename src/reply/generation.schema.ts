import { z } from 'zod';
import { extractJsonObject } from './understanding.schema';

const GenerationSchema = z.object({
  reply: z.string().min(1),
  grounded: z.boolean().default(true),
});

export interface ParsedGeneration {
  reply: string;
  grounded: boolean;
}

/** Parse the generation JSON; null means the model broke the contract. */
export function parseGeneration(raw: string): ParsedGeneration | null {
  const json = extractJsonObject(raw);
  if (json === null) {
    // Tolerate a plain-text answer, but it must still pass the verifier.
    const text = raw.trim();
    return text ? { reply: text, grounded: true } : null;
  }
  const parsed = GenerationSchema.safeParse(json);
  if (!parsed.success) return null;
  return { reply: parsed.data.reply.trim(), grounded: parsed.data.grounded };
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
