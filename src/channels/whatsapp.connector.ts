import { Inject, Injectable } from '@nestjs/common';
import { logger } from '../common/logger';
import { safeEqualSecret } from '../common/auth/admin-api-key.guard';
import { maskPhoneNumber, safeMessageRef } from '../common/pii';
import { ENV } from '../config/env.token';
import type { Env } from '../config/env.schema';
import { ChannelCredentialsService } from '../tenants/channel-credentials.service';
import { WhatsAppGraphClient } from './whatsapp-graph.client';
import type {
  ChannelConnector,
  ChannelInboundResult,
  InboundEvent,
  OutboundMessage,
  OutboundSendResult,
  StatusEvent,
  WebhookVerificationResult,
} from './channel-connector.interface';

/**
 * WhatsApp Cloud API connector.
 *
 * Inbound: normalizes Meta webhook payloads (messages + status receipts) into
 * channel-agnostic events. Tenant resolution keys off `metadata.phone_number_id`
 * (the accountRef) — the same value stored in tenant_channels.external_account_ref.
 *
 * Outbound: Graph API calls with the tenant's decrypted access token.
 */
@Injectable()
export class WhatsAppConnector implements ChannelConnector {
  readonly channel = 'whatsapp' as const;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly graph: WhatsAppGraphClient,
    private readonly credentials: ChannelCredentialsService,
  ) {}

  verifyWebhook(query: Record<string, string>): WebhookVerificationResult {
    // Meta sends hub.mode=subscribe, hub.verify_token, hub.challenge.
    // The challenge must be echoed back exactly as received (plain text).
    if (
      query['hub.mode'] === 'subscribe' &&
      Boolean(query['hub.verify_token']) &&
      Boolean(this.env.WHATSAPP_VERIFY_TOKEN) &&
      safeEqualSecret(query['hub.verify_token'] ?? '', this.env.WHATSAPP_VERIFY_TOKEN ?? '')
    ) {
      return { ok: true, challenge: query['hub.challenge'] };
    }
    return { ok: false };
  }

  /**
   * Normalizes one webhook payload. Handles without crashing: text, audio,
   * image (media id + caption), interactive replies, location, unsupported
   * types (kept as 'unsupported' for the pipeline to decide later), and
   * status updates (sent/delivered/read/failed).
   */
  parseInbound(payload: unknown): ChannelInboundResult {
    const messages: InboundEvent[] = [];
    const statuses: StatusEvent[] = [];

    const entries = readArray((payload as PayloadShape | undefined)?.['entry']);
    for (const entry of entries) {
      const changes = readArray(entry?.['changes']);
      for (const change of changes) {
        const value = asRecord(change?.['value']);
        if (!value) continue;
        const accountRef = asString(asRecord(value['metadata'])?.['phone_number_id']);
        if (!accountRef) continue; // cannot route without it
        const receivedAt = new Date().toISOString();

        for (const rawMessage of readArray(value['messages'])) {
          const event = this.parseMessage(accountRef, rawMessage, receivedAt);
          if (event) messages.push(event);
        }
        for (const rawStatus of readArray(value['statuses'])) {
          const status = this.parseStatus(accountRef, rawStatus);
          if (status) statuses.push(status);
        }
        // value.type 'echoes' (our own outbound from the 24h window) are ignored:
        // the messages array above simply won't contain them.
      }
    }
    return { messages, statuses };
  }

  private parseMessage(
    accountRef: string,
    rawMessage: Record<string, unknown> | undefined,
    receivedAt: string,
  ): InboundEvent | undefined {
    const id = asString(rawMessage?.['id']);
    const senderRef = asString(rawMessage?.['from']);
    if (!id || !senderRef) return undefined;

    const base = {
      channel: this.channel,
      accountRef,
      providerMessageId: id,
      senderRef,
      raw: rawMessage ?? {},
      receivedAt,
    };

    const type = asString(rawMessage?.['type']);
    switch (type) {
      case 'text': {
        const text = asString(asRecord(rawMessage?.['text'])?.['body']);
        return { ...base, type: 'text', text: text ?? '' };
      }
      case 'audio': {
        // Voice note: media id + mime type stored for later transcription.
        return {
          ...base,
          type: 'audio',
          mediaId: asString(asRecord(rawMessage?.['audio'])?.['id']),
          mediaMimeType: asString(asRecord(rawMessage?.['audio'])?.['mime_type']),
        };
      }
      case 'image': {
        return {
          ...base,
          type: 'image',
          mediaId: asString(asRecord(rawMessage?.['image'])?.['id']),
          mediaMimeType: asString(asRecord(rawMessage?.['image'])?.['mime_type']),
          text: asString(asRecord(rawMessage?.['image'])?.['caption']), // caption travels in text
        };
      }
      case 'interactive': {
        const interactive = asRecord(rawMessage?.['interactive']);
        const reply = asRecord(interactive?.['button_reply']) ?? asRecord(interactive?.['list_reply']);
        return {
          ...base,
          type: 'interactive',
          text: reply ? asString(reply['title']) : undefined,
        };
      }
      case 'location': {
        const loc = asRecord(rawMessage?.['location']);
        return {
          ...base,
          type: 'location',
          location: {
            latitude: Number(loc?.['latitude'] ?? 0),
            longitude: Number(loc?.['longitude'] ?? 0),
            address: asString(loc?.['address']) ?? asString(loc?.['name']),
          },
          text: loc ? `${loc['latitude'] ?? ''},${loc['longitude'] ?? ''}` : undefined,
        };
      }
      default: {
        // Unsupported types (sticker, contacts, order, reactions, system, ...):
        // keep the payload, let the pipeline decide later.
        logger.warn({
          msg: 'unsupported inbound message type stored as unsupported',
          type: type ?? 'missing',
          messageRef: safeMessageRef(id),
        });
        return { ...base, type: 'unsupported' };
      }
    }
  }

  private parseStatus(accountRef: string, rawStatus: Record<string, unknown> | undefined): StatusEvent | undefined {
    const id = asString(rawStatus?.['id']);
    const status = asString(rawStatus?.['status']);
    if (!id || !status) return undefined;
    if (!isTrackableStatus(status)) {
      logger.warn({ msg: 'ignoring unknown status value', status, messageRef: safeMessageRef(id) });
      return undefined;
    }
    const errors = readArray(rawStatus?.['errors']);
    const failureReason =
      status === 'failed'
        ? (asString(errors[0]?.['title']) ??
          asString(errors[0]?.['message']) ??
          `meta code ${asNumber(errors[0]?.['code']) ?? 'unknown'}`)
        : undefined;
    return {
      channel: this.channel,
      providerMessageId: id,
      status,
      failureReason,
      timestamp: asString(rawStatus?.['timestamp']),
    };
  }

  /** Free-form text send with the tenant's decrypted access token. */
  async send(message: OutboundMessage): Promise<OutboundSendResult> {
    const credentials = await this.credentials.getWhatsAppCredentials(message.tenantId);
    const result = await this.graph.sendText({
      accessToken: credentials.accessToken,
      phoneNumberId: message.accountRef,
      to: message.to,
      text: message.text,
    });
    logger.info({
      msg: 'outbound message sent',
      accountRef: message.accountRef,
      to: maskPhoneNumber(message.to),
      providerMessageRef: safeMessageRef(result.providerMessageId),
    });
    return result;
  }

  /** Best-effort read receipt; never blocks the flow on failure. */
  async markAsRead(params: {
    tenantId: string;
    accountRef: string;
    providerMessageId: string;
  }): Promise<void> {
    try {
      const credentials = await this.credentials.getWhatsAppCredentials(params.tenantId);
      await this.graph.markAsRead({
        accessToken: credentials.accessToken,
        phoneNumberId: params.accountRef,
        messageId: params.providerMessageId,
      });
    } catch (error) {
      logger.warn({
        msg: 'mark-as-read failed (best effort)',
        reason: String((error as Error).message),
        messageRef: safeMessageRef(params.providerMessageId),
      });
    }
  }

  async sendTemplate(params: {
    tenantId: string;
    accountRef: string;
    to: string;
    templateName: string;
    languageCode: string;
    bodyParams: string[];
  }): Promise<OutboundSendResult> {
    const credentials = await this.credentials.getWhatsAppCredentials(params.tenantId);
    return this.graph.sendTemplate({
      accessToken: credentials.accessToken,
      phoneNumberId: params.accountRef,
      to: params.to,
      templateName: params.templateName,
      languageCode: params.languageCode,
      bodyParams: params.bodyParams,
    });
  }
}

function isTrackableStatus(value: string): value is StatusEvent['status'] {
  return value === 'sent' || value === 'delivered' || value === 'read' || value === 'failed';
}

// --- defensive payload readers (never trust webhook shapes) ---

interface PayloadShape {
  [key: string]: unknown;
}

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function readArray(value: unknown): JsonRecord[] {
  return Array.isArray(value) ? value.filter(asRecord).map((v) => v as JsonRecord) : [];
}
