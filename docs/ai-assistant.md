# Smart assistant (AI chat) — architecture & activation

The site's smart assistant shipped on 2027-01-02 by owner decision (reversing
the earlier deferral in `docs/standards-2027-audit.md`). It appears as a
"Smart assistant / المساعد الذكي" button on every page, answers in the
visitor's language (English/Arabic), and never invents order facts: garment
prices, minimum quantities, and timelines are always "confirmed with you in
writing per order" — the only prices it may quote are the catalog's
fixed-USD digital items.

**Important:** merging the code does not by itself turn on the AI. The widget
ships in "local mode" (answers from the site's own data, sends nothing) until
the Worker is deployed and the endpoint variable is set — see the activation
sequence below.

## Architecture

```
Visitor        ┌─ Pages site (static) ───────────────────────────┐
  │  opens      │  chrome.ts: launcher button (every page)        │
  │  chat       │  assistant-ui.ts (lazy chunk): <dialog> panel   │
  ├────────────▶│  lib/assistant.ts: rule-based engine (fallback) │
  │  POST       └──────────────┬───────────────────────────────────┘
  │  /api/assistant            │  (only when VITE_ASSISTANT_ENDPOINT set)
  ▼                            ▼
         Cloudflare Worker (workers/assistant, name: celia-mcp)
           ├─ POST /api/assistant → Workers AI (binding AI)
           │    system prompt built from the site data (@repo/mcp-core)
           │    on any AI failure → local engine answer (source:"local")
           ├─ /mcp → hosted MCP endpoint (see docs/mcp.md)
           └─ GET /health
```

Three layers, one data source: the system prompt, the MCP tools, and the
local fallback engine all read the same modules that render the pages
(`apps/web/src/lib/catalog.ts`, `advisor.ts`, the i18n dictionaries), so the
assistant cannot drift from what visitors read.

| File                                     | Role                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `apps/web/src/chrome.ts`                 | Injects the launcher button on every page + idle-preloads the panel chunk                         |
| `apps/web/src/assistant-ui.ts`           | The chat panel (native `<dialog>`); cloud call with local fallback; no `innerHTML` with user text |
| `apps/web/src/lib/assistant.ts`          | Deterministic bilingual rule engine (also the Worker's fallback)                                  |
| `workers/assistant/src/index.ts`         | Worker entry: `/api/assistant`, `/mcp`, `/health`; validation, CORS, rate limit                   |
| `workers/assistant/wrangler.toml`        | AI binding, model var, allowed origins                                                            |
| `packages/mcp/src/assistant.ts`          | System-prompt builder + Workers AI call                                                           |
| `packages/mcp/src/server.ts` / `data.ts` | Shared MCP tools/resources + data shaping                                                         |
| `.github/workflows/deploy-worker.yml`    | Manual Worker deploy (production secrets)                                                         |
| `.github/workflows/deploy.yml`           | Passes `vars.ASSISTANT_ENDPOINT` into the Pages build                                             |

## Privacy & safety behavior

- **No storage.** The Worker has no KV/D1 and logs no chat content; a chat
  exists only in the visitor's tab. The quote form is untouched (still
  store-nothing, send-by-hand), and the privacy pages now carry a dedicated
  "Smart assistant (AI chat)" section describing exactly this.
- **Disclosure in the panel.** When the cloud endpoint is configured the
  panel says messages are sent to Cloudflare Workers AI to generate the
  reply and are not stored, and asks visitors not to type personal details
  or design files. In local mode it says the chat stays in the browser.
- **Hard rules in the prompt and the local engine:** never invent garment
  prices/minimums/timelines; quote only catalog digital prices verbatim;
  ordering is manual (form/WhatsApp/email, no uploads); production starts
  only after design approval.
- **Abuse controls:** max 12 messages × 2000 chars per request, 500-token
  reply cap, per-IP rate limit (20/min, in-isolate best effort), CORS
  allowlist (`ALLOWED_ORIGINS`), JSON validation. For stronger protection,
  add a Cloudflare WAF rate-limit rule on `/api/assistant` in the dashboard.
- **No secrets in the bundle.** The endpoint URL is public configuration
  (a repo _variable_, not a secret). Workers AI needs no API key — it is
  the account binding. (An external provider's key, if used, is a Worker
  secret only — see the provider chain below.)

## Activation sequence (one time)

1. Merge the branch containing `workers/assistant/` to `main`.
2. Run the **Deploy worker** workflow
   (`gh workflow run deploy-worker.yml --ref main`). It re-runs the quality
   gates, then `wrangler deploy`. The `production` API token needs the
   **Workers Scripts: Edit** scope in addition to the existing Pages scopes
   — if the deploy step fails with 403, extend the token (step 6 below).
3. Copy the deployed `*.workers.dev` URL from the run log
   (e.g. `https://celia-mcp.<account>.workers.dev`). Smoke-check it:
   `curl https://<url>/health` → `{"ok":true,...}`.
4. Settings → Secrets and variables → Actions → **Variables**: add
   `ASSISTANT_ENDPOINT` = `https://<url>/api/assistant`.
5. Re-run the **Deploy** (Pages) workflow. The widget now calls the Worker;
   its disclosure line switches to the AI wording automatically.
6. Optional: protect `/mcp` with a bearer token — create the
   `MCP_AUTH_TOKEN` secret in the `production` environment; the deploy
   workflow uploads it as a Worker secret. (The assistant API stays open;
   it is cost-capped by the controls above.)

## Configuration reference

| Name                      | Kind                                                       | Meaning                                                                                                                                                                              |
| ------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ASSISTANT_ENDPOINT`      | Repo variable                                              | Worker `/api/assistant` URL baked into the Pages build. Empty = local-only assistant.                                                                                                |
| `VITE_ASSISTANT_ENDPOINT` | Build env                                                  | Same value inside Vite (`apps/web/.env` for local dev). Never a secret.                                                                                                              |
| `AI_MODEL`                | Worker var (`wrangler.toml`)                               | Model id for the active provider; default Workers AI `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. When an external provider is used, set this repo variable to that provider's model. |
| `AI_BASE_URL`             | Repo variable                                              | OpenAI-compatible base URL of the external provider (see provider table). Empty = Workers AI binding.                                                                                |
| `AI_API_KEY`              | Secret (`production` env; `GEMINI_API_KEY` alias accepted) | API key for `AI_BASE_URL`, uploaded to the Worker as a secret by the deploy workflow. Never in code or bundle. A `GEMINI_API_KEY` secret works as an alias (see below).              |
| `ALLOWED_ORIGINS`         | Worker var                                                 | Comma-separated browser origins allowed to call `/api/assistant`.                                                                                                                    |
| `MCP_AUTH_TOKEN`          | Worker secret (optional)                                   | When set, `/mcp` requires `Authorization: Bearer …`.                                                                                                                                 |

## AI provider chain

`answerWithAi()` (`packages/mcp/src/assistant.ts`) tries, in order:

1. **External OpenAI-compatible API** — only when the `AI_API_KEY` Worker
   secret **and** the `AI_BASE_URL` var are both set. Calls
   `POST {AI_BASE_URL}/chat/completions` with `AI_MODEL`. Switching
   providers is then just base URL + key + model — no code change.
2. **Cloudflare Workers AI** binding (`AI`) — the default when no external
   key is configured; no external API key needed.
3. **Local fallback** — the rule-based engine answers (in the widget, or in
   the Worker response as `source: "local"`).

Well-known free-tier bases (verify current model ids and data-use terms on
the provider's site before enabling — some free tiers may use prompts to
improve their products, which is exactly why the panel disclosure tells
visitors not to type personal details into the chat):

| Provider              | `AI_BASE_URL`                                             | Sample `AI_MODEL`                          | Key from                               |
| --------------------- | --------------------------------------------------------- | ------------------------------------------ | -------------------------------------- |
| Google Gemini         | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-flash-latest` _(alias)_            | Google AI Studio (free tier, no card)  |
| Groq                  | `https://api.groq.com/openai/v1`                          | `llama-3.3-70b-versatile`                  | Groq Console (free tier limits)        |
| OpenRouter            | `https://openrouter.ai/api/v1`                            | `openrouter/free`                          | OpenRouter (free router models)        |
| Cloudflare Workers AI | _(binding, no base URL)_                                  | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | Cloudflare account (neuron allocation) |

To use an external provider: create a key at the provider, add it as the
`AI_API_KEY` secret in the `production` environment, set repo variables
`AI_BASE_URL` + `AI_MODEL`, and re-run the **Deploy worker** workflow
(it uploads the secret and passes the vars via `wrangler deploy --var`).
The key must never go into repo code, `.env` files for the browser, or any
`VITE_*` value — those ship in the public bundle.

**Gemini shortcut:** a `GEMINI_API_KEY` secret in the `production`
environment is accepted as an alias for `AI_API_KEY` and uploaded to the
Worker under that name. When no `AI_BASE_URL` repo variable is set, the
deploy then defaults to
`https://generativelanguage.googleapis.com/v1beta/openai` with
`gemini-flash-latest` (Google's rolling Flash alias) unless `AI_MODEL` is
set — so a Gemini key alone is enough to activate Gemini. Explicit repo
variables still win over these defaults. Note the key must live in the
`production` environment itself: GitHub blocks passing secrets between
jobs running in different environments (job outputs containing a secret
are skipped), so a separate `GEMINI_API_KEY` environment cannot feed the
deploy job — copy the key into `production` instead.

## Cost notes

Workers AI is billed per neuron with a free daily allocation on every
account; the external providers above have their own free-tier limits
(check each provider's pricing/rate-limit page — they change over time). Typical short answers cost very little, and the code caps output
tokens and request sizes. Watch the first days of usage in the dashboard
(Workers AI → usage) and lower `max_tokens` in
`packages/mcp/src/assistant.ts` if needed.

## Kill switches

- **Assistant back to local-only:** clear the `ASSISTANT_ENDPOINT` variable
  and re-run the Pages deploy (no Worker change needed).
- **Assistant API fully off:** delete/disable the `celia-mcp` Worker in the
  dashboard — the widget then falls back to the local engine on fetch
  failure, and the panel disclosure returns to local wording after the next
  Pages deploy.
- **MCP private:** set `MCP_AUTH_TOKEN` (above).

## Local development

```bash
# Worker locally (AI binding is remote-only: without a Cloudflare token the
# calls fail and the assistant exercises its local-fallback path — exactly
# what production does on model errors):
pnpm wrangler dev --local --config workers/assistant/wrangler.toml --port 8787

# Site with the cloud path pointed at the local worker:
VITE_ASSISTANT_ENDPOINT=http://127.0.0.1:8787/api/assistant pnpm web:dev
```

Note: `--local` + the AI binding prints a "remote resources" warning; that
is expected. Full AI behavior needs `wrangler dev` (remote) with
`CLOUDFLARE_API_TOKEN` set, or a deployed Worker.

## Troubleshooting

| Symptom                                                | Likely cause / fix                                                                                                          |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Deploy worker step 403s                                | Token lacks **Workers Scripts: Edit** — extend it (see activation step 2).                                                  |
| Widget still says "stays in your browser"              | `ASSISTANT_ENDPOINT` variable unset, or Pages not re-deployed after setting it.                                             |
| Chat returns `source:"local"` from the deployed Worker | Workers AI binding/model issue — check Worker logs (Workers & Pages → celia-mcp → Logs) and the `AI_MODEL` var.             |
| 403 `origin not allowed`                               | Add the site origin (incl. preview origins while testing) to `ALLOWED_ORIGINS` and re-deploy the Worker.                    |
| 429                                                    | More than 20 chats/min from one IP — expected under load/abuse; tune in `workers/assistant/src/index.ts` or add a WAF rule. |
