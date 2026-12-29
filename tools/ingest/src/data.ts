import { readFile } from 'node:fs/promises';

export interface RawItem {
  id: string;
  value: number;
}

/** Read and normalize a JSON array of items from a local file. */
export async function readItemsFromFile(path: string): Promise<RawItem[]> {
  let content: string;
  try {
    content = await readFile(path, 'utf8');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`ingest: cannot read source file "${path}": ${msg}`, { cause: err });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`ingest: source file "${path}" is not valid JSON: ${msg}`, { cause: err });
  }

  if (!Array.isArray(parsed)) {
    throw new Error(`ingest: source file "${path}" must contain a JSON array of items`);
  }

  return parsed.map((rec, i) => {
    if (typeof rec !== 'object' || rec === null) {
      throw new Error(`ingest: item at index ${i} is not an object`);
    }
    const r = rec as Record<string, unknown>;
    const id = typeof r.id === 'string' ? r.id : String(r.id ?? `rec-${i}`);
    const value = typeof r.value === 'number' ? r.value : Number(r.value);
    if (!Number.isFinite(value)) {
      throw new Error(`ingest: item at index ${i} has non-finite value`);
    }
    return { id, value };
  });
}

/**
 * Deterministically generate sample items from a seed so tests and local runs
 * are reproducible. (Stands in for fetching from a real data source.)
 */
export function generateItems(count: number, seed: number): RawItem[] {
  let s = seed >>> 0;
  const rand = (): number => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  const items: RawItem[] = [];
  for (let i = 0; i < count; i++) {
    items.push({ id: `rec-${i}`, value: Math.round(rand() * 1000) / 10 });
  }
  return items;
}
