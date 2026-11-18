import { Injectable } from '@nestjs/common';
import { correlation } from '../common/correlation';
import type { PipelineContext } from './pipeline-step.interface';
import { PipelineStep } from './pipeline-step.interface';
import { runPipelineSteps } from './pipeline.runner';
import { BudgetGuardStep } from './steps/budget-guard.step';
import { DedupeStep } from './steps/dedupe.step';
import { ReplyEngineStep } from './steps/reply-engine.step';
import { ReplyOrHandoffStep } from './steps/reply-or-handoff.step';
import { StateGuardStep } from './steps/state-guard.step';

/**
 * Ordered inbound reply pipeline:
 * dedupe → state guard → reply engine → reply or handoff.
 *
 * The order is fixed by constructor injection (order is part of the
 * contract, not discovered dynamically). No business logic lives here:
 * steps are injected services and this class only sequences them (see
 * pipeline.runner.ts) and attaches correlation ids.
 */
@Injectable()
export class PipelineOrchestrator {
  private readonly steps: readonly PipelineStep[];

  constructor(
    dedupe: DedupeStep,
    stateGuard: StateGuardStep,
    budgetGuard: BudgetGuardStep,
    replyEngine: ReplyEngineStep,
    replyOrHandoff: ReplyOrHandoffStep,
  ) {
    this.steps = [dedupe, stateGuard, budgetGuard, replyEngine, replyOrHandoff];
  }

  process(context: PipelineContext): Promise<void> {
    correlation.patch({
      tenantId: context.tenantId,
      conversationId: context.conversationId,
    });
    return runPipelineSteps(this.steps, context);
  }
}
