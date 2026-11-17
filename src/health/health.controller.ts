import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import type Redis from 'ioredis';
import { Public } from '../common/auth/public.decorator';
import { PrismaService } from '../common/prisma.service';
import { REDIS_CONNECTION } from '../queue/inbound-queue.producer';

/**
 * Liveness (/healthz): process is up. Readiness (/healthz/ready): process
 * can do its job — PostgreSQL and Redis reachable. Both used by the
 * compose healthchecks.
 */
@Public()
@Controller()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CONNECTION) private readonly redis: Redis,
  ) {}

  @Get('healthz')
  liveness(@Res() res: Response): void {
    res.status(HttpStatus.OK).json({ status: 'ok' });
  }

  @Get('healthz/ready')
  async readiness(@Res() res: Response): Promise<void> {
    const checks = { db: false, redis: false };

    const dbCheck = this.prisma.$queryRaw`SELECT 1`.then(() => (checks.db = true));
    const redisCheck = this.redis.ping().then((reply) => (checks.redis = reply === 'PONG'));

    await Promise.allSettled([dbCheck, redisCheck]);

    const ok = checks.db && checks.redis;
    res.status(ok ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE).json({
      status: ok ? 'ok' : 'degraded',
      checks,
    });
  }
}
