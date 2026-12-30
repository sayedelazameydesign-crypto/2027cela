import { MAX_ITEMS, z } from '@repo/shared';

/**
 * Contract version 1.0.0 of the ingest tool.
 * Backward-compatible changes: adding OPTIONAL input fields or ADDING output fields.
 * Breaking changes require a new major version (see docs/adr-001-contract-versioning.md).
 */
export const INGEST_CONTRACT_VERSION = '1.0.0';

export const ingestInputSchema = z
  .object({
    source: z.enum(['file', 'generated']),
    file: z.object({ path: z.string().min(1) }).optional(),
    generate: z
      .object({
        count: z.number().finite().int().positive().max(MAX_ITEMS),
        seed: z.number().finite(),
      })
      .optional(),
  })
  .refine((v) => (v.source === 'file' ? v.file !== undefined : v.generate !== undefined), {
    message: 'Provide file.path when source="file"; provide generate when source="generated"',
    path: ['source'],
  });

export const ingestOutputSchema = z.object({
  datasetId: z.string().min(1),
  ingestedAt: z.string().datetime({ offset: true }),
  items: z
    .array(z.object({ id: z.string().min(1), value: z.number().finite() }))
    .min(1)
    .max(MAX_ITEMS),
});
