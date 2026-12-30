import { z, zodToIssues } from './schemas';
import { createLogger, type Logger } from './logger';
import type { Tool, ToolContext } from './contracts';
import {
  ContractValidationError,
  ToolExecutionError,
  WorkflowDefinitionError,
  type ValidationIssue,
} from './errors';

/**
 * How a step obtains its input.
 *
 * - `{ trigger: true }`            -> the workflow's initial trigger input.
 * - `{ step: 'x' }`               -> the entire output object of step 'x'.
 * - `{ step: 'x', field: 'foo' }` -> a single field of step 'x' output.
 * - `{ fields: { a: { step: 'x', field: 'foo' } } }`
 *                                 -> compose an input object from several
 *                                    previous steps' outputs.
 */
export type StepInputSource =
  | { trigger: true }
  | { step: string; field?: string }
  | { fields: Record<string, { step: string; field?: string }> };

export interface StepDefinition {
  /** Unique within the workflow. */
  stepId: string;
  /** Must match a registered tool's `id`. */
  toolId: string;
  /**
   * Optional exact tool contract version required by this step. When set,
   * the step fails (stage `version`) unless the registered tool's version
   * matches. Prefer the tool's exported version constant over a literal.
   */
  toolVersion?: string;
  /** Per-step execution timeout in milliseconds; overrides the default. */
  timeoutMs?: number;
  input: StepInputSource;
}

export interface WorkflowDefinition {
  id: string;
  version: string;
  description?: string;
  steps: StepDefinition[];
}

export interface StepResultOk {
  stepId: string;
  toolId: string;
  status: 'ok';
  output: unknown;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
}

export interface StepResultFailed {
  stepId: string;
  toolId: string;
  status: 'failed';
  stage: 'input' | 'output' | 'execution' | 'resolution' | 'missing-tool' | 'version';
  error: string;
  issues?: ValidationIssue[];
  startedAt: string;
  finishedAt: string;
  durationMs: number;
}

export type StepResult = StepResultOk | StepResultFailed;

export interface WorkflowResult {
  workflowId: string;
  workflowVersion: string;
  runId: string;
  status: 'ok' | 'failed';
  failedStep?: string;
  failedTool?: string;
  steps: StepResult[];
  /** The output of the last successful step (undefined when the run failed). */
  output?: unknown;
}

export interface StageEvent {
  type: 'start' | 'success' | 'failure';
  stepId: string;
  toolId: string;
  durationMs?: number;
  stage?: string;
}

export interface OrchestratorOptions {
  logger?: Logger;
  /** Observe stage lifecycle (used by tests / telemetry). */
  onStage?: (event: StageEvent) => void;
  /** Default per-step timeout in milliseconds. Defaults to 30s. */
  stepTimeoutMs?: number;
}

/** Default per-step execution timeout when neither option nor step sets one. */
export const DEFAULT_STEP_TIMEOUT_MS = 30_000;

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/** Collect every step reference (and field path) a step input source uses. */
function inputReferences(source: StepInputSource): { step: string; field?: string }[] {
  if ('trigger' in source) return [];
  if ('fields' in source) return Object.values(source.fields);
  return [source];
}

function isValidFieldPath(field: string): boolean {
  return field.trim() !== '' && field.split('.').every((part) => part.trim() !== '');
}

/**
 * Static validation of a workflow definition, run before any step executes.
 * Catches structural programmer errors early: duplicate step ids, references
 * to unknown / self / later steps, malformed field paths, and invalid
 * timeout or version values. Throws `WorkflowDefinitionError` listing every
 * problem found. Tool registration is intentionally NOT checked here — an
 * unregistered tool is reported at runtime as a `missing-tool` step failure.
 */
