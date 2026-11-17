import { Inject, Injectable } from '@nestjs/common';
import { decryptJson, encryptJson, resolveEncryptionKey } from '../common/encryption';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { PrismaService } from '../common/prisma.service';
import type { WhatsAppCredentials } from './channel-credentials.types';

/** Minimal structural type for the Prisma Json value. */
interface EncryptedBlobLike {
  v: number;
  iv: string;
  tag: string;
  data: string;
}

/**
 * Decrypts channel credentials at rest (AES-256-GCM). The plaintext token
 * exists only inside the request/task that uses it — never logged, never
 * serialized.
 */
@Injectable()
export class ChannelCredentialsService {
  private readonly key: Buffer;

  constructor(
    @Inject(ENV) env: Env,
    private readonly prisma: PrismaService,
  ) {
    this.key = resolveEncryptionKey(env.ENCRYPTION_KEY);
  }

  async getWhatsAppCredentials(tenantId: string): Promise<WhatsAppCredentials> {
    const row = await this.prisma.tenantChannel.findUnique({
      where: { tenantId_channel: { tenantId, channel: 'whatsapp' } },
      select: { credentials: true, status: true },
    });
    if (!row || row.status !== 'connected' || !row.credentials) {
      throw new Error(`No connected WhatsApp credentials for tenant ${tenantId}`);
    }
    return decryptJson<WhatsAppCredentials>(
      this.key,
      row.credentials as unknown as EncryptedBlobLike,
    );
  }

  /** Store credentials encrypted (used by the CLI helper and future admin UI). */
  async setWhatsAppCredentials(
    tenantId: string,
    credentials: WhatsAppCredentials,
  ): Promise<void> {
    const blob = encryptJson(this.key, credentials as unknown as Record<string, unknown>);
    const updated = await this.prisma.tenantChannel.updateMany({
      where: { tenantId, channel: 'whatsapp' },
      data: { credentials: blob as unknown as object, status: 'connected' },
    });
    if (updated.count === 0) {
      throw new Error(`No WhatsApp channel row for tenant ${tenantId} — seed or create it first`);
    }
  }
}
