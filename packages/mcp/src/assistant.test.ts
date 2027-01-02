import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  answerWithAi,
  answerWithWorkersAi,
  buildSystemPrompt,
  type AiBindingLike,
} from './assistant';

describe('assistant system prompt', () => {
  it('carries the site facts and the no-invented-prices guardrail (EN)', () => {
    const prompt = buildSystemPrompt('en');
    expect(prompt).toContain('DTG');
    expect(prompt).toContain('$15');
    expect(prompt).toContain('Spot color separation');
    expect(prompt).toMatch(/never invent/i);
    expect(prompt).toContain('confirmed with the customer in writing');
  });

  it('answers in Arabic when asked (AR)', () => {
    const prompt = buildSystemPrompt('ar');
    expect(prompt).toContain('DTG');
    expect(prompt).toContain('أجب بالعربية');
    expect(prompt).toContain('$15');
  });
});

describe('answerWithWorkersAi', () => {
  const messages = [{ role: 'user' as const, content: 'hi' }];

  it('returns the model reply', async () => {
    const env = {
      AI: {
        run: async () => ({ response: '  hello from the model  ' }),
      } satisfies AiBindingLike,
    };
    await expect(answerWithWorkersAi(env, messages)).resolves.toBe('hello from the model');
  });

  it('returns null when the binding is missing or the call fails', async () => {
    await expect(answerWithWorkersAi({}, messages)).resolves.toBeNull();
    const env = {
      AI: {
        run: async () => {
          throw new Error('model unavailable');
        },
      } satisfies AiBindingLike,
    };
    await expect(answerWithWorkersAi(env, messages)).resolves.toBeNull();
  });
});

describe('answerWithAi provider chain', () => {
  const messages = [{ role: 'user' as const, content: 'hi' }];

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('calls the OpenAI-compatible endpoint when base URL + key are configured', async () => {
    const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
      expect(String(url)).toBe(
        'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      );
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer test-key');
      const body = JSON.parse(String(init?.body)) as { model: string };
      expect(body.model).toBe('gemini-flash-latest');
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content: '  external hello  ' } }] }),
      } as Response;
    });
    vi.stubGlobal('fetch', fetchMock as unknown as typeof fetch);

    const reply = await answerWithAi(
      {
        AI_BASE_URL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
        AI_API_KEY: 'test-key',
      },
      messages,
    );
    expect(reply).toBe('external hello');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls through to Workers AI when the external provider fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () => ({ ok: false, status: 500, json: async () => ({}) }) as Response,
      ) as unknown as typeof fetch,
    );
    const reply = await answerWithAi(
      {
        AI_BASE_URL: 'https://api.groq.com/openai/v1',
        AI_API_KEY: 'k',
        AI_MODEL: 'llama-3.3-70b-versatile',
        AI: { run: async () => ({ response: 'cf reply' }) },
      },
      messages,
    );
    expect(reply).toBe('cf reply');
  });

  it('does not pass an external model id to Workers AI on fallback', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () => ({ ok: false, status: 401, json: async () => ({}) }) as Response,
      ) as unknown as typeof fetch,
    );
    let usedModel = '';
    const reply = await answerWithAi(
      {
        AI_BASE_URL: 'https://openrouter.ai/api/v1',
        AI_API_KEY: 'bad-key',
        AI_MODEL: 'openrouter/free',
        AI: {
          run: async (model: string) => {
            usedModel = model;
            return { response: 'cf default' };
          },
        },
      },
      messages,
    );
    expect(reply).toBe('cf default');
    expect(usedModel).toBe('@cf/meta/llama-3.3-70b-instruct-fp8-fast');
  });
});
