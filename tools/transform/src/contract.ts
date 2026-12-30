import { MAX_ITEMS, z } from '@repo/shared';

/**
 * Contract version 1.0.0 of the transform tool.
 * Backward-compatible changes: adding OPTIONAL input fields or ADDING output fields.
 * Breaking changes require a new major version (see docs/adr-001-contract-versioning.md).
 */
export const TRANSFORM_CONTRACT_VERSION = '1.0.0';

export const transformInputSchema = z.object({
  datasetId: z.string().min(1),
  items: z
    .array(z.object({ id: z.string().min(1), value: z.number().finite() }))
    .min(1)
    .max(MAX_ITEMS),
  /** Optional, added in 1.0.0 as non-breaking: low/high thresholds on the 0..1 scale. */
  thresholds: z
    .object({
      low: z.number().finite().min(0).max(1),
      high: z.number().finite().min(0).max(1),
    })
    .optional(),
});

export const transformOutputSchema = z.object({
  datasetId: z.string().min(1),
  items: z
    .array(
      z.object({
        id: z.string().min(1),
        value: z.number().finite(),
        normalized: z.number().finite().min(0).max(1),
        bucket: z.enum(['low', 'mid', 'high']),
      }),
    )
    .min(1)
    .max(MAX_ITEMS),
  stats: z.object({
    count: z.number().finite().int().positive(),
    min: z.number().finite(),
    max: z.number().finite(),
  }),
});
