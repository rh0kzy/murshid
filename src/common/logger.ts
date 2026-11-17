import type { LoggerService } from '@nestjs/common';
import pino from 'pino';
import { correlation } from './correlation';

let logLevel = 'info';

export function setLogLevel(level: string): void {
  logLevel = level;
}

/** Structured logger with request/tenant correlation ids mixed in. */
export const logger = pino({
  level: logLevel,
  base: { service: 'murshid' },
  mixin(): Record<string, unknown> {
    const ctx = correlation.get();
    if (!ctx) return {};
    const out: Record<string, unknown> = { requestId: ctx.requestId };
    if (ctx['tenantId']) out['tenantId'] = ctx['tenantId'];
    if (ctx['conversationId']) out['conversationId'] = ctx['conversationId'];
    return out;
  },
});

/**
 * Nest logger adapter so framework logs (bootstrap, errors, lifecycle) share
 * the same pino pipeline and correlation ids.
 */
export class PinoNestLogger implements LoggerService {
  private withContext(context?: string): pino.Logger {
    return context ? logger.child({ context }) : logger;
  }

  log(message: unknown, context?: string): void {
    this.withContext(context).info({ msg: String(message) });
  }

  error(message: unknown, trace?: string, context?: string): void {
    if (message instanceof Error) {
      this.withContext(context).error({
        err: { message: message.message, name: message.name, stack: message.stack },
        trace,
      });
      return;
    }
    this.withContext(context).error({ msg: String(message), trace });
  }

  warn(message: unknown, context?: string): void {
    this.withContext(context).warn({ msg: String(message) });
  }

  debug(message: unknown, context?: string): void {
    this.withContext(context).debug({ msg: String(message) });
  }

  verbose(message: unknown, context?: string): void {
    this.withContext(context).trace({ msg: String(message) });
  }
}
