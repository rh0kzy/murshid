import type { PrismaClient } from '@prisma/client';

/**
 * Shared tenant resolution for offline scripts. Defaults to the demo tenant
 * so a `may-train-on-prompts` provider (e.g. the configured Gemini endpoint)
 * passes the data-policy guard. An explicit --tenant may target any tenant —
 * the guard still decides whether a real tenant's data may be sent.
 */
export function resolveTenantArg(args: string[], defaultSlug: string): string {
  const inline = args.find((arg) => arg.startsWith('--tenant='));
  if (inline !== undefined) {
    const value = inline.slice('--tenant='.length);
    if (!value) throw new Error('--tenant requires a value (tenant id or slug)');
    return value;
  }
  const index = args.indexOf('--tenant');
  if (index < 0) return defaultSlug;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error('--tenant requires a value (tenant id or slug)');
  }
  return value;
}

/** Resolve a tenant id or slug; fail clearly instead of silently targeting the seed tenant. */
export async function findScriptTenant(
  prisma: PrismaClient,
  ref: string,
): Promise<{ id: string; slug: string; isDemo: boolean }> {
  const tenant = await prisma.tenant.findFirst({
    where: { OR: [{ id: ref }, { slug: ref }] },
    select: { id: true, slug: true, isDemo: true },
  });
  if (!tenant) {
    throw new Error(
      `Tenant "${ref}" not found. Load the demo data first (pnpm demo:load) ` +
        'or pass an existing tenant id/slug to --tenant.',
    );
  }
  return tenant;
}
