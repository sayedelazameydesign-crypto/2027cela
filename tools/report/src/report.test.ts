import { describe, it, expect } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLogger } from '@repo/shared';
import { buildSummary, createReportTool, runReport } from './index';

const ctx = {
  runId: 'r',
  stepId: 'rep',
  logger: createLogger({ level: 'error', sink: () => {} }),
  signal: new AbortController().signal,
};
const items = [
  { id: 'a', value: 0, normalized: 0, bucket: 'low' as const },
  { id: 'b', value: 50, normalized: 0.5, bucket: 'mid' as const },
  { id: 'c', value: 100, normalized: 1, bucket: 'high' as const },
];

describe('report tool', () => {
  it('summarizes counts per bucket and the mean', () => {
    const s = buildSummary({ datasetId: 'ds', items });
    expect(s.total).toBe(3);
    expect(s.buckets).toEqual({ low: 1, mid: 1, high: 1 });
    expect(s.mean).toBe(50);
    expect(s.markdown).toContain('# Report for ds');
  });

  it('writes the file and is idempotent on re-run', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'report-'));
    const path = join(dir, 'nested', 'report.md');
    const input = { datasetId: 'ds', items, outputPath: path };
    await runReport(input, ctx, { allowedRoot: dir });
    const first = readFileSync(path, 'utf8');
    await runReport(input, ctx, { allowedRoot: dir });
    const second = readFileSync(path, 'utf8');
    expect(second).toBe(first);
  });

  it('writes atomically: no temp files are left behind', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'report-'));
    const path = join(dir, 'report.md');
    await runReport({ datasetId: 'ds', items, outputPath: path }, ctx, { allowedRoot: dir });
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    expect(readFileSync(path, 'utf8')).toContain('# Report for ds');
  });

  it('rejects an output path that escapes the allowed root', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'report-'));
    await expect(
      runReport({ datasetId: 'ds', items, outputPath: '../escape.md' }, ctx, {
        allowedRoot: dir,
      }),
    ).rejects.toThrow(/escapes the allowed root/);
  });

  it('rejects a report path that escapes via a symlinked directory', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'report-'));
    const outside = mkdtempSync(join(tmpdir(), 'report-out-'));
    symlinkSync(outside, join(dir, 'link'), 'dir');
    await expect(
      runReport({ datasetId: 'ds', items, outputPath: join(dir, 'link', 'report.md') }, ctx, {
        allowedRoot: dir,
      }),
    ).rejects.toThrow(/escapes the allowed root/);
  });

  it('rejects an empty item list at the contract boundary', () => {
    const tool = createReportTool();
    expect(tool.inputSchema.safeParse({ datasetId: 'ds', items: [] }).success).toBe(false);
  });

  it('rejects an out-of-range bucket value', () => {
    const tool = createReportTool();
    const bad = tool.inputSchema.safeParse({
      datasetId: 'ds',
      items: [{ id: 'a', value: 1, normalized: 0.5, bucket: 'huge' }],
    });
    expect(bad.success).toBe(false);
  });
});
