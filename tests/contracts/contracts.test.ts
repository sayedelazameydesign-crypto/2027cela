import { describe, it, expect } from 'vitest';
import { createIngestTool } from '@repo/tool-ingest';
import { createTransformTool } from '@repo/tool-transform';
import { createReportTool } from '@repo/tool-report';

/**
 * Contract tests: pin each tool's public I/O contract. If one of these fails,
 * you changed a contract. Check docs/adr-001-contract-versioning.md before
 * updating the expectations: removing or renaming a used field is a breaking
 * change and needs a new major version plus a migration.
 */

describe('ingest contract v1.0.0', () => {
  const tool = createIngestTool();

  it('exposes id and version', () => {
    expect(tool.id).toBe('ingest');
    expect(tool.version).toBe('1.0.0');
  });

  it('accepts a generated-source input and rejects a file source without file.path', () => {
    expect(
      tool.inputSchema.safeParse({ source: 'generated', generate: { count: 2, seed: 1 } }).success,
    ).toBe(true);
    expect(tool.inputSchema.safeParse({ source: 'file' }).success).toBe(false);
  });

  it('output requires datasetId, ingestedAt, and at least one item', () => {
    const ok = {
      datasetId: 'ds_1',
      ingestedAt: '2026-12-27T10:00:00.000Z',
      items: [{ id: 'a', value: 1 }],
    };
    expect(tool.outputSchema.safeParse(ok).success).toBe(true);
    expect(tool.outputSchema.safeParse({ ...ok, items: [] }).success).toBe(false);
    expect(tool.outputSchema.safeParse({ ...ok, datasetId: undefined }).success).toBe(false);
  });
});

describe('transform contract v1.0.0', () => {
  const tool = createTransformTool();

  it('exposes id and version', () => {
    expect(tool.id).toBe('transform');
    expect(tool.version).toBe('1.0.0');
  });

  it('input requires datasetId and items; thresholds are optional (non-breaking addition)', () => {
    const base = { datasetId: 'ds', items: [{ id: 'a', value: 1 }] };
    expect(tool.inputSchema.safeParse(base).success).toBe(true);
    expect(tool.inputSchema.safeParse({ items: base.items }).success).toBe(false);
    expect(
      tool.inputSchema.safeParse({ ...base, thresholds: { low: 0.2, high: 0.8 } }).success,
    ).toBe(true);
  });

  it('output bucket is restricted to low | mid | high', () => {
    const out = {
      datasetId: 'ds',
      items: [{ id: 'a', value: 1, normalized: 0.5, bucket: 'mid' }],
      stats: { count: 1, min: 1, max: 1 },
    };
    expect(tool.outputSchema.safeParse(out).success).toBe(true);
    expect(
      tool.outputSchema.safeParse({
        ...out,
        items: [{ ...out.items[0], bucket: 'medium' }],
      }).success,
    ).toBe(false);
  });
});

describe('report contract v1.0.0', () => {
  const tool = createReportTool();

  it('exposes id and version', () => {
    expect(tool.id).toBe('report');
    expect(tool.version).toBe('1.0.0');
  });

  it('outputPath is optional; output always includes markdown and totals', () => {
    const items = [{ id: 'a', value: 1, normalized: 0, bucket: 'low' }];
    expect(tool.inputSchema.safeParse({ datasetId: 'ds', items }).success).toBe(true);
    expect(
      tool.inputSchema.safeParse({ datasetId: 'ds', items, outputPath: 'out/r.md' }).success,
    ).toBe(true);
    const out = {
      datasetId: 'ds',
      total: 1,
      buckets: { low: 1, mid: 0, high: 0 },
      mean: 1,
      markdown: '# r',
    };
    expect(tool.outputSchema.safeParse(out).success).toBe(true);
    expect(tool.outputSchema.safeParse({ ...out, markdown: '' }).success).toBe(false);
  });
});
