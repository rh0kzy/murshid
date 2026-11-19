import { z } from 'zod';
import type {
  DetectedLanguage,
  DetectedScript,
  ReplyIntent,
  ReplySentiment,
} from './reply.types';

const nullableText = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => (typeof value === 'string' && value.trim() ? value.trim() : null));

const nullableNumber = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
      const parsed = Number(value.replace(/[,٬]/g, ''));
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  });

export const UnderstandingSchema = z.object({
  language: z.enum(['ar', 'en', 'fr', 'mixed', 'arabizi']).default('en'),
  script: z.enum(['arabic', 'latin', 'mixed']).default('latin'),
  intent: z
    .enum([
      'greeting',
      'property_inquiry',
      'price_question',
      'availability',
      'viewing_request',
      'faq_policy',
      'human_request',
      'complaint',
      'negotiation',
      'spam',
      'out_of_scope',
    ])
    .default('property_inquiry'),
  sentiment: z.enum(['positive', 'neutral', 'negative', 'angry']).default('neutral'),
  entities: z
    .object({
      purpose: z.enum(['buy', 'rent']).nullable().optional().default(null),
      budgetMin: nullableNumber,
      budgetMax: nullableNumber,
      currency: nullableText,
      bedrooms: nullableNumber,
      bedroomsExact: z.boolean().optional().default(true),
      area: nullableText,
      propertyType: nullableText,
    })
    .default(() => ({
      purpose: null,
      budgetMin: null,
      budgetMax: null,
      currency: null,
      bedrooms: null,
      bedroomsExact: true,
      area: null,
      propertyType: null,
    })),
  summary: z.string().max(1_200).optional().default(''),
  wantsHuman: z.boolean().optional().default(false),
  isComplaint: z.boolean().optional().default(false),
  negotiation: z.boolean().optional().default(false),
  legalTopic: z.boolean().optional().default(false),
  unclear: z.boolean().optional().default(false),
});

export type UnderstandingPayload = z.infer<typeof UnderstandingSchema>;

/**
 * JSON Schema sent to providers with native structured output (verified live on
 * Gemini's OpenAI-compatible endpoint). Required top-level keys stop the model
 * from omitting `language`/`intent` and silently getting schema defaults.
 */
export const UNDERSTANDING_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    language: { type: 'string', enum: ['ar', 'en', 'fr', 'mixed', 'arabizi'] },
    script: { type: 'string', enum: ['arabic', 'latin', 'mixed'] },
    intent: {
      type: 'string',
      enum: [
        'greeting',
        'property_inquiry',
        'price_question',
        'availability',
        'viewing_request',
        'faq_policy',
        'human_request',
        'complaint',
        'negotiation',
        'spam',
        'out_of_scope',
      ],
    },
    sentiment: { type: 'string', enum: ['positive', 'neutral', 'negative', 'angry'] },
    entities: {
      type: 'object',
      properties: {
        // Nullable types are required here: if a field is merely optional, the
        // model guesses (observed: purpose="rent" and budget=0 for a price
        // question), which wrongly filters retrieval.
        purpose: { type: ['string', 'null'], enum: ['buy', 'rent', null] },
        budgetMin: { type: ['number', 'null'] },
        budgetMax: { type: ['number', 'null'] },
        currency: { type: ['string', 'null'] },
        bedrooms: { type: ['number', 'null'] },
        bedroomsExact: { type: 'boolean' },
        area: { type: ['string', 'null'] },
        propertyType: { type: ['string', 'null'] },
      },
      required: [
        'purpose',
        'budgetMin',
        'budgetMax',
        'currency',
        'bedrooms',
        'bedroomsExact',
        'area',
        'propertyType',
      ],
      additionalProperties: false,
    },
    summary: { type: 'string' },
    wantsHuman: { type: 'boolean' },
    isComplaint: { type: 'boolean' },
    negotiation: { type: 'boolean' },
    legalTopic: { type: 'boolean' },
    unclear: { type: 'boolean' },
  },
  required: [
    'language',
    'script',
    'intent',
    'sentiment',
    'summary',
    'wantsHuman',
    'isComplaint',
    'negotiation',
    'legalTopic',
    'unclear',
  ],
  additionalProperties: false,
};

export interface ValidatedUnderstanding {
  language: DetectedLanguage;
  script: DetectedScript;
  intent: ReplyIntent;
  sentiment: ReplySentiment;
  entities: {
    purpose: 'buy' | 'rent' | null;
    budgetMin: number | null;
    budgetMax: number | null;
    currency: string | null;
    bedrooms: number | null;
    bedroomsExact: boolean;
    area: string | null;
    propertyType: string | null;
  };
  summary: string;
  wantsHuman: boolean;
  isComplaint: boolean;
  negotiation: boolean;
  legalTopic: boolean;
  unclear: boolean;
}

/** Extract the first JSON object from a model response (tolerates fences/prose). */
export function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

/** Validate a raw understanding response; null means "use the safe fallback". */
export function parseUnderstanding(raw: string): ValidatedUnderstanding | null {
  const json = extractJsonObject(raw);
  if (json === null) return null;
  const parsed = UnderstandingSchema.safeParse(json);
  if (!parsed.success) return null;
  const data = parsed.data;
  return {
    language: data.language,
    script: data.script,
    intent: data.intent,
    sentiment: data.sentiment,
    entities: {
      purpose: data.entities.purpose ?? null,
      budgetMin: data.entities.budgetMin ?? null,
      budgetMax: data.entities.budgetMax ?? null,
      currency: data.entities.currency ?? null,
      bedrooms: data.entities.bedrooms ?? null,
      bedroomsExact: data.entities.bedroomsExact,
      area: data.entities.area ?? null,
      propertyType: data.entities.propertyType ?? null,
    },
    summary: data.summary.trim().slice(0, 600),
    wantsHuman: data.wantsHuman,
    isComplaint: data.isComplaint,
    negotiation: data.negotiation,
    legalTopic: data.legalTopic,
    unclear: data.unclear,
  };
}
