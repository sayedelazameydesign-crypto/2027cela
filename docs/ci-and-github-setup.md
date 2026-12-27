# CI and manual GitHub setup

## What CI runs (`.github/workflows/ci.yml`)

On every pull request and on pushes to `main`:

1. `pnpm install --frozen-lockfile` (fails if the lockfile is out of date)
2. `pnpm format:check` (Prettier)
3. `pnpm typecheck` (`tsc --noEmit`, strict)
4. `pnpm test` (unit, contract, and integration tests, offline)
5. `pnpm build` (type-only check; the project does not emit build artifacts)
6. `pnpm run:demo` (end-to-end smoke run of the CLI)

There is no ESLint step. Typecheck and Prettier are the lint gates for now. Add ESLint later if
the team wants more rules.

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

### 3. Deployments (future, not configured)

No deploy job exists. When one is added, use a separate workflow with a protected
`environment` and manual approval.

## Operational notes

- Roll back by reverting the merge commit on `main` (`git revert -m 1 <merge-sha>`). Tools are
  pure and file writes overwrite, so re-running after a revert is safe.
