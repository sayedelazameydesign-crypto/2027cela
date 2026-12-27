import { z } from '@repo/shared';

/**
 * Runtime configuration comes ONLY from environment variables (or the shell).
 * No secret values belong in the repo. See .env.example for the variable names.
 */
const envSchema = z.object({
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse({ LOG_LEVEL: env.LOG_LEVEL || undefined });
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid configuration: ${msg}`);
  }
  return parsed.data;
}
