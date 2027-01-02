import { describe, it, expect, afterEach } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createCeliaMcpServer } from './server';

let client: Client | null = null;
let server: ReturnType<typeof createCeliaMcpServer> | null = null;

async function connect(): Promise<Client> {
  server = createCeliaMcpServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'celia-test', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

afterEach(async () => {
  await client?.close();
  await server?.close();
  client = null;
  server = null;
});

function textOf(result: unknown): string {
  const content = (result as { content?: unknown } | null)?.content;
  if (!Array.isArray(content)) throw new Error('expected content array');
  const first = content[0] as { type?: unknown; text?: unknown } | undefined;
  if (!first || first.type !== 'text' || typeof first.text !== 'string') {
    throw new Error('expected a text content block');
  }
  return first.text;
}

describe('celia-print MCP server', () => {
  it('lists the read-only tools', async () => {
    const c = await connect();
    const { tools } = await c.listTools();
    const names = tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'list_services',
        'list_techniques',
        'recommend_technique',
        'get_digital_prices',
        'search_faq',
        'get_contact',
        'get_quote_guidance',
      ]),
    );
  });

  it('list_techniques includes DTG among the eight', async () => {
    const c = await connect();
    const text = textOf(await c.callTool({ name: 'list_techniques', arguments: { lang: 'en' } }));
    const parsed = JSON.parse(text) as { techniques: { id: string }[] };
    expect(parsed.techniques).toHaveLength(8);
    expect(parsed.techniques.map((t) => t.id)).toContain('dtg');
  });

  it('get_digital_prices returns the catalog fixed prices only', async () => {
    const c = await connect();
    const text = textOf(await c.callTool({ name: 'get_digital_prices', arguments: {} }));
    expect(text).toContain('$15');
    const parsed = JSON.parse(text) as {
      shop: { priceUsd: number }[];
      separation: { id: string }[];
    };
    expect(parsed.shop.length).toBeGreaterThan(0);
    expect(parsed.separation.map((s) => s.id)).toContain('spot-color-separation');
  });

  it('recommend_technique uses the advisor rules', async () => {
    const c = await connect();
    const text = textOf(
      await c.callTool({
        name: 'recommend_technique',
        arguments: { garment: 'tshirt', quantity: '10', designStatus: 'discuss', lang: 'en' },
      }),
    );
    expect(text).toContain('dtf');
  });

  it('search_faq finds the minimum-quantity answer', async () => {
    const c = await connect();
    const text = textOf(
      await c.callTool({
        name: 'search_faq',
        arguments: { query: 'small quantities', lang: 'en' },
      }),
    );
    expect(text).toContain('minimum quantity depends');
  });

  it('reads resources over celia:// URIs', async () => {
    const c = await connect();
    const resources = await c.listResources();
    const uris = resources.resources.map((r) => r.uri);
    expect(uris).toContain('celiaprint://techniques');
    const read = await c.readResource({ uri: 'celiaprint://techniques' });
    const first = read.contents[0];
    if (!first || !('text' in first)) throw new Error('expected text resource contents');
    expect(first.text).toContain('dtg');
  });
});
