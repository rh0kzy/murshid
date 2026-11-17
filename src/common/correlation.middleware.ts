import type { NestMiddleware } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { correlation } from './correlation';
import { logger } from './logger';

/**
 * Assigns a correlation id to every request (honouring an inbound
 * `x-request-id`), runs the rest of the chain inside the correlation
 * context, and logs the request/response pair.
 */
@Injectable()
export class CorrelationMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const requestId = (req.headers['x-request-id'] as string | undefined) ?? crypto.randomUUID();

    correlation.run({ requestId }, () => {
      const start = process.hrtime.bigint();
      res.setHeader('x-request-id', requestId);

      res.on('finish', () => {
        const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
        logger.info({
          msg: 'http request',
          method: req.method,
          url: req.originalUrl,
          statusCode: res.statusCode,
          durationMs: Math.round(durationMs * 100) / 100,
        });
      });

      next();
    });
  }
}
