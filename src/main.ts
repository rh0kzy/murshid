import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { parseEnv } from './config/env.schema';
import { logger, PinoNestLogger, setLogLevel } from './common/logger';

async function bootstrap(): Promise<void> {
  // Fail fast: validate the environment before touching Nest/DI.
  let env;
  try {
    env = parseEnv({ ...process.env });
  } catch (error) {
    // No structured logger configured yet — print and die.
    // eslint-disable-next-line no-console
    console.error((error as Error).message);
    process.exit(1);
  }
  setLogLevel(env.LOG_LEVEL);

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // Framework logs go through the same pino pipeline.
    logger: new PinoNestLogger(),
    // Keep the raw body on the request: X-Hub-Signature-256 must be computed
    // over the EXACT bytes Meta sent, not over the re-serialized JSON.
    rawBody: true,
  });
  app.set('trust proxy', 1);
  app.enableShutdownHooks();

  // listen() initializes the module graph, running onModuleInit hooks —
  // including the BullMQ consumer — after the HTTP server starts accepting.
  await app.listen(env.PORT, '0.0.0.0');

  logger.info({ msg: 'murshid started', port: env.PORT, env: env.NODE_ENV });
}

void bootstrap();
