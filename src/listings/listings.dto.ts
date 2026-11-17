import { z } from 'zod';

/** Zod schema shared by the CRUD API and both import formats. */
export const ListingInputSchema = z.object({
  reference: z.string().min(1, 'reference is required').max(64),
  title: z.string().min(1, 'title is required').max(256),
  propertyType: z.string().min(1, 'propertyType is required (apartment, villa, office...)').max(64),
  purpose: z.enum(['sale', 'rent']),
  price: z.coerce.number().min(0, 'price must be >= 0'),
  currency: z.string().min(1).max(8).default('AED'),
  area: z.string().min(1, 'area is required').max(128),
  bedrooms: z.coerce.number().int().min(0).max(50).nullish(),
  sizeSqft: z.coerce.number().int().positive('sizeSqft must be > 0'),
  status: z.enum(['draft', 'active', 'reserved', 'sold', 'rented', 'archived']).default('active'),
  viewingAvailability: z.string().max(256).nullish(),
  paymentPlanNotes: z.string().max(1024).nullish(),
  photoUrl: z.string().url().nullish(),
  portalUrl: z.string().url().nullish(),
  description: z.string().min(1, 'description is required').max(8000),
  descriptionAr: z.string().max(8000).nullish(),
  descriptionEn: z.string().max(8000).nullish(),
});

export type ParsedListingInput = z.infer<typeof ListingInputSchema>;

/** Parse + validate one row; returns a readable error for the import report. */
export function parseListingRow(row: unknown): { ok: true; value: ParsedListingInput } | { ok: false; reason: string } {
  const parsed = ListingInputSchema.safeParse(row);
  if (parsed.success) return { ok: true, value: parsed.data };
  const first = parsed.error.issues[0];
  const path = first?.path?.join('.') ?? 'row';
  return { ok: false, reason: `${path}: ${first?.message ?? 'invalid row'}` };
}
