import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * AES-256-GCM envelope encryption for channel credentials at rest.
 * Storage format (JSON column): { v, iv, tag, data } — all base64.
 */

const VERSION = 1;
const ALGORITHM = 'aes-256-gcm';

export interface EncryptedBlob {
  v: number;
  iv: string;
  tag: string;
  data: string;
}

/** Accepts hex (64 chars) or base64; returns the raw 32-byte key. Mirrors env validation. */
export function decodeKey(value: string): Buffer {
  const hex = /^[0-9a-fA-F]{64}$/.test(value) ? Buffer.from(value, 'hex') : null;
  const decoded = hex ?? Buffer.from(value, 'base64');
  if (decoded.length !== 32) {
    throw new Error('Encryption key must decode to exactly 32 bytes');
  }
  return decoded;
}

/** Derive the exact 32-byte key from any normalized input (used across modules). */
export function resolveEncryptionKey(envValue: string): Buffer {
  return /^[0-9a-fA-F]{64}$/.test(envValue) ? Buffer.from(envValue, 'hex') : decodeKey(envValue);
}

export function encryptJson(key: Buffer, plaintext: Record<string, unknown>): EncryptedBlob {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const data = Buffer.concat([
    cipher.update(Buffer.from(JSON.stringify(plaintext), 'utf8')),
    cipher.final(),
  ]);
  return {
    v: VERSION,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
}

export function decryptJson<T = Record<string, unknown>>(key: Buffer, blob: EncryptedBlob): T {
  if (blob.v !== VERSION) {
    throw new Error(`Unsupported encrypted blob version: ${String(blob.v)}`);
  }
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(blob.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(blob.tag, 'base64'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(blob.data, 'base64')),
    decipher.final(), // throws on tampered ciphertext (GCM auth failure)
  ]);
  return JSON.parse(plaintext.toString('utf8')) as T;
}

/** Stable non-reversible fingerprint of a secret, safe for log correlation. */
export function fingerprintSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex').slice(0, 8);
}
