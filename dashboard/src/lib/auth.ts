import 'server-only';
import bcrypt from 'bcryptjs';
import { getEnv } from './env';
import { checkRateLimit } from './rate-limit';

export async function verifyOperatorCredentials(username: string, password: string): Promise<'ok' | 'invalid' | 'rate_limited'> {
  const env = getEnv();
  const rl = checkRateLimit(`login:${username}`, 5, 10 * 60 * 1000);
  if (!rl.ok) return 'rate_limited';
  if (username !== env.OPERATOR_USERNAME) return 'invalid';
  const ok = await bcrypt.compare(password, env.OPERATOR_PASSWORD_HASH);
  return ok ? 'ok' : 'invalid';
}
