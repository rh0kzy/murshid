/**
 * Mapping of known Meta/WhatsApp Cloud API error codes to clear internal
 * errors, so callers (pipeline, handoff) can react precisely.
 */

export class RecipientNotAllowlistedError extends Error {
  readonly metaCode: number;
  constructor(code: number) {
    super(
      'Recipient is not in the allowed list (Meta test numbers only reach recipients added in the dashboard)',
    );
    this.name = 'RecipientNotAllowlistedError';
    this.metaCode = code;
  }
}

export class CustomerServiceWindowExpiredError extends Error {
  readonly metaCode: number;
  constructor(code: number) {
    super('Outside the 24-hour customer service window (free-form messages not allowed)');
    this.name = 'CustomerServiceWindowExpiredError';
    this.metaCode = code;
  }
}

export class AccessTokenError extends Error {
  readonly metaCode: number;
  constructor(code: number, message: string) {
    super(`WhatsApp access token error: ${message}`);
    this.name = 'AccessTokenError';
    this.metaCode = code;
  }
}

export class RateLimitedError extends Error {
  readonly retryAfterMs?: number;
  constructor(retryAfterMs?: number) {
    super('WhatsApp API rate limit reached');
    this.name = 'RateLimitedError';
    this.retryAfterMs = retryAfterMs;
  }
}

export class MetaApiError extends Error {
  readonly metaCode: number;
  readonly metaErrorSubcode?: number;
  readonly httpStatus: number;
  constructor(params: {
    code: number;
    message: string;
    httpStatus: number;
    errorSubcode?: number;
  }) {
    super(`Meta API error ${params.code}: ${params.message}`);
    this.name = 'MetaApiError';
    this.metaCode = params.code;
    this.metaErrorSubcode = params.errorSubcode;
    this.httpStatus = params.httpStatus;
  }
}

/** Known Meta error codes → specific internal errors. */
export function mapMetaError(error: {
  code?: number;
  error_subcode?: number;
  message?: string;
  httpStatus: number;
}): Error {
  const code = error.code ?? 0;
  switch (code) {
    case 131047: // Re-engagement message — outside the 24h window
      return new CustomerServiceWindowExpiredError(code);
    case 131026: // Message undeliverable / recipient not in allowed list (test numbers)
      return new RecipientNotAllowlistedError(code);
    case 401: // Expired/invalid OAuth token
      return new AccessTokenError(code, error.message ?? 'invalid or expired token');
    default:
      return new MetaApiError({
        code,
        message: error.message ?? 'unknown Meta API error',
        httpStatus: error.httpStatus,
        errorSubcode: error.error_subcode,
      });
  }
}
