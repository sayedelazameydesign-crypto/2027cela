import { describe, it, expect } from 'vitest';
import { answerWithWorkersAi, buildSystemPrompt, type AiBindingLike } from './assistant';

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
