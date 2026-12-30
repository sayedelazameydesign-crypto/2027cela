import { MAX_ITEMS, z } from '@repo/shared';

/**
 * Contract version 1.0.0 of the report tool.
 * Output is a summary; `outputPath` is optional so the tool can run purely in memory.
 */
export const REPORT_CONTRACT_VERSION = '1.0.0';

export const reportInputSchema = z.object({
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
  /**
   * Optional file to write the markdown report to. Writing is idempotent:
   * the same input always produces the same file content (overwrite, never append).
   */
  outputPath: z.string().min(1).optional(),
});

export const reportOutputSchema = z.object({
  datasetId: z.string().min(1),
  total: z.number().finite().int().positive(),
  buckets: z.object({
    low: z.number().finite().int().min(0),
    mid: z.number().finite().int().min(0),
    high: z.number().finite().int().min(0),
  }),
  mean: z.number().finite(),
  markdown: z.string().min(1),
  writtenTo: z.string().min(1).optional(),
});
