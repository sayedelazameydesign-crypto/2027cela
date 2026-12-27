import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from '@repo/shared';
import type { Tool, ToolContext } from '@repo/shared';
import { reportInputSchema, reportOutputSchema } from './contract';

export type ReportInput = z.infer<typeof reportInputSchema>;
export type ReportOutput = z.infer<typeof reportOutputSchema>;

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

export async function runReport(input: ReportInput, ctx: ToolContext): Promise<ReportOutput> {
  const summary = buildSummary(input);
  if (!input.outputPath) return summary;

  await mkdir(dirname(input.outputPath), { recursive: true });
  // Overwrite, never append: re-running produces the same file content.
  await writeFile(input.outputPath, summary.markdown, 'utf8');
  ctx.logger.info('report.written', { path: input.outputPath, datasetId: input.datasetId });
  return { ...summary, writtenTo: input.outputPath };
}

export function createReportTool(): Tool<typeof reportInputSchema, typeof reportOutputSchema> {
  return {
    id: 'report',
    version: '1.0.0',
    description: 'Summarizes bucketed items into a markdown report, optionally written to a file.',
    inputSchema: reportInputSchema,
    outputSchema: reportOutputSchema,
    run: runReport,
  };
}
