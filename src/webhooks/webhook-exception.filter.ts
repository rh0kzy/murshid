import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import { Catch, HttpException, HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import { logger } from '../common/logger';
import { ForbiddenWebhookError } from './webhook-verification.error';

/** Map webhook verification failures and unhandled errors onto clean responses. */
@Catch()
export class WebhookExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    if (exception instanceof ForbiddenWebhookError) {
      res.status(HttpStatus.UNAUTHORIZED).json({ error: 'verification failed' });
      return;
    }
    if (exception instanceof HttpException) {
      res.status(exception.getStatus()).json({ error: exception.message });
      return;
    }
    logger.error({ msg: 'webhook handler failed', error: String(exception) });
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ error: 'internal error' });
  }
}
