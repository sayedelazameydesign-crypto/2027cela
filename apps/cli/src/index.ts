import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createLogger, Orchestrator, type WorkflowDefinition } from '@repo/shared';
import { createIngestTool } from '@repo/tool-ingest';
import { createTransformTool } from '@repo/tool-transform';
import { createReportTool } from '@repo/tool-report';
import { loadConfig } from './config';

/** Parse `--workflow <path>` and `--input <json-file>` from argv. */
export function parseArgs(argv: string[]): { workflow?: string; input?: string } {
  const out: { workflow?: string; input?: string } = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--workflow') out.workflow = argv[++i];
    else if (a === '--input') out.input = argv[++i];
  }
  return out;
}

export function registerDemoTools(orch: Orchestrator): Orchestrator {
  return orch
    .register(createIngestTool())
    .register(createTransformTool())
    .register(createReportTool());
}

async function main(): Promise<number> {
  const config = loadConfig();
  const logger = createLogger({ level: config.LOG_LEVEL });
  const args = parseArgs(process.argv.slice(2));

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
