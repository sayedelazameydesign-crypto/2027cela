import { z } from '@repo/shared';
import type { Tool, ToolContext } from '@repo/shared';
import { ingestInputSchema, ingestOutputSchema } from './contract';
import { createHash } from 'node:crypto';
import { readItemsFromFile, generateItems, type RawItem } from './data';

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

export async function runIngest(input: IngestInput, _ctx: ToolContext): Promise<IngestOutput> {
  let items;
  if (input.source === 'file') {
    if (!input.file) throw new Error('ingest: file.path is required when source="file"');
    items = await readItemsFromFile(input.file.path);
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

export function createIngestTool(): Tool<typeof ingestInputSchema, typeof ingestOutputSchema> {
  return {
    id: 'ingest',
    version: '1.0.0',
    description: 'Loads raw records from a file or generates a deterministic sample dataset.',
    inputSchema: ingestInputSchema,
    outputSchema: ingestOutputSchema,
    run: runIngest,
  };
}
