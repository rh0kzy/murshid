import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Env } from '../config/env.schema';
import { WhatsAppGraphClient } from './whatsapp-graph.client';
import { WhatsAppConnector } from './whatsapp.connector';

/** Fake credentials service: parsing never touches credentials. */
const fakeCredentials = {
  getWhatsAppCredentials: async () => ({ accessToken: 'test-token' }),
} as never;

function loadFixture(name: string): Record<string, unknown> {
  return JSON.parse(
    readFileSync(resolve(__dirname, `../../test/fixtures/${name}`), 'utf8'),
  ) as Record<string, unknown>;
}

function makeConnector(): WhatsAppConnector {
  const env = { WHATSAPP_VERIFY_TOKEN: 'verify-token-1' } as Env;
  const graph = new WhatsAppGraphClient(env);
  return new WhatsAppConnector(env, graph, fakeCredentials);
}

describe('WhatsAppConnector.verifyWebhook', () => {
  it('accepts hub.mode=subscribe with the configured token and echoes the challenge', () => {
    const result = makeConnector().verifyWebhook({
      'hub.mode': 'subscribe',
      'hub.verify_token': 'verify-token-1',
      'hub.challenge': 'CHALLENGE_42',
    });
    expect(result).toEqual({ ok: true, challenge: 'CHALLENGE_42' });
  });

  it('rejects wrong tokens', () => {
    expect(
      makeConnector().verifyWebhook({
        'hub.mode': 'subscribe',
        'hub.verify_token': 'wrong',
        'hub.challenge': 'CHALLENGE_42',
      }).ok,
    ).toBe(false);
  });
});

describe('WhatsAppConnector.parseInbound (fixtures)', () => {
  const connector = makeConnector();

  it('parses a text message (Arabic body)', () => {
    const { messages, statuses } = connector.parseInbound(loadFixture('whatsapp-text.json'));
    expect(statuses).toHaveLength(0);
    expect(messages).toHaveLength(1);
    const message = messages[0]!;
    expect(message).toMatchObject({
      channel: 'whatsapp',
      accountRef: 'wa-demo-15551234567',
      providerMessageId: 'wamid.test-text-0001',
      senderRef: '971501234567',
      type: 'text',
      text: 'مرحبا، عندكم شقق للبيع في دبي مارينا؟',
    });
  });

  it('parses an audio (voice note) with media id and mime type', () => {
    const { messages } = connector.parseInbound(loadFixture('whatsapp-audio.json'));
    expect(messages[0]).toMatchObject({
      type: 'audio',
      mediaId: 'MEDIA_ID_AUDIO_1',
      mediaMimeType: 'audio/ogg; codecs=opus',
    });
    expect(messages[0]?.text).toBeUndefined();
  });

  it('parses an image with media id and caption travelling as text', () => {
    const { messages } = connector.parseInbound(loadFixture('whatsapp-image.json'));
    expect(messages[0]).toMatchObject({
      type: 'image',
      mediaId: 'MEDIA_ID_IMAGE_1',
      mediaMimeType: 'image/jpeg',
      text: 'Is this the marina view apartment?',
    });
  });

  it('parses an interactive button reply, using the button title as text', () => {
    const { messages } = connector.parseInbound(loadFixture('whatsapp-interactive.json'));
    expect(messages[0]).toMatchObject({
      type: 'interactive',
      text: 'Show me more options',
    });
  });

  it('parses a location share', () => {
    const { messages } = connector.parseInbound(loadFixture('whatsapp-location.json'));
    expect(messages[0]).toMatchObject({
      type: 'location',
      location: { latitude: 25.0805, longitude: 55.1403, address: 'Dubai Marina, Dubai' },
    });
  });

  it('stores unsupported types as unsupported without crashing', () => {
    const { messages } = connector.parseInbound(loadFixture('whatsapp-unsupported.json'));
    expect(messages[0]).toMatchObject({
      type: 'unsupported',
      providerMessageId: 'wamid.test-unsupported-0001',
    });
  });

  it('parses status receipts (delivered, read, failed with reason)', () => {
    const { messages, statuses } = connector.parseInbound(loadFixture('whatsapp-status.json'));
    expect(messages).toHaveLength(0);
    expect(statuses).toHaveLength(3);
    expect(statuses[0]).toMatchObject({ providerMessageId: 'wamid.mock-1', status: 'delivered' });
    expect(statuses[1]).toMatchObject({ providerMessageId: 'wamid.mock-1', status: 'read' });
    expect(statuses[2]).toMatchObject({
      providerMessageId: 'wamid.mock-failed',
      status: 'failed',
      failureReason: 'Re-engagement message',
    });
  });

  it('does not crash on malformed payloads', () => {
    expect(() => connector.parseInbound(undefined)).not.toThrow();
    expect(() => connector.parseInbound({ entry: 'not-an-array' })).not.toThrow();
    expect(() => connector.parseInbound({ entry: [{}] })).not.toThrow();
    expect(connector.parseInbound({ entry: [{}] })).toEqual({ messages: [], statuses: [] });
  });

  it('drops messages without an id or sender', () => {
    const { messages } = connector.parseInbound({
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: 'wa-demo-15551234567' },
                messages: [{ from: '971501234567', type: 'text', text: { body: 'no id' } }],
              },
            },
          ],
        },
      ],
    });
    expect(messages).toHaveLength(0);
  });
});
