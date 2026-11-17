import { ChannelRegistry } from './channel.registry';
import { FacebookConnector } from './facebook.connector';
import { InstagramConnector } from './instagram.connector';
import { WhatsAppConnector } from './whatsapp.connector';
import { WhatsAppGraphClient } from './whatsapp-graph.client';
import type { Env } from '../config/env.schema';

describe('ChannelRegistry', () => {
  function makeRegistry(): ChannelRegistry {
    const env = { WHATSAPP_VERIFY_TOKEN: 'secret-1' } as Env;
    const graph = new WhatsAppGraphClient(env);
    const fakeCredentials = {
      getWhatsAppCredentials: async () => ({ accessToken: 'test-token' }),
    } as never;
    return new ChannelRegistry(
      new WhatsAppConnector(env, graph, fakeCredentials),
      new InstagramConnector(),
      new FacebookConnector(),
    );
  }

  it('exposes one connector per channel', () => {
    const registry = makeRegistry();
    expect(registry.get('whatsapp').channel).toBe('whatsapp');
    expect(registry.get('instagram').channel).toBe('instagram');
    expect(registry.get('facebook').channel).toBe('facebook');
  });

  it('throws for an unknown channel', () => {
    expect(() => makeRegistry().get('telegram' as 'whatsapp')).toThrow(/No channel connector/);
  });

  it('WhatsApp connector echoes the hub challenge on valid verification', () => {
    const result = makeRegistry().get('whatsapp').verifyWebhook({
      'hub.mode': 'subscribe',
      'hub.verify_token': 'secret-1',
      'hub.challenge': '12345',
    });
    expect(result).toEqual({ ok: true, challenge: '12345' });
  });

  it('WhatsApp connector rejects a wrong verify token', () => {
    const result = makeRegistry().get('whatsapp').verifyWebhook({
      'hub.mode': 'subscribe',
      'hub.verify_token': 'wrong',
      'hub.challenge': '12345',
    });
    expect(result.ok).toBe(false);
  });
});
