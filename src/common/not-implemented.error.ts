/**
 * Thrown by skeleton methods that are deliberately not implemented yet.
 * The pipeline orchestrator treats it as "business logic not wired up" and
 * aborts the run gracefully instead of retrying forever.
 */
export class NotImplementedError extends Error {
  constructor(what: string) {
    super(`${what} is not implemented yet (skeleton)`);
    this.name = 'NotImplementedError';
  }
}
