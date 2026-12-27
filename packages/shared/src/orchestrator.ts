import { z } from './schemas';
import { createLogger, type Logger } from './logger';
import type { Tool, ToolContext } from './contracts';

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
  stage: 'input' | 'output' | 'execution' | 'resolution' | 'missing-tool';
  error: string;
  issues?: import('./errors').ValidationIssue[];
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

/**
 * Central coordinator. It owns step ordering and result passing, validates
 * every input/output boundary, logs each stage, and stops the path clearly
 * when a stage fails. Tools never call each other and never see each other's
 * internals.
 */
export class Orchestrator {
  private readonly tools = new Map<string, Tool<z.ZodTypeAny, z.ZodTypeAny>>();
  private readonly logger: Logger;
  private readonly onStage?: (event: StageEvent) => void;

  constructor(opts: OrchestratorOptions = {}) {
    this.logger = opts.logger ?? createLogger();
    this.onStage = opts.onStage;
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
      issues?: import('./errors').ValidationIssue[],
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
      return fail('resolution', err instanceof Error ? err.message : String(err));
    }

    let inputValue: unknown;
    try {
      inputValue = tool.inputSchema.parse(resolvedInput);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return fail(
          'input',
          `Input contract violated for tool "${tool.id}"`,
          err.issues.map(toIssue),
        );
      }
      throw err;
    }

    let rawOutput: unknown;
    try {
      const ctx: ToolContext = { runId, stepId: step.stepId, logger: this.logger };
      rawOutput = await tool.run(inputValue, ctx);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return fail('execution', `Tool "${tool.id}" threw during execution: ${message}`);
    }

    let outputValue: unknown;
    try {
      outputValue = tool.outputSchema.parse(rawOutput);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return fail(
          'output',
          `Output contract violated for tool "${tool.id}"`,
          err.issues.map(toIssue),
        );
      }
      throw err;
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

function toIssue(i: z.ZodIssue): import('./errors').ValidationIssue {
  return {
    path: i.path as (string | number)[],
    message: i.message,
    code: i.code,
  };
}