export function validateWorkflowDefinition(def: WorkflowDefinition): void {
  const problems: string[] = [];
  const wfId =
    def && typeof def === 'object' && isNonEmptyString((def as WorkflowDefinition).id)
      ? (def as WorkflowDefinition).id
      : '(missing id)';
  if (!def || typeof def !== 'object') {
    throw new WorkflowDefinitionError(wfId, ['workflow definition must be an object']);
  }
  if (wfId === '(missing id)') problems.push('workflow id must be a non-empty string');
  if (!isNonEmptyString(def.version)) {
    problems.push('workflow version must be a non-empty string');
  }
  if (!Array.isArray(def.steps) || def.steps.length === 0) {
    problems.push('workflow must declare at least one step');
    throw new WorkflowDefinitionError(wfId, problems);
  }

  const allStepIds = new Set(def.steps.map((s) => (isNonEmptyString(s?.stepId) ? s.stepId : '')));
  const seen = new Set<string>();

  def.steps.forEach((step, index) => {
    const at = `step[${index}]${isNonEmptyString(step?.stepId) ? ` "${step.stepId}"` : ''}`;
    if (!step || typeof step !== 'object') {
      problems.push(`${at}: step definition must be an object`);
      return;
    }
    if (!isNonEmptyString(step.stepId)) {
      problems.push(`${at}: stepId must be a non-empty string`);
    } else if (seen.has(step.stepId)) {
      problems.push(`${at}: duplicate stepId "${step.stepId}"`);
    }
    if (!isNonEmptyString(step.toolId)) {
      problems.push(`${at}: toolId must be a non-empty string`);
    }
    if (step.toolVersion !== undefined && !isNonEmptyString(step.toolVersion)) {
      problems.push(`${at}: toolVersion must be a non-empty string when set`);
    }
    if (
      step.timeoutMs !== undefined &&
      (typeof step.timeoutMs !== 'number' ||
        !Number.isFinite(step.timeoutMs) ||
        step.timeoutMs <= 0)
    ) {
      problems.push(`${at}: timeoutMs must be a positive finite number when set`);
    }

    const source = step.input;
    const variants =
      source && typeof source === 'object'
        ? (['trigger', 'fields', 'step'] as const).filter((k) => k in source)
        : [];
    if (!source || typeof source !== 'object' || variants.length !== 1) {
      problems.push(
        `${at}: input must be exactly one of { trigger: true }, { step, field? }, or { fields }`,
      );
    } else {
      if ('trigger' in source && source.trigger !== true) {
        problems.push(`${at}: input.trigger must be true`);
      }
      if ('fields' in source) {
        for (const key of Object.keys(source.fields ?? {})) {
          if (key.trim() === '') problems.push(`${at}: fields keys must be non-empty strings`);
        }
      }
      for (const ref of inputReferences(source)) {
        if (!isNonEmptyString(ref?.step)) {
          problems.push(`${at}: input reference step must be a non-empty string`);
          continue;
        }
        if (ref.step === step.stepId) {
          problems.push(`${at}: input references itself ("${ref.step}")`);
        } else if (!seen.has(ref.step)) {
          problems.push(
            allStepIds.has(ref.step)
              ? `${at}: input references later step "${ref.step}" (steps may only consume earlier outputs)`
              : `${at}: input references unknown step "${ref.step}"`,
          );
        }
        if (
          ref.field !== undefined &&
          (typeof ref.field !== 'string' || !isValidFieldPath(ref.field))
        ) {
          problems.push(
            `${at}: input field path "${String(ref.field)}" is malformed (expected dot-separated non-empty segments)`,
          );
        }
      }
    }

    if (isNonEmptyString(step.stepId)) seen.add(step.stepId);
  });

  if (problems.length > 0) {
    throw new WorkflowDefinitionError(wfId, problems);
  }
}

