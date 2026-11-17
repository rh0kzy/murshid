/**
 * Injection token for the validated environment.
 */
export const ENV = 'ENV' as const;

export type EnvToken = typeof ENV;
