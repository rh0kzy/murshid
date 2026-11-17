import type { Env } from '../config/env.schema';
import { TransientHttpError } from '../common/retry';
import { ENV } from '../config/env.token';
import { Inject, Injectable } from '@nestjs/common';
import {
  AccessTokenError,
  MetaApiError,
  mapMetaError,
} from './meta-errors';

/**
 * Minimal WhatsApp Cloud API (Graph) HTTP client. No SDK — plain fetch with
 * timeouts, exponential backoff for transient failures, Retry-After respect
 * on 429, and Meta error code mapping. The API version comes from env.
 */

const GRAPH_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 4;
const BASE_BACKOFF_MS = 500;
const MAX_BACKOFF_MS = 8_000;

interface MetaErrorBody {
  error?: {
    code?: number;
    error_subcode?: number;
    message?: string;
    type?: string;
  };
}

interface SendMessageResponse {
  messaging_product: 'whatsapp';
  contacts?: Array<unknown>;
  messages?: Array<{ id?: string; message_status?: string }>;
}

export interface SendTextParams {
  accessToken: string;
  phoneNumberId: string;
  to: string;
  text: string;
}

export interface MarkAsReadParams {
  accessToken: string;
  phoneNumberId: string;
  /** Provider message id (wamid) of the INBOUND message to mark as read. */
  messageId: string;
}

export interface SendTemplateParams {
  accessToken: string;
  phoneNumberId: string;
  to: string;
  templateName: string;
  languageCode: string;
  /** Ordered body parameter values. */
  bodyParams: string[];
}

@Injectable()
export class WhatsAppGraphClient {
  constructor(@Inject(ENV) private readonly env: Env) {}

  private messagesUrl(phoneNumberId: string): string {
    return `${this.env.GRAPH_API_BASE_URL}/${this.env.WHATSAPP_API_VERSION}/${phoneNumberId}/messages`;
  }

  async sendText(params: SendTextParams): Promise<{ providerMessageId?: string }> {
    const response = await this.request<SendMessageResponse>(
      params.phoneNumberId,
      params.accessToken,
      {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: params.to,
        type: 'text',
        text: { preview_url: false, body: params.text },
      },
    );
    return { providerMessageId: response.messages?.[0]?.id };
  }

  async markAsRead(params: MarkAsReadParams): Promise<void> {
    await this.request<SendMessageResponse>(
      params.phoneNumberId,
      params.accessToken,
      {
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: params.messageId,
      },
    );
  }

  async sendTemplate(params: SendTemplateParams): Promise<{ providerMessageId?: string }> {
    const components =
      params.bodyParams.length > 0
        ? [
            {
              type: 'body',
              parameters: params.bodyParams.map((text) => ({ type: 'text', text: String(text).slice(0, 1024) })),
            },
          ]
        : undefined;
    const response = await this.request<SendMessageResponse>(
      params.phoneNumberId,
      params.accessToken,
      {
        messaging_product: 'whatsapp',
        to: params.to,
        type: 'template',
        template: {
          name: params.templateName,
          language: { code: params.languageCode },
          ...(components ? { components } : {}),
        },
      },
    );
    return { providerMessageId: response.messages?.[0]?.id };
  }

  /** Exponential backoff on transient failures; respects Retry-After on 429. */
  private async request<T>(
    phoneNumberId: string,
    accessToken: string,
    body: Record<string, unknown>,
  ): Promise<T> {
    let lastError: Error = new Error('request never attempted');
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        return await this.attempt<T>(phoneNumberId, accessToken, body);
      } catch (error) {
        lastError = error as Error;
        if (!(error instanceof TransientHttpError)) throw error;
        if (attempt === MAX_ATTEMPTS) break;
        const delay = error.retryAfterMs ?? computeBackoffDelay(attempt);
        await sleep(delay);
      }
    }
    throw lastError;
  }

  private async attempt<T>(
    phoneNumberId: string,
    accessToken: string,
    body: Record<string, unknown>,
  ): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), GRAPH_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(this.messagesUrl(phoneNumberId), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      // Network failure / timeout — transient.
      throw new TransientHttpError(0, `network error: ${String((error as Error).message)}`);
    } finally {
      clearTimeout(timeout);
    }

    const rawBody = await response.text();

    if (response.ok) {
      return JSON.parse(rawBody || '{}') as T;
    }

    const parsed = safeParse<MetaErrorBody>(rawBody);
    const metaError = parsed?.error;

    // 429 → rate limited: honor Retry-After when present, else backoff.
    if (response.status === 429) {
      const retryAfterHeader = response.headers.get('retry-after');
      const retryAfterMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : undefined;
      throw new TransientHttpError(429, 'rate limited', Number.isFinite(retryAfterMs) ? retryAfterMs : undefined);
    }
    // 5xx and network blips → transient.
    if (response.status >= 500) {
      throw new TransientHttpError(response.status, `server error: ${rawBody.slice(0, 200)}`);
    }

    // Auth errors are terminal.
    if (response.status === 401 || response.status === 403) {
      throw new AccessTokenError(401, metaError?.message ?? 'unauthorized');
    }

    // 4xx with a Meta error payload → mapped internal errors.
    if (metaError && (metaError.code ?? 0) !== 0) {
      throw mapMetaError({
        code: metaError.code,
        error_subcode: metaError.error_subcode,
        message: metaError.message,
        httpStatus: response.status,
      });
    }
    throw new MetaApiError({
      code: 0,
      message: rawBody.slice(0, 200) || 'unknown client error',
      httpStatus: response.status,
    });
  }
}

/** Pure, so it is unit-testable: 500ms * 2^(attempt-1), capped. */
export function computeBackoffDelay(attempt: number): number {
  return Math.min(BASE_BACKOFF_MS * 2 ** (attempt - 1), MAX_BACKOFF_MS);
}

function safeParse<T>(raw: string): T | undefined {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
