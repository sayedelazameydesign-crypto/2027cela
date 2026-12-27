# ADR-001: Contract versioning and compatibility

Status: accepted

## Context

Tools are developed independently and workflows depend on their inputs and outputs. A change
to one tool's contract can silently break a workflow, so changes must be explicit and
reviewable.

## Decision

Each tool exports a `version` (semver) and a zod input and output schema. Tests in
`tests/contracts/` pin the public contract.

### What is compatible (minor or patch)

- Adding an **optional** input field (example: `transform.thresholds`).
- Adding a **new** output field. Consumers ignore fields they don't use.
- Loosening a validation rule (accepting more input) when the old behavior is unchanged.
- Fixing a bug without changing the schema.

### What is breaking (new major version)

- Removing, renaming, or changing the type of a field that is used.
- Making an optional input field required.
- Tightening validation so that previously valid input is rejected.
- Narrowing an output enum or type (example: removing a `bucket` value).

### Required steps for a breaking change

1. Bump the tool's `version` to the next major (example: `1.0.0` -> `2.0.0`).
2. Keep the old schema and behavior available for one migration window, or update every
   workflow in the same PR. Do not delete or rename a used field without a migration plan.
3. Add migration tests that show old-shape input is either accepted or rejected with a clear
   error.
4. Document the change in `CHANGELOG` notes in the PR description: what breaks, how to migrate.
5. Update the contract tests in `tests/contracts/` to the new version.

Small, reviewable steps: prefer several small compatible changes over one large breaking change.
