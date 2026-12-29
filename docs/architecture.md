# Architecture

## Goal

Connect independent tools into one workflow where failure is expected, detected early,
contained to the step that caused it, and easy to roll back.

## Layout

| Path                | Responsibility                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/shared`   | Contracts (`Tool`), error model, zod re-export, redacting logger, and the `Orchestrator`. No business logic.                                     |
| `tools/*`           | One independent tool each: its own contract, logic, and tests. Tools never import each other.                                                    |
| `workflows/`        | Declarative workflow definitions: step order and where each input comes from. No tool logic.                                                     |
| `apps/cli`          | Entry point. Reads env config, registers tools, runs a workflow, sets the exit code.                                                             |
| `apps/web`          | Bilingual static marketing site (English `/`, Arabic `/ar/`) built with Vite into `apps/web/dist`.                                               |
| `scripts/`          | Repo tooling that is not part of the workspace packages (e.g. the launch-placeholder guard).                                                     |
| `tests/contracts`   | Pins each tool's public I/O contract.                                                                                                            |
| `tests/integration` | Runs 2-3 tools together offline: success, invalid input, and stage failure.                                                                      |
| `docs/`             | Architecture and decisions (ADRs).                                                                                                               |
| `.github/workflows` | `ci.yml` runs format, lint, typecheck, tests, build, and the demo smoke run. `deploy.yml` deploys the site and is manual only; CI never deploys. |

## Data flow (demo)

```
trigger ──> [ingest] ──items──> [transform] ──items──> [report] ──> markdown
             (input stage)      (input stage)          (input stage)
```

## Rules the code enforces

1. **Orchestrator owns order and result passing.** Tools receive only their validated input
   and never see other tools' outputs or internals.
2. **Validate at every boundary.** The orchestrator validates each step's input before the
   tool runs and its output after. A failure names the tool, step, and stage (`input`,
   `execution`, `output`, `missing-tool`, `resolution`).
3. **Stop on the first failure.** Later steps do not run. The result reports `failedStep`,
   `failedTool`, and the stage and message of that failure. Errors are never swallowed.
4. **Safe re-runs.** Tools are deterministic: `ingest` derives `datasetId` from content, and
   `report` overwrites its file instead of appending. Running the same input twice gives the
   same result.
5. **Config from the environment only.** See `.env.example`. No secrets in the repo.
6. **Logs are structured and redacted.** The logger replaces values whose keys look like
   secrets (`token`, `password`, `secret`, `api_key`, ...) with `[redacted]`.

## Adding a tool

1. Create `tools/<name>/` with `package.json` (depend on `@repo/shared`), `tsconfig.json`, and
   `src/`.
2. Export `create<Name>Tool(): Tool<inputSchema, outputSchema>` with an `id` and `version`.
3. Add unit tests in `src/*.test.ts` and a contract test in `tests/contracts/`.
4. Register it in `apps/cli/src/index.ts` and reference its `id` from a workflow.
5. Add it as a `workspace:*` dependency where it is used.
