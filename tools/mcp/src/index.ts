#!/usr/bin/env tsx
/**
 * Local stdio entry point for the Celia Print MCP server.
 *
 * Run it with `pnpm mcp` from the repo root, or point any MCP client at:
 *   command: pnpm
 *   args: ["--filter", "@repo/tool-mcp", "exec", "tsx", "src/index.ts"]
 * (see docs/mcp.md for ready-made client configs). stdout is the MCP
 * protocol channel — diagnostics go to stderr only.
 *
 * The hosted Streamable HTTP endpoint lives in workers/assistant; both
 * share the same tools and resources from @repo/mcp-core.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createCeliaMcpServer } from '@repo/mcp-core';

async function main(): Promise<void> {
  const server = createCeliaMcpServer();
  await server.connect(new StdioServerTransport());
  console.error('celia-mcp: listening on stdio');
}

main().catch((error: unknown) => {
  console.error('celia-mcp: failed to start:', error);
  process.exitCode = 1;
});
