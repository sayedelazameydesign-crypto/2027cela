# CI and manual GitHub setup

## What CI runs (`.github/workflows/ci.yml`)

On every pull request and on pushes to `main`:

1. `pnpm install --frozen-lockfile` (fails if the lockfile is out of date)
2. `pnpm audit` (dependency audit)
3. `pnpm format:check` (Prettier)
4. `pnpm lint` (ESLint flat config in `eslint.config.js`)
5. `pnpm typecheck` (`tsc --noEmit`, strict)
6. `pnpm test` (unit, contract, and integration tests, offline)
7. `pnpm build:prod` (the launch-placeholder/site-config guard, then the static build into
   `apps/web/dist`; `dist/` is git-ignored, so CI never commits build output)
8. `pnpm exec playwright install --with-deps chromium`, then `pnpm test:e2e`
   (browser tests: Playwright + axe + print)
9. `pnpm lighthouse` (performance / SEO / accessibility gate)
10. `pnpm run:demo` (end-to-end smoke run of the CLI)

Steps 8 and 9 are the reason the browser suite runs in CI rather than locally: the
development sandbox has no Chromium binary, so `pnpm test:e2e` cannot execute on a
machine that has not run `pnpm exec playwright install chromium`. The e2e specs are
therefore validated by CI, not by `pnpm test`.

ESLint runs with TypeScript recommended rules. The type-aware
`@typescript-eslint/no-floating-promises` rule is backed by `parserOptions.projectService`
(each file resolves to its nearest `tsconfig.json`). `no-floating-promises` and
`no-unused-vars` (unused names prefixed with `_` are allowed) are errors; `no-explicit-any`
is currently a warning. Run `pnpm lint` locally before pushing; `pnpm lint:fix` applies
safe fixes.

CI never deploys. It has `contents: read` permission only and does not use any secrets.

## Manual steps (done in the GitHub web UI, not in code)

### 1. Branch protection for `main`

Settings -> Branches -> Add rule for `main`:

- [x] Require a pull request before merging
- [x] Require status checks to pass before merging
  - Add the check **`checks`** (the job name in `ci.yml`). It appears after the first CI run.
- [x] Require branches to be up to date before merging
- [x] Do not allow bypassing the above settings (recommended)
- [ ] Auto-merge stays off unless the team decides otherwise

### 2. Secrets (only when a real tool needs one)

Settings -> Secrets and variables -> Actions. Add secrets only when a workflow needs them, and
pass them as environment variables. The current demo needs none.

Local development: copy `.env.example` to `.env` (git-ignored) and fill in values yourself.

### 3. Deployments (configured: `.github/workflows/deploy.yml`)

Deployment is a **separate, manual** workflow, so CI still never deploys:

- Trigger: `workflow_dispatch` only, restricted in code to `refs/heads/main` (Actions tab, or
  `gh workflow run deploy.yml --ref main`); dispatching from another ref fails before deploy.
- Inputs: `project_name` (default `celiaprint`), `rename_from` (the project that serves the site
  today), `allow_create` (whether the target project may be created) and `retire_old` (whether the
  old project is deleted once the new hostname is verified). The Pages production branch is fixed
  to `main` in the workflow.
- Job: `deploy`, on the protected `production` environment, with a 20-minute timeout and
  `contents: read`.
- Steps: frozen install → `pnpm audit` → `format:check` → `lint` → `typecheck` → `test` →
  `pnpm build:prod` (the launch-placeholder/site-config guard plus the site build) → free the
  target project name → create the Pages project if it does not exist (only with
  `allow_create=true`) → deploy `apps/web/dist` with `wrangler pages deploy` → wait for the new
  hostname to answer 200 with the new build → optionally delete the old project. The gates re-run
  on the exact commit being deployed; they are not assumed from a separate CI run.
- Moving the site to another `pages.dev` hostname: the hostname of a Pages project is fixed when
  the project is created — renaming a project frees its name but does not move its address. So
  the move is: free the new name, create the project that carries it, deploy to it, verify the
  new hostname, and retire the old project. See `docs/web-launch.md` §9.2.
- Secrets used (environment `production`): `CLOUDFLARE_API_TOKEN` (Pages:Edit and
  Account:Read) and `CLOUDFLARE_ACCOUNT_ID`.
- Worker deploy (`.github/workflows/deploy-worker.yml`, manual, `main` only): deploys
  `workers/assistant/` (hosted MCP `/mcp` + AI assistant `/api/assistant`) after re-running the
  quality gates. It needs the same token to also carry **Workers Scripts: Edit**; the optional
  `MCP_AUTH_TOKEN` secret, when set, is uploaded as the Worker's bearer-token secret. After the
  first deploy, set the repo **variable** `ASSISTANT_ENDPOINT=https://<worker>/api/assistant` and
  re-run the Pages deploy so the widget uses the AI (see `docs/ai-assistant.md`). Nothing else is needed; the public contact values are
  sourced from `apps/web/site.config.json` (optional `VITE_*` build overrides aside).
- Approvals: add required reviewers on the `production` environment if deploys should need
  a second pair of eyes (Settings -> Environments -> production).

## Operational notes

- Roll back by reverting the merge commit on `main` (`git revert -m 1 <merge-sha>`). Tools are
  pure and file writes overwrite, so re-running after a revert is safe.
