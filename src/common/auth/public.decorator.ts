import { SetMetadata } from '@nestjs/common';

/** Metadata key read by the global AdminApiKeyGuard. */
export const IS_PUBLIC_KEY = 'murshid:isPublic';

/**
 * Marks a route (or controller) as reachable without the admin API key.
 * Reserved for provider webhooks and health checks — everything else stays
 * closed by default (the guard fails closed when ADMIN_API_KEY is unset).
 */
export const Public = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_PUBLIC_KEY, true);
