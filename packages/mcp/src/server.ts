/**
 * The Celia Print MCP server: read-only tools and resources over the same
 * data modules that render the website (see ./data.ts), so an MCP client
 * always sees exactly what a visitor sees.
 *
 * Two entry points share `registerCeliaMcpTools`:
 * - tools/mcp — local stdio server for MCP clients on a developer machine.
 * - workers/assistant — the hosted Streamable HTTP endpoint (/mcp) served
 *   by the Cloudflare Worker next to the AI assistant API.
 *
 * Everything is read-only. There is deliberately no tool that sends
 * messages, stores data, or quotes garment prices: ordering stays manual
 * (quote form / WhatsApp / email) and garment pricing stays per-order.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  getContact,
  getDigitalPrices,
  getQuoteGuidance,
  listServices,
  listTechniques,
  recommendTechnique,
  searchFaqs,
  DESIGN_STATUS_IDS,
  GARMENT_IDS,
} from './data';

const langArg = z.enum(['en', 'ar']).default('en');

function jsonText(data: unknown): { content: { type: 'text'; text: string }[] } {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

/** Register every Celia Print tool and resource on an MCP server instance. */
export function registerCeliaMcpTools(server: McpServer): void {
  server.registerTool(
    'list_services',
    {
      description:
        'List the services Celia Print offers in Cairo (garment printing, graphic design, garment design, color separation) with descriptions and page URLs.',
      inputSchema: { lang: langArg },
    },
    async ({ lang }) => jsonText({ services: listServices(lang), contact: getContact(lang) }),
  );

  server.registerTool(
    'list_techniques',
    {
      description:
        'List the eight print techniques Celia Print offers (screen printing, DTF, DTG, vinyl, plastisol, foam, rubber, water-based) with a one-line guide to when each fits.',
      inputSchema: { lang: langArg },
    },
    async ({ lang }) => jsonText({ techniques: listTechniques(lang) }),
  );

  server.registerTool(
    'recommend_technique',
    {
      description:
        'Recommend which print techniques usually fit a garment type and approximate quantity (guidance only — the final technique is confirmed in the quote).',
      inputSchema: {
        garment: z.enum(GARMENT_IDS),
        quantity: z.string().min(1).max(30).describe('Approximate quantity, e.g. "50" or "20-40"'),
        designStatus: z.enum(DESIGN_STATUS_IDS).default('discuss'),
        lang: langArg,
      },
    },
    async ({ garment, quantity, designStatus, lang }) =>
      jsonText(recommendTechnique(lang, garment, quantity, designStatus)),
  );

  server.registerTool(
    'get_digital_prices',
    {
      description:
        'Get the only published prices on the site: fixed-USD digital shop designs and color-separation services. Garment printing prices are never published.',
      inputSchema: {
        kind: z.enum(['all', 'shop', 'separation']).default('all'),
        lang: langArg,
      },
    },
    async ({ kind, lang }) => {
      const all = getDigitalPrices(lang);
      if (kind === 'shop') return jsonText({ shop: all.shop, separation: [] });
      if (kind === 'separation') return jsonText({ shop: [], separation: all.separation });
      return jsonText(all);
    },
  );

  server.registerTool(
    'search_faq',
    {
      description:
        'Search the published frequently-asked questions (minimum quantities, pricing approach, timelines, design files, ownership). Questions are searched in both languages.',
      inputSchema: {
        query: z.string().min(1).max(120),
        lang: langArg,
      },
    },
    async ({ query, lang }) => jsonText({ results: searchFaqs(query, lang) }),
  );

  server.registerTool(
    'get_contact',
    {
      description:
        'Get Celia Print public contact channels (WhatsApp, email, website) and location.',
      inputSchema: { lang: langArg },
    },
    async ({ lang }) => jsonText(getContact(lang)),
  );

  server.registerTool(
    'get_quote_guidance',
    {
      description:
        'Get the five ordering steps and the pricing rule: garment prices, minimums, and timelines are confirmed with the customer in writing per order, never published.',
      inputSchema: { lang: langArg },
    },
    async ({ lang }) => jsonText(getQuoteGuidance(lang)),
  );

  const resource = (
    name: string,
    uri: string,
    description: string,
    produce: () => unknown,
  ): void => {
    server.registerResource(
      name,
      uri,
      { description, mimeType: 'application/json' },
      async (url) => ({
        contents: [
          {
            uri: url.href,
            mimeType: 'application/json',
            text: JSON.stringify(produce(), null, 2),
          },
        ],
      }),
    );
  };

  resource(
    'celia-services',
    'celiaprint://services',
    'Celia Print services in English and Arabic, with page URLs.',
    () => ({ en: listServices('en'), ar: listServices('ar') }),
  );
  resource(
    'celia-techniques',
    'celiaprint://techniques',
    'The eight print techniques Celia Print offers, in English and Arabic.',
    () => ({ en: listTechniques('en'), ar: listTechniques('ar') }),
  );
  resource(
    'celia-prices',
    'celiaprint://prices',
    'Fixed-USD digital prices (shop designs and color separation). Garment printing prices are never published.',
    () => getDigitalPrices('en'),
  );
  resource('celia-faq', 'celiaprint://faq', 'Published service FAQs in English.', () => ({
    results: searchFaqs('', 'en'),
  }));
  resource('celia-contact', 'celiaprint://contact', 'Celia Print public contact channels.', () =>
    getContact('en'),
  );
}

/** A ready-to-connect MCP server with all Celia Print tools registered. */
export function createCeliaMcpServer(): McpServer {
  const server = new McpServer({ name: 'celia-print', version: '1.0.0' });
  registerCeliaMcpTools(server);
  return server;
}
