import { BudgetGuardStep } from './budget-guard.step';

const tenant = {
  id: 't1',
  name: 'Tenant 1',
  replyConfig: {
    maxCustomerMessagesPerHour: 3,
    maxLlmCallsPerDay: 5,
    maxCostUsdPerDay: 1,
  },
} as never;

const conversation = { id: 'c1', channelContactRef: '971500000001' } as never;

function setup(inbound = 0, usage: { calls: number; costUsd: number } = { calls: 0, costUsd: 0 }) {
  const deps = {
    conversations: { countInboundSince: jest.fn().mockResolvedValue(inbound) },
    usage: { getDailyLlmUsage: jest.fn().mockResolvedValue(usage) },
    notifications: { scheduleForContext: jest.fn().mockResolvedValue(['n1']) },
  };
  const step = new BudgetGuardStep(deps.conversations as never, deps.usage as never, deps.notifications as never);
  const context: Record<string, unknown> = { tenantId: 't1', conversationId: 'c1', tenant, conversation };
  return { step, context, deps };
}

describe('BudgetGuardStep', () => {
  it('stops the engine when the per-customer hourly message cap is hit', async () => {
    const { step, context, deps } = setup(4);
    await step.execute(context as never);
    expect(context['preAction']).toBe('budget_limit');
    expect(context['budgetReason']).toBe('customer_messages');
    expect(deps.notifications.scheduleForContext).toHaveBeenCalledTimes(1);
  });

  it('stops the engine when the tenant daily LLM call cap is hit', async () => {
    const { step, context } = setup(0, { calls: 6, costUsd: 0 });
    await step.execute(context as never);
    expect(context['preAction']).toBe('budget_limit');
    expect(context['budgetReason']).toBe('llm_calls');
  });

  it('stops the engine when the tenant daily cost cap is hit', async () => {
    const { step, context } = setup(0, { calls: 1, costUsd: 2 });
    await step.execute(context as never);
    expect(context['preAction']).toBe('budget_limit');
    expect(context['budgetReason']).toBe('cost');
  });

  it('uses one fixed dedupe family and a day-long cooldown for cap alerts', async () => {
    const { step, context, deps } = setup(9);
    await step.execute(context as never);
    const alert = deps.notifications.scheduleForContext.mock.calls[0]![0];
    const options = deps.notifications.scheduleForContext.mock.calls[0]![1];
    expect(alert.handoffReason).toBe('budget_limit');
    expect(options.cooldownMinutes).toBe(1_440);
  });

  it('lets the engine run while all caps have headroom', async () => {
    const { step, context, deps } = setup(1, { calls: 2, costUsd: 0.2 });
    await step.execute(context as never);
    expect(context['preAction']).toBeUndefined();
    expect(deps.notifications.scheduleForContext).not.toHaveBeenCalled();
  });
});
