import type { ConversationsService } from '../../conversations/conversations.service';
import type { ConversationState } from '../../conversations/conversations.types';
import { resolveReplyConfig } from '../../reply/reply.config';
import type { TenantsService } from '../../tenants/tenants.service';
import type { TenantReplySettings } from '../../tenants/tenant.types';
import type { InboundEvent } from '../../channels/channel-connector.interface';
import type { PipelineContext } from '../pipeline-step.interface';
import { StateGuardStep } from './state-guard.step';

const config = resolveReplyConfig(undefined);

function tenant(overrides: Record<string, unknown> = {}): TenantReplySettings {
  return {
    id: 'tenant-1',
    slug: 'horizon-realty-dubai',
    name: 'Horizon Realty',
    languages: ['ar', 'en'],
    timezone: 'Asia/Dubai',
    tone: 'friendly',
    openingHours: {},
    escalation: {},
    retrievalConfig: {},
    alertConfig: null,
    retentionConfig: null,
    replyConfig: resolveReplyConfig({ ...overrides }),
  };
}

function state(overrides: Partial<ConversationState> = {}): ConversationState {
  return {
    id: 'conv-1',
    tenantId: 'tenant-1',
    channel: 'whatsapp',
    channelContactRef: '971501234567',
    status: 'open',
    unclearTurns: 0,
    ...overrides,
  };
}

const event: InboundEvent = {
  channel: 'whatsapp',
  accountRef: 'PNID-1',
  providerMessageId: 'wamid-1',
  senderRef: '971501234567',
  type: 'text',
  text: 'hello',
  raw: {},
  receivedAt: new Date().toISOString(),
};

function context(overrides: Partial<PipelineContext> = {}): PipelineContext {
  return {
    tenantId: 'tenant-1',
    conversationId: 'conv-1',
    messageId: 'msg-1',
    event,
    messages: [
      {
        id: 'msg-1',
        body: 'How much is the 2BR?',
        type: 'text',
        createdAt: new Date(),
      },
    ],
    ...overrides,
  };
}

interface Fakes {
  tenants: { getReplySettings: jest.Mock };
  conversations: {
    getState: jest.Mock;
    markOptOut: jest.Mock;
    countOutboundSince: jest.Mock;
  };
}

function makeStep(fakes: Fakes): StateGuardStep {
  return new StateGuardStep(
    fakes.tenants as unknown as TenantsService,
    fakes.conversations as unknown as ConversationsService,
  );
}

function baseFakes(): Fakes {
  return {
    tenants: { getReplySettings: jest.fn().mockResolvedValue(tenant()) },
    conversations: {
      getState: jest.fn().mockResolvedValue(state()),
      markOptOut: jest.fn().mockResolvedValue(undefined),
      countOutboundSince: jest.fn().mockResolvedValue(0),
    },
  };
}

describe('StateGuardStep', () => {
  it('loads tenant settings and conversation memory, then continues', async () => {
    const fakes = baseFakes();
    const ctx = context();
    await makeStep(fakes).execute(ctx);

    expect(ctx.preAction).toBeUndefined();
    expect(ctx.tenant?.id).toBe('tenant-1');
    expect(ctx.conversation?.id).toBe('conv-1');
    expect(fakes.conversations.countOutboundSince).toHaveBeenCalled();
  });

  it('ignores messages sent from the business own number', async () => {
    const fakes = baseFakes();
    fakes.tenants.getReplySettings.mockResolvedValue(
      tenant({ businessPhoneNumbers: ['+971 50 123 4567'] }),
    );
    const ctx = context();
    await makeStep(fakes).execute(ctx);
    expect(ctx.preAction).toBe('ignore_own_number');
  });

  it.each(['STOP', 'please unsubscribe me', 'ايقاف', 'الغاء'])(
    'records opt-out for %s and stays silent',
    async (body) => {
      const fakes = baseFakes();
      const ctx = context({
        messages: [{ id: 'm', body, type: 'text', createdAt: new Date() }],
      });
      await makeStep(fakes).execute(ctx);
      expect(ctx.preAction).toBe('opt_out');
      expect(fakes.conversations.markOptOut).toHaveBeenCalledWith('tenant-1', 'conv-1');
    },
  );

  it('never answers a conversation that already opted out', async () => {
    const fakes = baseFakes();
    fakes.conversations.getState.mockResolvedValue(state({ optOutAt: new Date() }));
    const ctx = context();
    await makeStep(fakes).execute(ctx);
    expect(ctx.preAction).toBe('opt_out');
    expect(fakes.conversations.markOptOut).not.toHaveBeenCalled();
  });

  it('never answers a handed-off conversation', async () => {
    const fakes = baseFakes();
    fakes.conversations.getState.mockResolvedValue(state({ status: 'handed_off' }));
    const ctx = context();
    await makeStep(fakes).execute(ctx);
    expect(ctx.preAction).toBe('already_handed_off');
  });

  it('enforces the hourly reply cap', async () => {
    const fakes = baseFakes();
    fakes.conversations.countOutboundSince.mockResolvedValue(config.maxRepliesPerHour);
    const ctx = context();
    await makeStep(fakes).execute(ctx);
    expect(ctx.preAction).toBe('loop_limit');
    expect(ctx.handoffReason).toBe('loop_limit');
  });

  it('asks media-only customers to type', async () => {
    const fakes = baseFakes();
    fakes.conversations.getState.mockResolvedValue(state({ language: 'en' }));
    const ctx = context({
      event: { ...event, type: 'audio', text: undefined },
      messages: [{ id: 'm', type: 'audio', createdAt: new Date() }],
    });
    await makeStep(fakes).execute(ctx);
    expect(ctx.preAction).toBe('media_ask');
    expect(ctx.mediaText).toMatch(/type/i);
  });

  it('hands off media when the tenant config says so', async () => {
    const fakes = baseFakes();
    fakes.tenants.getReplySettings.mockResolvedValue(tenant({ mediaHandling: 'handoff' }));
    const ctx = context({
      event: { ...event, type: 'image', text: undefined },
      messages: [{ id: 'm', type: 'image', createdAt: new Date() }],
    });
    await makeStep(fakes).execute(ctx);
    expect(ctx.preAction).toBe('media_handoff');
    expect(ctx.handoffReason).toBe('media_unsupported');
  });

  it('localizes the media ask-to-type message', async () => {
    const fakes = baseFakes();
    fakes.conversations.getState.mockResolvedValue(state({ language: 'ar' }));
    const ctx = context({
      event: { ...event, type: 'audio', text: undefined },
      messages: [{ id: 'm', type: 'audio', createdAt: new Date() }],
    });
    await makeStep(fakes).execute(ctx);
    expect(ctx.mediaText).toContain('أرسل سؤالك');
  });

  it('continues when the conversation has a non-text caption (text is present)', async () => {
    const fakes = baseFakes();
    const ctx = context({
      event: { ...event, type: 'image', text: 'How much is this one?' },
      messages: [{ id: 'm', body: 'How much is this one?', type: 'image', createdAt: new Date() }],
    });
    await makeStep(fakes).execute(ctx);
    expect(ctx.preAction).toBeUndefined();
  });
});
