# Celia Print MCP server

A read-only [Model Context Protocol](https://modelcontextprotocol.io)
server over the same data modules that render the website, so MCP clients
always see exactly what a visitor sees. Built with the official
`@modelcontextprotocol/sdk`. Shipped 2027-01-02.

Guarantees:

- **Read-only.** No tool sends messages, writes data, or places orders.
  Ordering stays manual (quote form / WhatsApp / email).
- **No invented facts.** Prices come only from the published catalog
  (fixed-USD digital items). Garment prices, minimums, and timelines are
  never returned as numbers — the tools return the site's "confirmed in
  writing per order" guidance instead.
- **One source of truth.** Tools shape data from
  `apps/web/src/lib/catalog.ts`, `advisor.ts`, the i18n dictionaries, and
  `site.config.json` via `packages/mcp/` — nothing is duplicated.

## Transports

### Hosted (Streamable HTTP)

`POST https://<worker>/mcp` on the same Cloudflare Worker as the AI
assistant (`workers/assistant/`), stateless with plain-JSON responses.
Deploy it with the **Deploy worker** workflow (see
`docs/ai-assistant.md` for the one-time activation sequence and token
scopes), then use the `*.workers.dev` URL from the run log.

Optional auth: set the `MCP_AUTH_TOKEN` Worker secret; clients then send
`Authorization: Bearer <token>`. Without it the endpoint is public
(read-only data, rate-limited by Cloudflare defaults).

### Local (stdio)

```bash
pnpm mcp            # from the repo root; speaks MCP on stdout
```

For a client config (paths relative to a repo checkout):

```json
{
  "mcpServers": {
    "celia-print": {
      "command": "pnpm",
      "args": [
        "--filter",
        "@repo/tool-mcp",
        "exec",
        "tsx",
        "/ABSOLUTE/PATH/TO/2027cela/tools/mcp/src/index.ts"
      ]
    }
  }
}
```

Hosted clients usually accept a URL directly, e.g. VS Code
(`.vscode/mcp.json`):

```json
{
  "servers": {
    "celia-print": {
      "type": "http",
      "url": "https://<worker>/mcp"
    }
  }
}
```

For a quick manual check, the MCP Inspector can connect to either
transport: `npx @modelcontextprotocol/inspector` → Streamable HTTP →
`https://<worker>/mcp`.

## Tools

| Tool                  | Arguments                                                         | Returns                                                                                                      |
| --------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `list_services`       | `lang` (`en`\|`ar`, default `en`)                                 | The five services with descriptions, area served, page URLs, plus contact info                               |
| `list_techniques`     | `lang`                                                            | The eight techniques (screen, DTF, DTG, vinyl, plastisol, foam, rubber, water-based) with "why it fits" copy |
| `recommend_technique` | `garment`, `quantity`, `designStatus` (default `discuss`), `lang` | Ranked technique suggestions from the site advisor's own rules (guidance only)                               |
| `get_digital_prices`  | `kind` (`all`\|`shop`\|`separation`), `lang`                      | The only published prices: fixed-USD shop designs + color-separation services                                |
| `search_faq`          | `query`, `lang`                                                   | Published FAQ answers matching the query (searched in both languages)                                        |
| `get_contact`         | `lang`                                                            | WhatsApp, email, website, location                                                                           |
| `get_quote_guidance`  | `lang`                                                            | The five ordering steps + the pricing rule (confirmed in writing, never published)                           |

## Resources

| URI                       | Content                                      |
| ------------------------- | -------------------------------------------- |
| `celiaprint://services`   | Services in English and Arabic with URLs     |
| `celiaprint://techniques` | The eight techniques in both languages       |
| `celiaprint://prices`     | Fixed-USD digital prices (shop + separation) |
| `celiaprint://faq`        | Published service FAQs (English)             |
| `celiaprint://contact`    | Public contact channels                      |

## Code map

| File                             | Role                                                                         |
| -------------------------------- | ---------------------------------------------------------------------------- |
| `packages/mcp/src/data.ts`       | Shapes site data for tools/resources (single source: the web modules)        |
| `packages/mcp/src/server.ts`     | `registerCeliaMcpTools()` + `createCeliaMcpServer()`                         |
| `packages/mcp/src/assistant.ts`  | AI-assistant system prompt + provider chain (OpenAI-compatible → Workers AI) |
| `tools/mcp/src/index.ts`         | Local stdio entry point (`pnpm mcp`)                                         |
| `workers/assistant/src/index.ts` | Hosted `/mcp` (web-standard streamable HTTP transport) + `/api/assistant`    |

## Development

```bash
pnpm test           # includes packages/mcp + workers tests (in-memory MCP client, Worker handler)
pnpm wrangler dev --local --config workers/assistant/wrangler.toml --port 8787   # hosted transport locally
```

Implementation note: the hosted endpoint deliberately uses the SDK's
web-standard streamable HTTP transport directly. An adapter-package draft
was dropped after local `wrangler dev` testing showed its init performs
module-scope work the Workers runtime forbids (and pins an older SDK peer).
