import { describe, it, expect } from 'vitest';
import { mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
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
  signal: new AbortController().signal,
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
    const items = await readItemsFromFile(file, { allowedRoot: dir });
    expect(items).toEqual([
      { id: 'x', value: 5 },
      { id: 'y', value: 9 },
    ]);
  });

  it('throws when the source file is missing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ingest-'));
    const fileTool = createIngestTool({ allowedRoot: dir });
    await expect(
      fileTool.run({ source: 'file', file: { path: join(dir, 'missing.json') } }, ctx),
    ).rejects.toThrow(/cannot read source file/);
  });

  it('rejects paths that escape the allowed root (traversal guard)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ingest-'));
    await expect(readItemsFromFile('../outside.json', { allowedRoot: dir })).rejects.toThrow(
      /escapes the allowed root/,
    );
    await expect(readItemsFromFile('/etc/hosts', { allowedRoot: dir })).rejects.toThrow(
      /escapes the allowed root/,
    );
  });

  it('rejects an empty JSON array early at ingest', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ingest-'));
    const file = join(dir, 'empty.json');
    writeFileSync(file, '[]');
    await expect(readItemsFromFile(file, { allowedRoot: dir })).rejects.toThrow(
      /must not be empty/,
    );
  });

  it('enforces the file-size and item-count limits', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ingest-'));
    const file = join(dir, 'data.json');
    writeFileSync(
      file,
      JSON.stringify([
        { id: 'a', value: 1 },
        { id: 'b', value: 2 },
        { id: 'c', value: 3 },
      ]),
    );
    await expect(readItemsFromFile(file, { allowedRoot: dir, maxFileBytes: 10 })).rejects.toThrow(
      /exceeding the 10-byte limit/,
    );
    await expect(readItemsFromFile(file, { allowedRoot: dir, maxItems: 2 })).rejects.toThrow(
      /exceeding the 2-item limit/,
    );
  });

  it('rejects duplicate item ids in a source file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ingest-'));
    const file = join(dir, 'dup.json');
    writeFileSync(
      file,
      JSON.stringify([
        { id: 'a', value: 1 },
        { id: 'a', value: 2 },
      ]),
    );
    await expect(readItemsFromFile(file, { allowedRoot: dir })).rejects.toThrow(
      /duplicate item id "a"/,
    );
  });

  it('rejects a symlinked source file that points outside the allowed root', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ingest-'));
    const outside = mkdtempSync(join(tmpdir(), 'ingest-out-'));
    writeFileSync(join(outside, 'secret.json'), JSON.stringify([{ id: 'x', value: 1 }]));
    symlinkSync(join(outside, 'secret.json'), join(dir, 'link.json'));
    await expect(readItemsFromFile(join(dir, 'link.json'), { allowedRoot: dir })).rejects.toThrow(
      /escapes the allowed root/,
    );
  });

  it('caps generate.count at the contract limit', () => {
    const res = tool.inputSchema.safeParse({
      source: 'generated',
      generate: { count: 100_001, seed: 1 },
    });
    expect(res.success).toBe(false);
    expect(() => generateItems(100_001, 1)).toThrow(/exceeds the .* limit/);
  });

  it('rejects invalid input (count must be positive)', () => {
    const bad = tool.inputSchema.safeParse({
      source: 'generated',
      generate: { count: 0, seed: 1 },
    });
    expect(bad.success).toBe(false);
  });
});
