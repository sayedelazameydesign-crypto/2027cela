import { z } from '@repo/shared';
import type { Tool, ToolContext } from '@repo/shared';
import { INGEST_CONTRACT_VERSION, ingestInputSchema, ingestOutputSchema } from './contract';

export { INGEST_CONTRACT_VERSION } from './contract';
import { readItemsFromFile, generateItems, type RawItem, type ReadItemsOptions } from './data';
import { createHash } from 'node:crypto';

/**
 * Content-derived id: the same records always get the same datasetId, so
 * re-running the workflow does not create a "new" dataset for identical input.
 */
export function datasetIdFor(items: RawItem[]): string {
  const digest = createHash('sha256').update(JSON.stringify(items)).digest('hex');
  return `ds_${digest.slice(0, 16)}`;
}

export type IngestInput = z.infer<typeof ingestInputSchema>;
export type IngestOutput = z.infer<typeof ingestOutputSchema>;

/** Bound at tool creation; file sources are confined to `allowedRoot`. */
export type IngestToolOptions = ReadItemsOptions;

export async function runIngest(
  input: IngestInput,
  _ctx: ToolContext,
  opts: IngestToolOptions = {},
): Promise<IngestOutput> {
  let items;
  if (input.source === 'file') {
    if (!input.file) throw new Error('ingest: file.path is required when source="file"');
    items = await readItemsFromFile(input.file.path, opts);
  } else {
    if (!input.generate) throw new Error('ingest: generate is required when source="generated"');
    items = generateItems(input.generate.count, input.generate.seed);
  }

  return {
    datasetId: datasetIdFor(items),
    ingestedAt: new Date().toISOString(),
    items,
  };
}

export function createIngestTool(
  opts: IngestToolOptions = {},
): Tool<typeof ingestInputSchema, typeof ingestOutputSchema> {
  return {
    id: 'ingest',
    version: INGEST_CONTRACT_VERSION,
    description: 'Loads raw records from a file or generates a deterministic sample dataset.',
    inputSchema: ingestInputSchema,
    outputSchema: ingestOutputSchema,
    run: (input, ctx) => runIngest(input, ctx, opts),
  };
}
