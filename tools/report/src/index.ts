import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { resolveWithinRoot, z } from '@repo/shared';
import type { Tool, ToolContext } from '@repo/shared';
import { REPORT_CONTRACT_VERSION, reportInputSchema, reportOutputSchema } from './contract';

export { REPORT_CONTRACT_VERSION } from './contract';

export type ReportInput = z.infer<typeof reportInputSchema>;
export type ReportOutput = z.infer<typeof reportOutputSchema>;

export interface ReportToolOptions {
  /** `outputPath` must resolve inside this root. Defaults to the working directory. */
  allowedRoot?: string;
}

/** Build the summary. Pure: same input -> same output. */
export function buildSummary(input: ReportInput): Omit<ReportOutput, 'writtenTo'> {
  const buckets = { low: 0, mid: 0, high: 0 };
  let sum = 0;
  for (const item of input.items) {
    buckets[item.bucket] += 1;
    sum += item.value;
  }
  const total = input.items.length;
  const mean = Math.round((sum / total) * 100) / 100;

  const lines = [
    `# Report for ${input.datasetId}`,
    '',
    `- Total items: ${total}`,
    `- Mean value: ${mean}`,
    `- Low: ${buckets.low}`,
    `- Mid: ${buckets.mid}`,
    `- High: ${buckets.high}`,
    '',
  ];

  return { datasetId: input.datasetId, total, buckets, mean, markdown: lines.join('\n') };
}

export async function runReport(
  input: ReportInput,
  ctx: ToolContext,
  opts: ReportToolOptions = {},
): Promise<ReportOutput> {
  const summary = buildSummary(input);
  if (!input.outputPath) return summary;

  // Path traversal guard: the report can only be written inside the root.
  const target = resolveWithinRoot(opts.allowedRoot ?? process.cwd(), input.outputPath);
  const dir = dirname(target);
  await mkdir(dir, { recursive: true });

  // Atomic write: write to a unique sibling temp file, then rename over the
  // target. A crash mid-write never leaves a truncated report behind, and
  // re-running produces the same final content (overwrite, never append).
  const tmpPath = join(dir, `.${basename(target)}.${process.pid}.${randomUUID()}.tmp`);
  try {
    await writeFile(tmpPath, summary.markdown, 'utf8');
    await rename(tmpPath, target);
  } catch (err) {
    await rm(tmpPath, { force: true }).catch(() => undefined);
    throw err;
  }

  ctx.logger.info('report.written', { path: target, datasetId: input.datasetId });
  return { ...summary, writtenTo: input.outputPath };
}

export function createReportTool(
  opts: ReportToolOptions = {},
): Tool<typeof reportInputSchema, typeof reportOutputSchema> {
  return {
    id: 'report',
    version: REPORT_CONTRACT_VERSION,
    description: 'Summarizes bucketed items into a markdown report, optionally written to a file.',
    inputSchema: reportInputSchema,
    outputSchema: reportOutputSchema,
    run: (input, ctx) => runReport(input, ctx, opts),
  };
}
