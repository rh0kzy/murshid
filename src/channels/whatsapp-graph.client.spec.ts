import type { Env } from '../config/env.schema';
import {
  AccessTokenError,
  CustomerServiceWindowExpiredError,
  MetaApiError,
  RecipientNotAllowlistedError,
  mapMetaError,
} from './meta-errors';
import { TransientHttpError } from '../common/retry';
import { WhatsAppGraphClient, computeBackoffDelay } from './whatsapp-graph.client';

const ENV = {
  GRAPH_API_BASE_URL: 'https://graph.local',
  WHATSAPP_API_VERSION: 'v23.0',
} as Env;

describe('computeBackoffDelay', () => {
  it('grows exponentially and is capped', () => {
    expect(computeBackoffDelay(1)).toBe(500);
    expect(computeBackoffDelay(2)).toBe(1000);
    expect(computeBackoffDelay(3)).toBe(2000);
    expect(computeBackoffDelay(10)).toBe(8000);
  });
});

describe('mapMetaError (error code mapping)', () => {
  it('maps 131047 to the customer service window error', () => {
    const error = mapMetaError({ code: 131047, message: 're-engagement', httpStatus: 400 });
    expect(error).toBeInstanceOf(CustomerServiceWindowExpiredError);
  });

  it('maps 131026 to recipient-not-allowlisted (test numbers)', () => {
    const error = mapMetaError({ code: 131026, message: 'undeliverable', httpStatus: 400 });
    expect(error).toBeInstanceOf(RecipientNotAllowlistedError);
  });

  it('maps 401 to an access token error', () => {
    const error = mapMetaError({ code: 401, message: 'Session expired', httpStatus: 401 });
    expect(error).toBeInstanceOf(AccessTokenError);
    expect(error.message).toContain('Session expired');
  });

  it('wraps unknown codes in a generic MetaApiError', () => {
    const error = mapMetaError({ code: 99999, message: 'whatever', httpStatus: 400 });
    expect(error).toBeInstanceOf(MetaApiError);
    expect((error as MetaApiError).metaCode).toBe(99999);
  });
});

describe('WhatsAppGraphClient (HTTP behaviour with stubbed fetch)', () => {
  afterEach(() => jest.restoreAllMocks());

  function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', ...headers },
    });
  }

  it('returns the provider message id on success and calls the versioned URL', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValue(jsonResponse(200, { messages: [{ id: 'wamid.ok-1' }] }));
    jest.spyOn(global, 'fetch').mockImplementation(fetchMock);

    const client = new WhatsAppGraphClient(ENV);
    const result = await client.sendText({
      accessToken: 'token',
      phoneNumberId: 'PNID',
      to: '971501234567',
      text: 'hello',
    });

    expect(result.providerMessageId).toBe('wamid.ok-1');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://graph.local/v23.0/PNID/messages');
    expect((init.headers as Record<string, string>)['authorization']).toBe('Bearer token');
  });

  it('retries 5xx responses and succeeds', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse(503, { error: { message: 'unavailable' } }))
      .mockResolvedValueOnce(jsonResponse(200, { messages: [{ id: 'wamid.ok-2' }] }));
    jest.spyOn(global, 'fetch').mockImplementation(fetchMock);

    const client = new WhatsAppGraphClient(ENV);
    const result = await client.sendText({
      accessToken: 'token',
      phoneNumberId: 'PNID',
      to: '971501234567',
      text: 'hello',
    });
    expect(result.providerMessageId).toBe('wamid.ok-2');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  }, 15_000);

  it('retries 429 and respects Retry-After', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse(429, {}, { 'retry-after': '1' }))
      .mockResolvedValueOnce(jsonResponse(200, { messages: [{ id: 'wamid.ok-3' }] }));
    jest.spyOn(global, 'fetch').mockImplementation(fetchMock);

    const client = new WhatsAppGraphClient(ENV);
    const result = await client.sendText({
      accessToken: 'token',
      phoneNumberId: 'PNID',
      to: '971501234567',
      text: 'hello',
    });
    expect(result.providerMessageId).toBe('wamid.ok-3');
  }, 15_000);

  it('gives up after max attempts on persistent 5xx', async () => {
    const fetchMock = jest.fn().mockImplementation(async () => jsonResponse(500, {}));
    jest.spyOn(global, 'fetch').mockImplementation(fetchMock);

    const client = new WhatsAppGraphClient(ENV);
    await expect(
      client.sendText({ accessToken: 't', phoneNumberId: 'P', to: 'x', text: 'y' }),
    ).rejects.toBeInstanceOf(TransientHttpError);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  }, 15_000);

  it('maps a 400 with Meta error code 131047 to the window error (no retry)', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      jsonResponse(400, { error: { code: 131047, message: 're-engagement' } }),
    );
    jest.spyOn(global, 'fetch').mockImplementation(fetchMock);

    const client = new WhatsAppGraphClient(ENV);
    await expect(
      client.sendText({ accessToken: 't', phoneNumberId: 'P', to: 'x', text: 'y' }),
    ).rejects.toBeInstanceOf(CustomerServiceWindowExpiredError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('maps a 400 with Meta error code 131026 to recipient-not-allowlisted', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(async () =>
      jsonResponse(400, { error: { code: 131026, message: 'undeliverable' } }),
    );
    const client = new WhatsAppGraphClient(ENV);
    await expect(
      client.sendText({ accessToken: 't', phoneNumberId: 'P', to: 'x', text: 'y' }),
    ).rejects.toBeInstanceOf(RecipientNotAllowlistedError);
  });

  it('does not retry auth errors', async () => {
    const fetchMock = jest.fn().mockResolvedValue(jsonResponse(401, { error: { message: 'bad token' } }));
    jest.spyOn(global, 'fetch').mockImplementation(fetchMock);
    const client = new WhatsAppGraphClient(ENV);
    await expect(
      client.sendText({ accessToken: 't', phoneNumberId: 'P', to: 'x', text: 'y' }),
    ).rejects.toBeInstanceOf(AccessTokenError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
