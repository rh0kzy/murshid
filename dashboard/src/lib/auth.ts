import 'server-only';
import bcrypt from 'bcryptjs';
import { getEnv } from './env';
import { checkRateLimit } from './rate-limit';

/** M3: Redis-backed, shared across restarts and dashboard instances. */
export async function verifyOperatorCredentials(
  username: string,
  password: string,
  clientIp = 'unknown',
): Promise<'ok' | 'invalid' | 'rate_limited'> {
  const env = getEnv();
  const rl = await checkRateLimit(`login:${username}:${clientIp}`, 5, 10 * 60 * 1000);
  if (!rl.ok) return 'rate_limited';
  if (username !== env.OPERATOR_USERNAME) return 'invalid';
  const ok = await bcrypt.compare(password, env.OPERATOR_PASSWORD_HASH);
  return ok ? 'ok' : 'invalid';
}
