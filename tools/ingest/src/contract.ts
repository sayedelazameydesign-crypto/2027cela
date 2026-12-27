import { z } from '@repo/shared';

export const ingestInputSchema = z
  .object({
    source: z.enum(['file', 'generated']),
    file: z.object({ path: z.string().min(1) }).optional(),
    generate: z.object({ count: z.number().int().positive(), seed: z.number() }).optional(),
  })
  .refine((v) => (v.source === 'file' ? v.file !== undefined : v.generate !== undefined), {
    message: 'Provide file.path when source="file"; provide generate when source="generated"',
    path: ['source'],
  });

export const ingestOutputSchema = z.object({
  datasetId: z.string().min(1),
  ingestedAt: z.string().datetime({ offset: true }),
  items: z.array(z.object({ id: z.string().min(1), value: z.number() })).min(1),
});
