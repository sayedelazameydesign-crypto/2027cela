/**
 * Error model for the workflow system.
 *
 * Every failure names the tool and the stage where it happened. The
 * orchestrator reports that on its failed step result (`stage`, `error`,
 * `issues`); a tool that wants to fail with a richer value can throw one of
 * these classes instead of a bare `Error`. Errors are never hidden.
 */

export type ErrorStage =
  'input' | 'output' | 'execution' | 'resolution' | 'missing-tool' | 'version';

export interface ValidationIssue {
  /** JSON-path-like location of the problem inside the validated value. */
  path: (string | number)[];
  message: string;
  code?: string;
}

export class WorkflowError extends Error {
  public readonly details?: Record<string, unknown>;

  constructor(message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = new.target.name;
    this.details = details;
    // Restore prototype chain when targeting older runtimes.
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * Raised when a value violates a tool's declared contract (input or output).
 * Tool authors may throw this directly to signal a contract-level problem;
 * the orchestrator also produces equivalent failures when it validates
 * boundaries itself.
 */
export class ContractValidationError extends WorkflowError {
  public readonly toolId: string;
  public readonly stepId: string;
  public readonly stage: ErrorStage;
  public readonly issues: ValidationIssue[];

  constructor(
    toolId: string,
    stepId: string,
    stage: ErrorStage,
    issues: ValidationIssue[],
    cause?: unknown,
  ) {
    const summary = issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
    super(`Contract violation in tool "${toolId}" at step "${stepId}" (${stage}): ${summary}`, {
      toolId,
      stepId,
      stage,
      issues,
      cause,
    });
    this.toolId = toolId;
    this.stepId = stepId;
    this.stage = stage;
    this.issues = issues;
  }
}

/**
 * Raised when a tool throws while executing. The orchestrator wraps any thrown
 * error in this type so the failure is reported uniformly and never swallowed.
 */
export class ToolExecutionError extends WorkflowError {
  public readonly toolId: string;
  public readonly stepId: string;

  constructor(toolId: string, stepId: string, cause: unknown) {
    const msg = cause instanceof Error ? cause.message : String(cause);
    super(`Tool "${toolId}" failed at step "${stepId}": ${msg}`, { toolId, stepId, cause });
    this.toolId = toolId;
    this.stepId = stepId;
  }
}

/**
 * Raised when a workflow definition is structurally invalid (duplicate step
 * ids, references to unknown/later steps, malformed field paths, ...).
 * Detected by static validation before any step executes, so a broken
 * definition fails fast and never half-runs. This is a programmer error,
 * not a runtime step failure, so it is thrown rather than reported as a
 * step result.
 */
export class WorkflowDefinitionError extends WorkflowError {
  public readonly workflowId: string;
  public readonly problems: string[];

  constructor(workflowId: string, problems: string[]) {
    super(`Invalid workflow definition "${workflowId}": ${problems.join('; ')}`, {
      workflowId,
      problems,
    });
    this.workflowId = workflowId;
    this.problems = problems;
  }
}
