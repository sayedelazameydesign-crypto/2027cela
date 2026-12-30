import { z } from './schemas';
import type { Logger } from './logger';

/**
 * Context passed to every tool run. It carries correlation ids and a logger,
 * but never secrets or other tools' internals.
 */
export interface ToolContext {
  readonly runId: string;
  readonly stepId: string;
  readonly logger: Logger;
  /**
   * Aborted when the step's timeout fires. Tools doing cancellable work
   * (I/O, timers, subprocesses) should honor it; tools that ignore it are
   * still cut off at the orchestrator boundary when the timeout elapses.
   */
  readonly signal: AbortSignal;
}

/**
 * The single contract every tool must satisfy.
 *
 * - `id` is a stable, unique identifier used by the orchestrator to route
 *   steps to the right tool.
 * - `version` is the tool's contract version (semver). Bump it when the
 *   input/output contract changes in a backward-incompatible way (see
 *   docs/adr-001-contract-versioning.md).
 * - `inputSchema` / `outputSchema` are zod schemas validated at the
 *   boundaries by the orchestrator. Keep them as the single source of truth
 *   for what a tool accepts and returns.
 */
export interface Tool<I extends z.ZodTypeAny, O extends z.ZodTypeAny> {
  readonly id: string;
  readonly version: string;
  readonly description?: string;
  readonly inputSchema: I;
  readonly outputSchema: O;
  run(input: z.infer<I>, ctx: ToolContext): Promise<z.infer<O>>;
}
