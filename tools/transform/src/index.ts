import { z } from '@repo/shared';
import type { Tool, ToolContext } from '@repo/shared';
import { transformInputSchema, transformOutputSchema } from './contract';

export type TransformInput = z.infer<typeof transformInputSchema>;
export type TransformOutput = z.infer<typeof transformOutputSchema>;

const DEFAULT_THRESHOLDS = { low: 1 / 3, high: 2 / 3 };

/**
 * Pure function: same input always yields the same output, so re-running the
 * step is safe (idempotent) and easy to test offline.
 */
export function runTransform(input: TransformInput, _ctx: ToolContext): TransformOutput {
  const values = input.items.map((i) => i.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const t = input.thresholds ?? DEFAULT_THRESHOLDS;

  if (t.low > t.high) {
    throw new Error('transform: thresholds.low must be <= thresholds.high');
  }

  const items = input.items.map((item) => {
    // When all values are equal there is no spread; normalize to 0 for stability.
    const normalized = span === 0 ? 0 : (item.value - min) / span;
    const bucket: 'low' | 'mid' | 'high' =
      normalized < t.low ? 'low' : normalized > t.high ? 'high' : 'mid';
    return { id: item.id, value: item.value, normalized, bucket };
  });

  return {
    datasetId: input.datasetId,
    items,
    stats: { count: items.length, min, max },
  };
}

export function createTransformTool(): Tool<
  typeof transformInputSchema,
  typeof transformOutputSchema
> {
  return {
    id: 'transform',
    version: '1.0.0',
    description: 'Min-max normalizes values to 0..1 and assigns low/mid/high buckets.',
    inputSchema: transformInputSchema,
    outputSchema: transformOutputSchema,
    run: async (input, ctx) => runTransform(input, ctx),
  };
}
