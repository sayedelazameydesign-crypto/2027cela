# 2027cela

A TypeScript monorepo that connects independent tools into one testable, extensible workflow.
Failures are expected: each step validates its input and output, the workflow stops at the first
failure and names the tool, step, and stage, and tools are deterministic so re-runs are safe.

## Requirements

- Node.js 20 or newer (CI uses 22)
- pnpm 9.12.0 (`corepack enable` activates the version pinned in `package.json`)

## Quick start (local)

```bash
corepack enable
pnpm install
pnpm run:demo                                  # runs ingest -> transform -> report
pnpm run:demo -- --input my-trigger.json        # optional: custom trigger input (see below)
pnpm test                                      # unit + contract + integration tests
pnpm test:e2e                                  # Playwright + axe + print checks (needs: pnpm exec playwright install chromium)
pnpm lighthouse                                # Lighthouse category gate (also runs in CI) against the built site
pnpm typecheck && pnpm format:check            # the same gates CI runs
```

`run:demo` uses a seeded, offline dataset, so it needs no network and no secrets. Exit code `0`
means success. Exit code `1` means a step failed; the output names the step, tool, stage, and
reason.

Example of an invalid trigger (`count` must be positive):

```bash
echo '{"source":"generated","generate":{"count":0,"seed":1}}' > /tmp/bad.json
pnpm run:demo -- --input /tmp/bad.json
# [failed] ingest (ingest) at stage "input": Input contract violated for tool "ingest"
#          - generate.count: Number must be greater than 0
```

## Configuration

Runtime config comes from environment variables. For local CLI use, copy `.env.example` to the
repo-root `.env` (`.env` is git-ignored); the CLI loads that file explicitly, but shell/production
environment variables always take precedence. Never commit real values.

| Variable            | Default | Meaning                                                               |
| ------------------- | ------- | --------------------------------------------------------------------- |
| `LOG_LEVEL`         | `info`  | `debug`, `info`, `warn`, or `error`                                   |
| `EXAMPLE_API_TOKEN` | unset   | Placeholder for future tools that need a token. Not used by the demo. |

## Layout

See [docs/architecture.md](docs/architecture.md). Summary: `packages/shared` (contracts,
orchestrator, errors, logger), `tools/*` (independent tools), `workflows/` (declarative
pipelines), `apps/cli` (entry point), `tests/` (contract and integration tests), `docs/`
(architecture, ADRs, CI setup).

## Contracts and versioning

Each tool has a version and zod schemas. Compatible and breaking changes, and the required
migration steps, are in [docs/adr-001-contract-versioning.md](docs/adr-001-contract-versioning.md).

## CI

See [docs/ci-and-github-setup.md](docs/ci-and-github-setup.md) for what CI runs and the manual
GitHub steps (branch protection, secrets).

## Website (`apps/web`)

Bilingual static site (English `/`, Arabic `/ar/`) for Celia Print — garment printing and graphic
design in Cairo: one page per service (`/graphic-design`, `/garment-design`,
`/custom-t-shirt-printing`), confirmed print techniques (screen printing, foam, rubber,
water-based, plastisol, vinyl, DTF, DTG), a work portfolio, how we work, about, a short quote-request
form, and FAQ.
The form builds a request summary (garment, approximate quantity, needed-by date, design status,
plus the page it came from) that the visitor previews and sends manually via WhatsApp/email after
consent; nothing is stored or auto-sent, and design files are attached by the visitor inside
WhatsApp/email. Every service page links to the form with `?from=<slug>`, so each enquiry names the
page that produced it (see `apps/web/src/lib/source.ts`) — no analytics, cookies, or storage. No garment
prices, minimum quantities, or timelines are published — they are confirmed per order in writing.
The site also carries the merged Sayed Elazamy Design digital offer, in both languages:
press-ready color separation at `/color-separation` (fixed USD prices — spot $15, simulated/CMYK
$20–$25, DTF prep $15 — first separation free, 12–24h delivery) and a digital designs shop at
`/shop` (pre-separated badges, complete kids' models, a 20-pattern halftone pack, and a
white-label bundle, $9–$39). Those fixed prices apply only to digital files, as the Terms pages
state; ordering and payment (Vodafone Cash/InstaPay in Egypt, PayPal/card/bank transfer
worldwide) are still arranged manually via WhatsApp/email, with no on-site checkout and no files
received by the site. The `celia.pro` domain belongs to a different designer in France (Célia
Ratto, Annecy), so it is not an option for this brand.

```bash
pnpm web:dev       # dev server on 0.0.0.0:5173
pnpm build         # type-check + build the site into apps/web/dist
pnpm web:preview   # serve the built site on 0.0.0.0:4173
```

The site origin is the free Cloudflare Pages subdomain `https://celiaprint.pages.dev`
across the canonical, Open Graph, `sitemap.xml`, and `robots.txt` URLs — the owner chose not to buy a
paid domain, so there is no registrar/DNS step; a paid custom domain can be attached to the same
Pages project later (only the origin in `apps/web/site.config.json` would change). Public contact values come from
`VITE_WHATSAPP_NUMBER` / `VITE_CONTACT_EMAIL` (see `.env.example`) and are embedded in the bundle, so
never put secrets there. Hosting is decided: Cloudflare Pages (free subdomain); the repo already carries
the Pages `_headers`/`_redirects` config, and the manual `deploy.yml` workflow ensures the project and
deploys `apps/web/dist`. The portfolio shows seven sample images supplied by the owner
(under `apps/web/public/work/`, described without invented techniques or client names) — see
[docs/web-launch.md](docs/web-launch.md).
