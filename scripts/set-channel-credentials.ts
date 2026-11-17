/* eslint-disable no-console */
/**
 * CLI helper: store ENCRYPTED WhatsApp credentials for a tenant.
 *
 * Usage:
 *   ENCRYPTION_KEY=$(openssl rand -hex 32) \
 *   pnpm ts-node scripts/set-channel-credentials.ts \
 *     --tenant horizon-realty-dubai \
 *     --phone-number-id 123456789012345 \
 *     --access-token "EAAG..." \
 *     [--app-secret "abcdef1234567890"]
 *
 * The credentials are AES-256-GCM encrypted with ENCRYPTION_KEY before they
 * touch the database. Nothing sensitive is printed.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { Channel, PrismaClient } from '@prisma/client';
import { encryptJson, resolveEncryptionKey } from '../src/common/encryption';

interface Args {
  tenant: string;
  phoneNumberId: string;
  accessToken: string;
  appSecret?: string;
}

function parseArgs(argv: string[]): Args {
  const get = (flag: string): string | undefined => {
    const index = argv.indexOf(flag);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const tenant = get('--tenant');
  const phoneNumberId = get('--phone-number-id');
  const accessToken = get('--access-token');
  const appSecret = get('--app-secret');
  if (!tenant || !phoneNumberId || !accessToken) {
    console.error(
      'Usage: ts-node scripts/set-channel-credentials.ts --tenant <id|slug> --phone-number-id <id> --access-token <token> [--app-secret <secret>]',
    );
    process.exit(1);
  }
  return { tenant, phoneNumberId, accessToken, appSecret };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const keyEnv = process.env['ENCRYPTION_KEY'];
  if (!keyEnv) {
    console.error('ENCRYPTION_KEY must be set in the environment (openssl rand -hex 32)');
    process.exit(1);
  }
  const key = resolveEncryptionKey(keyEnv);

  const prisma = new PrismaClient();
  try {
    const tenant = await prisma.tenant.findFirst({
      where: { OR: [{ id: args.tenant }, { slug: args.tenant }] },
      select: { id: true, slug: true },
    });
    if (!tenant) {
      console.error(`Tenant not found: ${args.tenant}`);
      process.exit(1);
    }

    await prisma.tenantChannel.upsert({
      where: { tenantId_channel: { tenantId: tenant.id, channel: 'whatsapp' } },
      update: {
        externalAccountRef: args.phoneNumberId,
        credentials: encryptJson(key, {
          accessToken: args.accessToken,
          ...(args.appSecret ? { appSecret: args.appSecret } : {}),
        }) as unknown as object,
        status: 'connected',
      },
      create: {
        tenantId: tenant.id,
        channel: Channel.whatsapp,
        externalAccountRef: args.phoneNumberId,
        displayName: 'WhatsApp Cloud API',
        credentials: encryptJson(key, {
          accessToken: args.accessToken,
          ...(args.appSecret ? { appSecret: args.appSecret } : {}),
        }) as unknown as object,
        status: 'connected',
      },
    });

    console.log(
      `WhatsApp credentials stored (encrypted) for tenant "${tenant.slug}" ` +
        `with phone_number_id ${args.phoneNumberId}.`,
    );
    console.log(`(reference: ${randomUUID().slice(0, 8)})`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
