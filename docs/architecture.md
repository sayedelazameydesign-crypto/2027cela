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
5. **Config from the environment, with local `.env` convenience.** The CLI loads the repo-root
   `.env` for local runs but shell/production variables win. Public website origin/contact values
   live in `apps/web/site.config.json` (not secrets) and are consumed at build time. See
   `.env.example`. No secrets in the repo.
6. **Logs are structured and redacted.** The logger replaces values whose keys look like
   secrets (`token`, `password`, `secret`, `api_key`, ...) with `[redacted]`.

## Adding a tool

1. Create `tools/<name>/` with `package.json` (depend on `@repo/shared`), `tsconfig.json`, and
   `src/`.
2. Export `create<Name>Tool(): Tool<inputSchema, outputSchema>` with an `id` and `version`.
3. Add unit tests in `src/*.test.ts` and a contract test in `tests/contracts/`.
4. Register it in `apps/cli/src/index.ts` and reference its `id` from a workflow.
5. Add it as a `workspace:*` dependency where it is used.

## Hardening (Phase 3)

- **Bounded execution.** Every step runs under an `AbortController` with a timeout
  (`OrchestratorOptions.stepTimeoutMs`, overridable per step via `timeoutMs`, default 30s).
  On expiry the step's signal aborts and the step fails at the `execution` stage.
- **Static workflow validation.** `validateWorkflowDefinition` runs before any step:
  duplicate `stepId`s, references to unknown/self/later steps, malformed field paths,
  and invalid `timeoutMs`/`toolVersion` values throw `WorkflowDefinitionError` listing
  all problems. A step may also pin `toolVersion`; a mismatch with the registered tool
  fails that step at the `version` stage. Tool factories use the exported contract
  version constants (`INGEST_CONTRACT_VERSION`, etc.), never literals.
- **No boundary error escapes.** Input/output parse failures (including non-zod throws)
  and tool throws/timeouts are wrapped in `ContractValidationError`/`ToolExecutionError`
  and reported as structured failed steps in the `WorkflowResult`.
- **Filesystem isolation.** `ingest` (read) and `report` (write) confine paths to an
  allowed root via `resolveWithinRoot` (default: working directory, overridable at
  tool creation). The guard canonicalizes root and target with `realpath`, so
  symlinks escaping the real root are rejected for existing and not-yet-existing
  targets alike (a residual check-then-use race remains on short-lived local files;
  see the comment in `packages/shared/src/paths.ts`). Ingest additionally caps file
  size (5 MiB) and item count (`MAX_ITEMS = 100_000`, also enforced in the schemas),
  rejects an empty JSON array immediately, and rejects duplicate item `id`s.
  `report` writes atomically (temp file + rename).
- **Logger depth.** Redaction now walks arrays and nested objects, scrubs
  credential-looking substrings from messages/string values/`Error` objects, and
  renders cycles as `[circular]` instead of recursing forever. The secret-key
  pattern also covers compound names such as `sessionKey` and `authCode`.
- **CLI output separation.** Logs go to stderr; stdout carries the human summary or,
  with `--json`, a single structured result object. `--help`/`-h` prints usage;
  `--flag=value` is accepted alongside `--flag value`. Exit codes: 0 ok, 1 workflow
  failed, 2 fatal.
