import { describe, it, expect } from 'vitest';
import { z } from './schemas';
import { Orchestrator, type WorkflowDefinition } from './orchestrator';
import { createLogger } from './logger';
import type { Tool } from './contracts';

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
