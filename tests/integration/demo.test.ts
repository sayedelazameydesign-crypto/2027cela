import { describe, it, expect } from 'vitest';
import { createLogger, Orchestrator } from '@repo/shared';
import { createIngestTool } from '@repo/tool-ingest';
import { createTransformTool } from '@repo/tool-transform';
import { createReportTool } from '@repo/tool-report';
import { demoWorkflow, demoSampleTrigger } from '../../workflows/demo';

// Offline + deterministic: the ingest tool uses the seeded generator, no network.
const silent = createLogger({ level: 'error', sink: () => {} });

function build(): Orchestrator {
  return new Orchestrator({ logger: silent })
    .register(createIngestTool())
    .register(createTransformTool())
    .register(createReportTool());
}

describe('demo workflow (integration: ingest -> transform -> report)', () => {
  it('success: runs all three tools and produces a report', async () => {
    const res = await build().run(demoWorkflow, demoSampleTrigger);

    expect(res.status).toBe('ok');
    expect(res.steps.map((s) => `${s.stepId}:${s.status}`)).toEqual([
      'ingest:ok',
      'transform:ok',
      'report:ok',
    ]);
    const out = res.output as {
      total: number;
      buckets: { low: number; mid: number; high: number };
      markdown: string;
    };
    expect(out.total).toBe(10);
    expect(out.buckets.low + out.buckets.mid + out.buckets.high).toBe(10);
    expect(out.markdown).toContain('Total items: 10');
  });

  it('success: same trigger gives the same report (deterministic re-run)', async () => {
    const a = await build().run(demoWorkflow, demoSampleTrigger);
    const b = await build().run(demoWorkflow, demoSampleTrigger);
    expect((a.output as { markdown: string }).markdown).toBe(
      (b.output as { markdown: string }).markdown,
    );
  });

  it('invalid input: stops at ingest with an input-stage failure naming the tool', async () => {
    const res = await build().run(demoWorkflow, {
      source: 'generated',
      generate: { count: 0, seed: 1 },
    });

    expect(res.status).toBe('failed');
    expect(res.failedStep).toBe('ingest');
    expect(res.failedTool).toBe('ingest');
    const failed = res.steps[0];
    expect(failed?.status).toBe('failed');
    if (failed?.status === 'failed') expect(failed.stage).toBe('input');
    expect(res.steps).toHaveLength(1); // later steps never run
  });

  it('stage failure: a runtime error in transform stops the path and names transform', async () => {
    // Swap in a transform whose execution fails (simulated fault); contract stays valid.
    const faultyTransform = {
      ...createTransformTool(),
      run: async () => {
        throw new Error('simulated transform fault');
      },
    };
    const orch = new Orchestrator({ logger: silent })
      .register(createIngestTool())
      .register(faultyTransform)
      .register(createReportTool());

    const res = await orch.run(demoWorkflow, demoSampleTrigger);

    expect(res.status).toBe('failed');
    expect(res.failedStep).toBe('transform');
    expect(res.failedTool).toBe('transform');
    const t = res.steps[1];
    if (t?.status === 'failed') {
      expect(t.stage).toBe('execution');
      expect(t.error).toContain('simulated transform fault');
    }
    expect(res.steps.some((s) => s.stepId === 'report')).toBe(false);
  });
});
