import { z } from '@repo/shared';
import type { Tool, ToolContext } from '@repo/shared';
import {
  TRANSFORM_CONTRACT_VERSION,
  transformInputSchema,
  transformOutputSchema,
} from './contract';

export { TRANSFORM_CONTRACT_VERSION } from './contract';

export type TransformInput = z.infer<typeof transformInputSchema>;
export type TransformOutput = z.infer<typeof transformOutputSchema>;

const DEFAULT_THRESHOLDS = { low: 1 / 3, high: 2 / 3 };

/**
 * Pure function: same input always yields the same output, so re-running the
 * step is safe (idempotent) and easy to test offline.
 */
export function runTransform(input: TransformInput, _ctx: ToolContext): TransformOutput {
  if (input.items.length === 0) {
    throw new Error('transform: items must not be empty');
  }
  // Single-pass min/max: spreading a large array into Math.min/Math.max
  // throws RangeError (argument-count limit) on big inputs.
  let min = Infinity;
  let max = -Infinity;
  for (const item of input.items) {
    if (item.value < min) min = item.value;
    if (item.value > max) max = item.value;
  }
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
    version: TRANSFORM_CONTRACT_VERSION,
    description: 'Min-max normalizes values to 0..1 and assigns low/mid/high buckets.',
    inputSchema: transformInputSchema,
    outputSchema: transformOutputSchema,
    run: async (input, ctx) => runTransform(input, ctx),
  };
}
