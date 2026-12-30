import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createLogger, Orchestrator, type StepResult, type WorkflowDefinition } from '@repo/shared';
import { createIngestTool } from '@repo/tool-ingest';
import { createTransformTool } from '@repo/tool-transform';
import { createReportTool } from '@repo/tool-report';
import { loadConfig } from './config';

export interface CliArgs {
  workflow?: string;
  input?: string;
  json: boolean;
  help: boolean;
}

/**
 * Parse `--workflow <path>`, `--input <json-file>` (both also accept the
 * `--flag=value` form), `--json`, and `-h`/`--help` from argv.
 */
export function parseArgs(argv: string[]): CliArgs {
  const out: CliArgs = { json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--json') out.json = true;
    else if (a === '--workflow') {
      const v = argv[++i];
      if (v !== undefined) out.workflow = v;
    } else if (a.startsWith('--workflow=')) out.workflow = a.slice('--workflow='.length);
    else if (a === '--input') {
      const v = argv[++i];
      if (v !== undefined) out.input = v;
    } else if (a.startsWith('--input=')) out.input = a.slice('--input='.length);
  }
  return out;
}

export const HELP_TEXT = `Usage: cli [--workflow <path>] [--input <json-file>] [--json] [--help]

Runs a workflow definition (default: workflows/demo.ts) with the demo tools
(ingest -> transform -> report).

Options:
  --workflow <path>   Workflow definition module (or --workflow=<path>)
  --input <file>      JSON trigger input file (or --input=<file>)
  --json              Print the structured workflow result as JSON on stdout;
                      all log lines go to stderr so stdout stays parseable
  -h, --help          Show this help and exit

Exit codes: 0 = workflow ok, 1 = workflow failed, 2 = fatal error
Log lines are written to stderr; the human-readable step summary and report
go to stdout.`;

export function registerDemoTools(orch: Orchestrator): Orchestrator {
  return orch
    .register(createIngestTool())
    .register(createTransformTool())
    .register(createReportTool());
}

function stepToJson(step: StepResult): Record<string, unknown> {
  if (step.status === 'ok') {
    return {
      stepId: step.stepId,
      toolId: step.toolId,
      status: step.status,
      durationMs: step.durationMs,
    };
  }
  return {
    stepId: step.stepId,
    toolId: step.toolId,
    status: step.status,
    stage: step.stage,
    error: step.error,
    issues: step.issues ?? [],
    durationMs: step.durationMs,
  };
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP_TEXT);
    return 0;
  }

  const config = loadConfig();
  // Logs go to stderr so stdout carries only the result (human or JSON).
  const logger = createLogger({
    level: config.LOG_LEVEL,
    sink: (line) => process.stderr.write(line + '\n'),
  });

  try {
    const workflowPath = resolve(args.workflow ?? 'workflows/demo.ts');
    const mod = (await import(pathToFileURL(workflowPath).href)) as {
      default?: WorkflowDefinition;
      demoSampleTrigger?: unknown;
    };
    const def = mod.default;
    if (!def) throw new Error(`Workflow file "${workflowPath}" has no default export`);

    let trigger: unknown = mod.demoSampleTrigger;
    if (args.input) {
      trigger = JSON.parse(await readFile(resolve(args.input), 'utf8'));
    }

    const orch = registerDemoTools(new Orchestrator({ logger }));
    const result = await orch.run(def, trigger);

    if (args.json) {
      console.log(
        JSON.stringify(
          {
            status: result.status,
            workflowId: result.workflowId,
            workflowVersion: result.workflowVersion,
            runId: result.runId,
            failedStep: result.failedStep ?? null,
            failedTool: result.failedTool ?? null,
            steps: result.steps.map(stepToJson),
            output: result.output ?? null,
          },
          null,
          2,
        ),
      );
      return result.status === 'failed' ? 1 : 0;
    }

    for (const step of result.steps) {
      if (step.status === 'ok') {
        console.log(`[ok]     ${step.stepId} (${step.toolId}) ${step.durationMs}ms`);
      } else {
        console.log(
          `[failed] ${step.stepId} (${step.toolId}) at stage "${step.stage}": ${step.error}`,
        );
        for (const issue of step.issues ?? []) {
          console.log(`         - ${issue.path.join('.') || '(root)'}: ${issue.message}`);
        }
      }
    }

    if (result.status === 'failed') {
      console.error(
        `Workflow "${def.id}" stopped at step "${result.failedStep}" (tool "${result.failedTool}").`,
      );
      return 1;
    }

    const report = result.output as { markdown?: string } | undefined;
    if (report?.markdown) console.log('\n' + report.markdown);
    return 0;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (args.json) {
      process.stderr.write(JSON.stringify({ status: 'fatal', error: message }) + '\n');
    } else {
      console.error(`Fatal: ${message}`);
    }
    return 2;
  }
}

// Run only when executed directly (not when imported by tests).
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      console.error(`Fatal: ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 2;
    },
  );
}
