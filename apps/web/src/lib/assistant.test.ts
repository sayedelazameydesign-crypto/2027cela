import { describe, it, expect } from 'vitest';
import { answerAssistantQuestion, type AssistantCatalogData } from './assistant';
import { dictFor } from './i18n';
import { separationPrices, shopCatalog } from './catalog';

const data: AssistantCatalogData = { separationPrices, shopCatalog };

describe('assistant engine (English)', () => {
  const dict = dictFor('en');
  const ask = (q: string) => answerAssistantQuestion(q, 'en', dict, data);

  it('answers garment prices without inventing a number', () => {
    const reply = ask('What are the prices for t-shirt printing?');
    expect(reply.intent).toBe('price');
    expect(reply.text).toContain('confirmed with you in writing');
    expect(reply.text).not.toMatch(/\$\d/);
  });

  it('quotes catalog separation prices exactly', () => {
    const reply = ask('How much is color separation?');
    expect(reply.intent).toBe('separation-price');
    expect(reply.text).toContain('Spot color separation — $15');
    expect(reply.text).toContain('Simulated process — $20–$25');
  });

  it('lists all eight techniques including DTG', () => {
    const reply = ask('Which techniques do you offer?');
    expect(reply.intent).toBe('techniques');
    for (const name of [
      'Screen printing',
      'DTF',
      'DTG',
      'Vinyl',
      'Plastisol',
      'Foam',
      'Rubber',
      'Water-based',
    ]) {
      expect(reply.text).toContain(name);
    }
  });

  it('recommends techniques from a garment + quantity question', () => {
    const reply = ask('I want to print 20 hoodies, which technique fits?');
    expect(reply.intent).toBe('recommend');
    expect(reply.text).toContain('DTF');
  });

  it('handles minimum quantity, files, and fallback', () => {
    expect(ask('What is the minimum quantity?').intent).toBe('minimum');
    const files = ask('How do I send my design file?');
    expect(files.intent).toBe('files');
    expect(files.text).toContain('WhatsApp');
    expect(ask('zxqwkj blah').intent).toBe('fallback');
    expect(ask('hello').intent).toBe('greeting');
    expect(ask('thanks!').intent).toBe('thanks');
  });

  it('degrades to page pointers when catalog data is not loaded', () => {
    const reply = answerAssistantQuestion('color separation prices', 'en', dict);
    expect(reply.intent).toBe('separation-price');
    expect(reply.text).not.toContain('$15');
  });
});

describe('assistant engine (Arabic)', () => {
  const dict = dictFor('ar');
  const ask = (q: string) => answerAssistantQuestion(q, 'ar', dict, data);

  it('answers garment prices in Arabic without inventing a number', () => {
    const reply = ask('ما هي أسعار طباعة التيشيرتات؟');
    expect(reply.intent).toBe('price');
    expect(reply.text).toContain('تُؤكَّد معك كتابةً');
  });

  it('quotes separation prices in Arabic', () => {
    const reply = ask('كم سعر فصل الألوان؟');
    expect(reply.intent).toBe('separation-price');
    expect(reply.text).toContain('$15');
  });

  it('lists the eight techniques in Arabic including DTG', () => {
    const reply = ask('ما هي تقنيات الطباعة المتاحة؟');
    expect(reply.intent).toBe('techniques');
    expect(reply.text).toContain('DTG');
    expect(reply.text).toContain('سلك سكرين');
  });

  it('recommends from an Arabic quantity question with Arabic-Indic digits', () => {
    const reply = ask('عندي ٢٠ تيشيرت وعايز أطبعهم، إيه التقنية المناسبة؟');
    expect(reply.intent).toBe('recommend');
    expect(reply.text).toContain('DTF');
  });

  it('handles greeting and contact', () => {
    expect(ask('مرحبا').intent).toBe('greeting');
    const contact = ask('ما رقم الواتساب؟');
    expect(contact.intent).toBe('contact');
    expect(contact.text).toContain('+20 11 2621 2452');
  });
});
