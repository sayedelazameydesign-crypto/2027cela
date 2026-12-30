import { describe, it, expect } from 'vitest';
import { createLogger } from '@repo/shared';
import { createTransformTool, runTransform } from './index';

const ctx = {
  runId: 'r',
  stepId: 't',
  logger: createLogger({ level: 'error', sink: () => {} }),
  signal: new AbortController().signal,
};
const tool = createTransformTool();

describe('transform tool', () => {
  it('normalizes min..max to 0..1 and buckets values', () => {
    const out = runTransform(
      {
        datasetId: 'ds1',
        items: [
          { id: 'a', value: 0 },
          { id: 'b', value: 50 },
          { id: 'c', value: 100 },
        ],
      },
      ctx,
    );
    expect(out.items.map((i) => i.normalized)).toEqual([0, 0.5, 1]);
    expect(out.items.map((i) => i.bucket)).toEqual(['low', 'mid', 'high']);
    expect(out.stats).toEqual({ count: 3, min: 0, max: 100 });
  });

  it('handles a constant dataset without dividing by zero', () => {
    const out = runTransform(
      {
        datasetId: 'ds2',
        items: [
          { id: 'a', value: 7 },
          { id: 'b', value: 7 },
        ],
      },
      ctx,
    );
    expect(out.items.every((i) => i.normalized === 0)).toBe(true);
    expect(out.items.every((i) => i.bucket === 'low')).toBe(true);
  });

  it('is deterministic (safe to re-run)', () => {
    const input = {
      datasetId: 'ds3',
      items: [
        { id: 'a', value: 3 },
        { id: 'b', value: 9 },
      ],
    };
    expect(runTransform(input, ctx)).toEqual(runTransform(input, ctx));
  });

  it('honours custom thresholds', () => {
    const out = runTransform(
      {
        datasetId: 'ds4',
        items: [
          { id: 'a', value: 0 },
          { id: 'b', value: 60 },
          { id: 'c', value: 100 },
        ],
        thresholds: { low: 0.5, high: 0.7 },
      },
      ctx,
    );
    expect(out.items.map((i) => i.bucket)).toEqual(['low', 'mid', 'high']);
  });

  it('rejects invalid input (empty items) at the contract boundary', () => {
    const res = tool.inputSchema.safeParse({ datasetId: 'x', items: [] });
    expect(res.success).toBe(false);
  });

  it('handles very large inputs without RangeError (single-pass min/max)', () => {
    const items = Array.from({ length: 250_000 }, (_, i) => ({ id: `i${i}`, value: i % 1000 }));
    const out = runTransform({ datasetId: 'big', items }, ctx);
    expect(out.stats).toEqual({ count: 250_000, min: 0, max: 999 });
  });

  it('rejects inverted thresholds at runtime with a clear message', () => {
    expect(() =>
      runTransform(
        { datasetId: 'x', items: [{ id: 'a', value: 1 }], thresholds: { low: 0.9, high: 0.1 } },
        ctx,
      ),
    ).toThrow(/thresholds.low must be <= thresholds.high/);
  });
});
