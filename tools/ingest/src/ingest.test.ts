import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createIngestTool } from './index';
import { generateItems, readItemsFromFile } from './data';
import { createLogger } from '@repo/shared';

const tool = createIngestTool();
const ctx = {
  runId: 'test-run',
  stepId: 'ingest',
  logger: createLogger({ level: 'error', sink: () => {} }),
};

describe('ingest tool', () => {
  it('generates deterministic items from a seed', () => {
    const a = generateItems(5, 42);
    const b = generateItems(5, 42);
    expect(a).toEqual(b);
    expect(a).toHaveLength(5);
    expect(a[0]!.id).toBe('rec-0');
    expect(typeof a[0]!.value).toBe('number');
  });

  it('runs end-to-end with the generated source', async () => {
    const out = await tool.run({ source: 'generated', generate: { count: 3, seed: 1 } }, ctx);
    expect(out.items).toHaveLength(3);
    expect(out.datasetId).toMatch(/^ds_/);
    expect(() => new Date(out.ingestedAt)).not.toThrow();
  });

  it('reads items from a JSON file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ingest-'));
    const file = join(dir, 'data.json');
    writeFileSync(
      file,
      JSON.stringify([
        { id: 'x', value: 5 },
        { id: 'y', value: 9 },
      ]),
    );
    const items = await readItemsFromFile(file);
    expect(items).toEqual([
      { id: 'x', value: 5 },
      { id: 'y', value: 9 },
    ]);
  });

  it('throws when the source file is missing', async () => {
    await expect(
      tool.run({ source: 'file', file: { path: '/no/such/file.json' } }, ctx),
    ).rejects.toThrow(/cannot read source file/);
  });

  it('rejects invalid input (count must be positive)', () => {
    const bad = tool.inputSchema.safeParse({
      source: 'generated',
      generate: { count: 0, seed: 1 },
    });
    expect(bad.success).toBe(false);
  });
});
