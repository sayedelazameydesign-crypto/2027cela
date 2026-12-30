import { readFile, stat } from 'node:fs/promises';
import { MAX_ITEMS, resolveWithinRoot } from '@repo/shared';

export interface RawItem {
  id: string;
  value: number;
}

/** Hard cap on a source file's size (5 MiB) checked before it is read. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

export interface ReadItemsOptions {
  /** Files must resolve inside this root. Defaults to the working directory. */
  allowedRoot?: string;
  /** Maximum source file size in bytes. Defaults to {@link MAX_FILE_BYTES}. */
  maxFileBytes?: number;
  /** Maximum number of items accepted. Defaults to the shared contract cap. */
  maxItems?: number;
}

/**
 * Read and normalize a JSON array of items from a local file. The path is
 * confined to `allowedRoot` (path traversal guard), the file must fit under
 * the size cap, and the array must be non-empty and within the item cap —
 * all checked before any item mapping happens.
 */
export async function readItemsFromFile(
  path: string,
  opts: ReadItemsOptions = {},
): Promise<RawItem[]> {
  const maxFileBytes = opts.maxFileBytes ?? MAX_FILE_BYTES;
  const maxItems = opts.maxItems ?? MAX_ITEMS;
  let resolved: string;
  try {
    resolved = resolveWithinRoot(opts.allowedRoot ?? process.cwd(), path);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`ingest: ${msg}`, { cause: err });
  }

  let content: string;
  try {
    const info = await stat(resolved);
    if (info.size > maxFileBytes) {
      throw new Error(
        `source file is ${info.size} bytes, exceeding the ${maxFileBytes}-byte limit`,
      );
    }
    content = await readFile(resolved, 'utf8');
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
  if (parsed.length === 0) {
    throw new Error(
      `ingest: source file "${path}" must not be empty (expected a JSON array with at least one item)`,
    );
  }
  if (parsed.length > maxItems) {
    throw new Error(
      `ingest: source file "${path}" has ${parsed.length} items, exceeding the ${maxItems}-item limit`,
    );
  }

  const seenIds = new Set<string>();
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
    // Ids are the records' identity downstream (transform/report preserve
    // them), so a duplicate would silently overwrite/merge two records.
    if (seenIds.has(id)) {
      throw new Error(`ingest: duplicate item id "${id}" at index ${i}`);
    }
    seenIds.add(id);
    return { id, value };
  });
}

/**
 * Deterministically generate sample items from a seed so tests and local runs
 * are reproducible. (Stands in for fetching from a real data source.)
 */
export function generateItems(count: number, seed: number): RawItem[] {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error('ingest: generate.count must be a positive integer');
  }
  if (count > MAX_ITEMS) {
    throw new Error(`ingest: generate.count ${count} exceeds the ${MAX_ITEMS}-item limit`);
  }
  if (!Number.isFinite(seed)) {
    throw new Error('ingest: generate.seed must be a finite number');
  }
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
