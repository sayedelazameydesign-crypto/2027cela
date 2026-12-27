import { describe, it, expect } from 'vitest';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLogger } from '@repo/shared';
import { buildSummary, createReportTool, runReport } from './index';

const ctx = { runId: 'r', stepId: 'rep', logger: createLogger({ level: 'error', sink: () => {} }) };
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
    await runReport(input, ctx);
    const first = readFileSync(path, 'utf8');
    await runReport(input, ctx);
    const second = readFileSync(path, 'utf8');
    expect(second).toBe(first);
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
