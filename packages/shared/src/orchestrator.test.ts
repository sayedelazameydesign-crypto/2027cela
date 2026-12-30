import { describe, it, expect } from 'vitest';
import { z } from './schemas';
import { Orchestrator, type WorkflowDefinition } from './orchestrator';
import { createLogger } from './logger';
import { WorkflowDefinitionError } from './errors';
import type { Tool, ToolContext } from './contracts';

const silent = () => createLogger({ level: 'error', sink: () => {} });

function makeTool(opts: {
  id: string;
  input: z.ZodTypeAny;
  output: z.ZodTypeAny;
  run: (input: unknown) => unknown;
}): Tool<z.ZodTypeAny, z.ZodTypeAny> {
  return {
    id: opts.id,
    version: '1.0.0',
    inputSchema: opts.input,
    outputSchema: opts.output,
    run: opts.run as never,
  };
}

const echoWorkflow: WorkflowDefinition = {
  id: 'wf-echo',
  version: '1.0.0',
  steps: [
    { stepId: 'a', toolId: 'a', input: { trigger: true } },
    { stepId: 'b', toolId: 'b', input: { fields: { value: { step: 'a', field: 'value' } } } },
  ],
};

describe('Orchestrator', () => {
  it('runs a happy path and passes outputs between steps', async () => {
    const events: string[] = [];
    const orch = new Orchestrator({
      logger: silent(),
      onStage: (e) => events.push(`${e.type}:${e.stepId}`),
    });
    orch.register(
      makeTool({
        id: 'a',
        input: z.object({ value: z.number() }),
        output: z.object({ value: z.number() }),
        run: (i) => i,
      }),
    );
    orch.register(
      makeTool({
        id: 'b',
        input: z.object({ value: z.number() }),
        output: z.object({ value: z.number() }),
        run: (i) => i,
      }),
    );

    const res = await orch.run(echoWorkflow, { value: 7 });

    expect(res.status).toBe('ok');
    expect(res.output).toEqual({ value: 7 });
    expect(res.steps).toHaveLength(2);
    expect(events).toEqual(['start:a', 'success:a', 'start:b', 'success:b']);
  });

  it('flags a missing tool clearly and names the stage', async () => {
    const orch = new Orchestrator({ logger: silent() });
    const res = await orch.run(echoWorkflow, { value: 1 });

    expect(res.status).toBe('failed');
    expect(res.failedStep).toBe('a');
    expect(res.failedTool).toBe('a');
    expect(res.steps[0]!.status).toBe('failed');
    if (res.steps[0]!.status === 'failed') {
      expect(res.steps[0]!.stage).toBe('missing-tool');
    }
  });

  it('stops on input contract violation and reports the issues', async () => {
    const orch = new Orchestrator({ logger: silent() });
    orch.register(
      makeTool({
        id: 'a',
        input: z.object({ value: z.number() }),
        output: z.object({ value: z.number() }),
        run: (i) => i,
      }),
    );
    orch.register(
      makeTool({
        id: 'b',
        input: z.object({ value: z.number() }),
        output: z.object({ value: z.number() }),
        run: (i) => i,
      }),
    );

    const res = await orch.run(echoWorkflow, { value: 'not-a-number' });

    expect(res.status).toBe('failed');
    expect(res.failedStep).toBe('a');
    if (res.steps[0]!.status === 'failed') {
      expect(res.steps[0]!.stage).toBe('input');
      expect(res.steps[0]!.issues?.length).toBeGreaterThan(0);
    }
  });

  it('stops on output contract violation', async () => {
    const orch = new Orchestrator({ logger: silent() });
    orch.register(
      makeTool({
        id: 'a',
        input: z.object({ value: z.number() }),
        output: z.object({ value: z.number() }),
        run: () => ({ wrong: true }),
      }),
    );
    orch.register(
      makeTool({
        id: 'b',
        input: z.object({ value: z.number() }),
        output: z.object({ value: z.number() }),
        run: (i) => i,
      }),
    );

    const res = await orch.run(echoWorkflow, { value: 1 });

    expect(res.status).toBe('failed');
    expect(res.failedStep).toBe('a');
    if (res.steps[0]!.status === 'failed') {
      expect(res.steps[0]!.stage).toBe('output');
    }
  });

  it('wraps a thrown error as an execution failure (never swallowed)', async () => {
    const orch = new Orchestrator({ logger: silent() });
    orch.register(
      makeTool({
        id: 'a',
        input: z.object({ value: z.number() }),
        output: z.object({ value: z.number() }),
        run: () => {
          throw new Error('boom');
        },
      }),
    );
    orch.register(
      makeTool({
        id: 'b',
        input: z.object({ value: z.number() }),
        output: z.object({ value: z.number() }),
        run: (i) => i,
      }),
    );

    const res = await orch.run(echoWorkflow, { value: 1 });

    expect(res.status).toBe('failed');
    if (res.steps[0]!.status === 'failed') {
      expect(res.steps[0]!.stage).toBe('execution');
      expect(res.steps[0]!.error).toContain('boom');
    }
  });

  it('passes a non-aborted AbortSignal to the tool context', async () => {
    let seenSignal: AbortSignal | undefined;
    const orch = new Orchestrator({ logger: silent() });
    orch.register({
      id: 'a',
      version: '1.0.0',
      inputSchema: z.object({ value: z.number() }),
      outputSchema: z.object({ value: z.number() }),
      run: async (input: { value: number }, ctx: ToolContext) => {
        seenSignal = ctx.signal;
        return input;
      },
    } as never);
    const res = await orch.run(
      { id: 'wf', version: '1', steps: [{ stepId: 'a', toolId: 'a', input: { trigger: true } }] },
      { value: 1 },
    );
    expect(res.status).toBe('ok');
    expect(seenSignal).toBeInstanceOf(AbortSignal);
    expect(seenSignal!.aborted).toBe(false);
  });

  it('fails a step that exceeds its timeout and aborts its signal', async () => {
    let aborted = false;
    const orch = new Orchestrator({ logger: silent(), stepTimeoutMs: 20 });
    orch.register({
      id: 'slow',
      version: '1.0.0',
      inputSchema: z.object({}),
      outputSchema: z.object({ done: z.boolean() }),
      run: (_input: unknown, ctx: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          ctx.signal.addEventListener('abort', () => {
            aborted = true;
            reject(new Error('aborted by orchestrator'));
          });
          setTimeout(() => _resolve({ done: true }), 5000).unref?.();
        }),
    } as never);
    const res = await orch.run(
      {
        id: 'wf',
        version: '1',
        steps: [{ stepId: 'slow', toolId: 'slow', input: { trigger: true } }],
      },
      {},
    );
    expect(res.status).toBe('failed');
    expect(aborted).toBe(true);
    if (res.steps[0]!.status === 'failed') {
      expect(res.steps[0]!.stage).toBe('execution');
      expect(res.steps[0]!.error).toContain('timed out after 20ms');
    }
  });

  it('honours a per-step timeout override', async () => {
    const orch = new Orchestrator({ logger: silent(), stepTimeoutMs: 60_000 });
    orch.register({
      id: 'slow',
      version: '1.0.0',
      inputSchema: z.object({}),
      outputSchema: z.object({ done: z.boolean() }),
      run: () => new Promise((res) => setTimeout(() => res({ done: true }), 30).unref?.()),
    } as never);
    const res = await orch.run(
      {
        id: 'wf',
        version: '1',
        steps: [{ stepId: 'slow', toolId: 'slow', timeoutMs: 10, input: { trigger: true } }],
      },
      {},
    );
    expect(res.status).toBe('failed');
    if (res.steps[0]!.status === 'failed') {
      expect(res.steps[0]!.error).toContain('timed out after 10ms');
    }
  });

  it('fails with stage "version" when the required tool version mismatches', async () => {
    const orch = new Orchestrator({ logger: silent() });
    orch.register(
      makeTool({ id: 'a', input: z.object({}), output: z.object({}), run: () => ({}) }),
    );
    const res = await orch.run({
      id: 'wf',
      version: '1',
      steps: [{ stepId: 'a', toolId: 'a', toolVersion: '9.9.9', input: { trigger: true } }],
    });
    expect(res.status).toBe('failed');
    if (res.steps[0]!.status === 'failed') {
      expect(res.steps[0]!.stage).toBe('version');
      expect(res.steps[0]!.error).toContain('version mismatch');
      expect(res.steps[0]!.error).toContain('9.9.9');
    }
  });

  it('converts a non-zod boundary throw into a structured input failure', async () => {
    const orch = new Orchestrator({ logger: silent() });
    orch.register(
      makeTool({
        id: 'a',
        input: z.object({ v: z.number() }).transform(() => {
          throw new Error('kaboom');
        }),
        output: z.object({}),
        run: () => ({}),
      }),
    );
    const res = await orch.run(
      { id: 'wf', version: '1', steps: [{ stepId: 'a', toolId: 'a', input: { trigger: true } }] },
      { v: 1 },
    );
    expect(res.status).toBe('failed');
    if (res.steps[0]!.status === 'failed') {
      expect(res.steps[0]!.stage).toBe('input');
      expect(res.steps[0]!.error).toContain('kaboom');
      expect(res.steps[0]!.issues?.length).toBeGreaterThan(0);
    }
  });

  it('statically rejects duplicate step ids, unknown/later references, and bad field paths', async () => {
    const orch = new Orchestrator({ logger: silent() });
    orch.register(
      makeTool({ id: 'a', input: z.object({}), output: z.object({}), run: () => ({}) }),
    );
    const step = (stepId: string, input: WorkflowDefinition['steps'][number]['input']) =>
      ({
        stepId,
        toolId: 'a',
        input,
      }) as WorkflowDefinition['steps'][number];

    await expect(
      orch.run({
        id: 'wf',
        version: '1',
        steps: [step('a', { trigger: true }), step('a', { trigger: true })],
      }),
    ).rejects.toThrow(WorkflowDefinitionError);
    await expect(
      orch.run({
        id: 'wf',
        version: '1',
        steps: [step('a', { trigger: true }), step('a', { trigger: true })],
      }),
    ).rejects.toThrow(/duplicate stepId/);

    await expect(
      orch.run({
        id: 'wf',
        version: '1',
        steps: [step('a', { step: 'nope' })],
      }),
    ).rejects.toThrow(/unknown step "nope"/);

    await expect(
      orch.run({
        id: 'wf',
        version: '1',
        steps: [step('a', { step: 'b' }), step('b', { trigger: true })],
      }),
    ).rejects.toThrow(/later step "b"/);

    await expect(
      orch.run({
        id: 'wf',
        version: '1',
        steps: [step('a', { trigger: true }), step('b', { step: 'a', field: 'x..y' })],
      }),
    ).rejects.toThrow(/malformed/);
  });

  it('refuses to register the same tool id twice', () => {
    const orch = new Orchestrator({ logger: silent() });
    const t = makeTool({
      id: 'dup',
      input: z.object({}),
      output: z.object({}),
      run: () => ({}),
    });
    orch.register(t);
    expect(() => orch.register(t)).toThrow(/already registered/);
  });
});
