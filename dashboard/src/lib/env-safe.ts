import 'server-only';
import { getEnv } from './env';

export function getEnvSafe(): { ok: boolean; error?: string } {
  try {
    getEnv();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'missing config' };
  }
}
