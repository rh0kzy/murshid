import { Global, Module } from '@nestjs/common';
import { ENV } from './env.token';
import { parseEnv } from './env.schema';

/**
 * Parses process.env once, at provider instantiation time, and is global so
 * every module can inject the validated ENV. A malformed or missing variable
 * throws during module init, so the process never boots in a
 * half-configured state.
 */
@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => parseEnv(process.env) }],
  exports: [ENV],
})
@Global()
export class ConfigModule {}
