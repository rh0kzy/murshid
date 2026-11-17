import { randomBytes } from 'node:crypto';
import { decodeKey, decryptJson, encryptJson, resolveEncryptionKey } from './encryption';

const KEY = Buffer.alloc(32, 7);

describe('encryption (AES-256-GCM)', () => {
  it('round-trips JSON', () => {
    const blob = encryptJson(KEY, { accessToken: 'EAAG-secret', appSecret: 'xyz' });
    expect(blob.v).toBe(1);
    const decrypted = decryptJson<{ accessToken: string; appSecret: string }>(KEY, blob);
    expect(decrypted.accessToken).toBe('EAAG-secret');
    expect(decrypted.appSecret).toBe('xyz');
  });

  it('never stores plaintext in the blob', () => {
    const blob = encryptJson(KEY, { accessToken: 'plaintext-token-value' });
    expect(JSON.stringify(blob)).not.toContain('plaintext-token-value');
  });

  it('uses a random IV (same plaintext → different ciphertext)', () => {
    const a = encryptJson(KEY, { accessToken: 'same' });
    const b = encryptJson(KEY, { accessToken: 'same' });
    expect(a.data).not.toBe(b.data);
    expect(a.iv).not.toBe(b.iv);
  });

  it('throws on tampered ciphertext (auth tag mismatch)', () => {
    const blob = encryptJson(KEY, { accessToken: 'secret' });
    const tampered = { ...blob, data: Buffer.from('tampered').toString('base64') };
    expect(() => decryptJson(KEY, tampered)).toThrow();
  });

  it('throws with the wrong key', () => {
    const blob = encryptJson(KEY, { accessToken: 'secret' });
    expect(() => decryptJson(Buffer.alloc(32, 9), blob)).toThrow();
  });

  describe('key handling', () => {
    it('decodes 64-char hex to 32 bytes', () => {
      expect(decodeKey(randomBytes(32).toString('hex')).length).toBe(32);
    });
    it('decodes base64 to 32 bytes', () => {
      expect(decodeKey(randomBytes(32).toString('base64')).length).toBe(32);
    });
    it('rejects keys that do not decode to 32 bytes', () => {
      expect(() => decodeKey(Buffer.alloc(16).toString('hex'))).toThrow(/32 bytes/);
      expect(() => decodeKey('not-a-key!!')).toThrow(/32 bytes/);
    });
    it('resolveEncryptionKey accepts both formats', () => {
      const hex = randomBytes(32).toString('hex');
      expect(resolveEncryptionKey(hex).length).toBe(32);
      expect(resolveEncryptionKey(Buffer.from(hex, 'hex').toString('base64')).length).toBe(32);
    });
  });
});