function getPath(value: unknown, path: string): unknown {
  let cur: unknown = value;
  for (const part of path.split('.')) {
    if (cur == null) return undefined;
    if (Array.isArray(cur)) {
      const idx = Number(part);
      cur = Number.isNaN(idx) ? undefined : cur[idx];
    } else if (typeof cur === 'object') {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

function resolveInput(
  source: StepInputSource,
  trigger: unknown,
  outputs: Map<string, unknown>,
): unknown {
  if ('trigger' in source) return trigger;

  if ('fields' in source) {
    const obj: Record<string, unknown> = {};
    for (const [key, ref] of Object.entries(source.fields)) {
      if (!outputs.has(ref.step)) {
        throw new Error(`step "${ref.step}" has not produced output yet (check step order)`);
      }
      const out = outputs.get(ref.step);
      obj[key] = ref.field ? getPath(out, ref.field) : out;
    }
    return obj;
  }

  if (!outputs.has(source.step)) {
    throw new Error(`step "${source.step}" has not produced output yet (check step order)`);
  }
  const out = outputs.get(source.step);
  return source.field ? getPath(out, source.field) : out;
}

let runCounter = 0;
function nextRunId(workflowId: string): string {
  runCounter += 1;
  return `${workflowId}-r${runCounter}-${Date.now().toString(36)}`;
}

function timeoutError(stepId: string, timeoutMs: number): Error {
  const err = new Error(`step "${stepId}" timed out after ${timeoutMs}ms`);
  err.name = 'TimeoutError';
  return err;
}

/**
 * Central coordinator. It owns step ordering and result passing, statically
 * validates the definition before running, validates every input/output
 * boundary, bounds each step with a timeout/abort signal, logs each stage,
 * and stops the path clearly when a stage fails. Every boundary failure —
 * contract violations, tool throws, timeouts, non-zod parse errors — is
 * reported as a structured failed step inside the `WorkflowResult`; only a
 * structurally invalid definition throws (`WorkflowDefinitionError`).
 * Tools never call each other and never see each other's internals.
 */
export class Orchestrator {
  private readonly tools = new Map<string, Tool<z.ZodTypeAny, z.ZodTypeAny>>();
  private readonly logger: Logger;
  private readonly onStage?: (event: StageEvent) => void;
  private readonly stepTimeoutMs: number;

  constructor(opts: OrchestratorOptions = {}) {
    if (
      opts.stepTimeoutMs !== undefined &&
      (!Number.isFinite(opts.stepTimeoutMs) || opts.stepTimeoutMs <= 0)
    ) {
      throw new Error('Orchestrator: stepTimeoutMs must be a positive finite number');
    }
    this.logger = opts.logger ?? createLogger();
    this.onStage = opts.onStage;
    this.stepTimeoutMs = opts.stepTimeoutMs ?? DEFAULT_STEP_TIMEOUT_MS;
  }

  register(tool: Tool<z.ZodTypeAny, z.ZodTypeAny>): this {
    if (this.tools.has(tool.id)) {
      throw new Error(`Tool "${tool.id}" is already registered`);
    }
    this.tools.set(tool.id, tool);
    this.logger.debug('orchestrator.register', { toolId: tool.id, version: tool.version });
    return this;
  }

  get registeredToolIds(): string[] {
    return [...this.tools.keys()];
  }

  async run(def: WorkflowDefinition, trigger?: unknown): Promise<WorkflowResult> {
    // Fail fast on structural errors; no step runs against a broken graph.
    validateWorkflowDefinition(def);

    const runId = nextRunId(def.id);
    const outputs = new Map<string, unknown>();
    const steps: StepResult[] = [];
    const startedAt = new Date().toISOString();

    this.logger.info('workflow.start', {
      workflowId: def.id,
      workflowVersion: def.version,
      runId,
      stepCount: def.steps.length,
    });

    for (const step of def.steps) {
      const result = await this.runStep(step, def, runId, trigger, outputs);
      steps.push(result);
      if (result.status === 'failed') {
        return this.finish(def, runId, steps, step.stepId, step.toolId, startedAt);
      }
      outputs.set(step.stepId, result.output);
    }

    return this.finish(def, runId, steps, undefined, undefined, startedAt);
  }

  /** Wrap any boundary parse failure in the shared contract error type. */
  private contractFailure(
    tool: Tool<z.ZodTypeAny, z.ZodTypeAny>,
    stepId: string,
    stage: 'input' | 'output',
    err: unknown,
  ): { message: string; issues: ValidationIssue[] } {
    const issues: ValidationIssue[] =
      err instanceof z.ZodError ? zodToIssues(err) : [{ path: [], message: errorMessage(err) }];
    const failure = new ContractValidationError(tool.id, stepId, stage, issues, err);
    return { message: failure.message, issues };
  }

  private async runStep(
    step: StepDefinition,
    def: WorkflowDefinition,
    runId: string,
    trigger: unknown,
    outputs: Map<string, unknown>,
  ): Promise<StepResult> {
    const startedAt = new Date().toISOString();
    const t0 = Date.now();

    const fail = (
      stage: StepResultFailed['stage'],
      error: string,
      issues?: ValidationIssue[],
    ): StepResultFailed => {
      const finishedAt = new Date().toISOString();
      const durationMs = Date.now() - t0;
      this.logger.error('step.failed', {
        stepId: step.stepId,
        toolId: step.toolId,
        stage,
        error,
        workflowId: def.id,
        runId,
        durationMs,
      });
      this.onStage?.({
        type: 'failure',
        stepId: step.stepId,
        toolId: step.toolId,
        stage,
        durationMs,
      });
      return {
        stepId: step.stepId,
        toolId: step.toolId,
        status: 'failed',
        stage,
        error,
        issues,
        startedAt,
        finishedAt,
        durationMs,
      };
    };

    const tool = this.tools.get(step.toolId);
    if (!tool) {
      return fail('missing-tool', `Tool "${step.toolId}" is not registered with the orchestrator`);
    }

    if (step.toolVersion !== undefined && step.toolVersion !== tool.version) {
      return fail(
        'version',
        `Tool "${tool.id}" version mismatch: workflow requires "${step.toolVersion}" but the registered tool is "${tool.version}"`,
      );
    }

    this.logger.info('step.start', {
      stepId: step.stepId,
      toolId: step.toolId,
      workflowId: def.id,
      runId,
    });
    this.onStage?.({ type: 'start', stepId: step.stepId, toolId: step.toolId });

    let resolvedInput: unknown;
    try {
      resolvedInput = resolveInput(step.input, trigger, outputs);
    } catch (err) {
      return fail('resolution', errorMessage(err));
    }

    let inputValue: unknown;
    try {
      inputValue = tool.inputSchema.parse(resolvedInput);
    } catch (err) {
      const { message, issues } = this.contractFailure(tool, step.stepId, 'input', err);
      return fail('input', message, issues);
    }

    const timeoutMs = step.timeoutMs ?? this.stepTimeoutMs;
    const controller = new AbortController();
    const ctx: ToolContext = {
      runId,
      stepId: step.stepId,
      logger: this.logger,
      signal: controller.signal,
    };

    let rawOutput: unknown;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // Promise.resolve().then(...) also converts a synchronous throw from
      // run() into a rejection so the race below handles both uniformly.
      const runPromise = Promise.resolve().then(() => tool.run(inputValue, ctx));
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(timeoutError(step.stepId, timeoutMs));
        }, timeoutMs);
      });
      rawOutput = await Promise.race([runPromise, timeoutPromise]);
    } catch (err) {
      const failure = new ToolExecutionError(tool.id, step.stepId, err);
      return fail('execution', failure.message);
    } finally {
      if (timer) clearTimeout(timer);
    }

    let outputValue: unknown;
    try {
      outputValue = tool.outputSchema.parse(rawOutput);
    } catch (err) {
      const { message, issues } = this.contractFailure(tool, step.stepId, 'output', err);
      return fail('output', message, issues);
    }

    const finishedAt = new Date().toISOString();
    const durationMs = Date.now() - t0;
    this.logger.info('step.ok', {
      stepId: step.stepId,
      toolId: tool.id,
      workflowId: def.id,
      runId,
      durationMs,
    });
    this.onStage?.({ type: 'success', stepId: step.stepId, toolId: tool.id, durationMs });

    return {
      stepId: step.stepId,
      toolId: tool.id,
      status: 'ok',
      output: outputValue,
      startedAt,
      finishedAt,
      durationMs,
    };
  }

  private finish(
    def: WorkflowDefinition,
    runId: string,
    steps: StepResult[],
    failedStep: string | undefined,
    failedTool: string | undefined,
    startedAt: string,
  ): WorkflowResult {
    const status: 'ok' | 'failed' = failedStep ? 'failed' : 'ok';
    const lastOk = [...steps].reverse().find((s) => s.status === 'ok');
    const result: WorkflowResult = {
      workflowId: def.id,
      workflowVersion: def.version,
      runId,
      status,
      failedStep,
      failedTool,
      steps,
      output: status === 'ok' ? lastOk?.output : undefined,
    };
    const finishedAt = new Date().toISOString();
    if (status === 'failed') {
      this.logger.error('workflow.failed', {
        workflowId: def.id,
        workflowVersion: def.version,
        runId,
        failedStep,
        failedTool,
        startedAt,
        finishedAt,
      });
    } else {
      this.logger.info('workflow.ok', {
        workflowId: def.id,
        workflowVersion: def.version,
        runId,
        stepCount: steps.length,
        startedAt,
        finishedAt,
      });
    }
    return result;
  }
}
