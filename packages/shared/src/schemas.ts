import { z } from 'zod';

/**
 * The zod instance is re-exported from here so every tool depends on a single
 * zod version through `@repo/shared` instead of importing zod directly.
 */
export { z };

/** Convenience alias for "any zod schema" used by the generic Tool interface. */
export type AnyZodSchema = z.ZodTypeAny;

export const isoDateTimeSchema = z.string().datetime({ offset: true });
export const nonEmptyString = z.string().min(1);
export const positiveInt = z.number().finite().int().positive();

/**
 * Hard cap on the number of items any single tool contract accepts or
 * produces. Keeps memory/time bounded and turns oversized payloads into a
 * clear contract failure instead of a late runtime blow-up.
 */
export const MAX_ITEMS = 100_000;

import type { ValidationIssue } from './errors';

/** Convert a zod error into our framework-agnostic issue list. */
export function zodToIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((i) => ({
    path: i.path as (string | number)[],
    message: i.message,
    code: i.code,
  }));
}
