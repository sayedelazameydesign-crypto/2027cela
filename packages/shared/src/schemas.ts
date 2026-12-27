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
export const positiveInt = z.number().int().positive();

import type { ValidationIssue } from './errors';

/** Convert a zod error into our framework-agnostic issue list. */
export function zodToIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((i) => ({
    path: i.path as (string | number)[],
    message: i.message,
    code: i.code,
  }));
}
