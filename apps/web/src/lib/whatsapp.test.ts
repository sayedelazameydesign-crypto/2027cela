import { describe, it, expect } from 'vitest';
import { mailtoUrl, whatsappUrl } from './whatsapp';

describe('whatsappUrl', () => {
  it('returns no link without consent', () => {
    expect(whatsappUrl('+20 100 123 4567', 'hi', false)).toBeNull();
  });

  it('builds a wa.me link with digits only and an encoded message', () => {
    expect(whatsappUrl('+20 100 123 4567', 'Hi there', true)).toBe(
      'https://wa.me/201001234567?text=Hi%20there',
    );
  });

  it('returns no link when the number is missing or too short', () => {
    expect(whatsappUrl('', 'hi', true)).toBeNull();
    expect(whatsappUrl('12', 'hi', true)).toBeNull();
  });
});

describe('mailtoUrl', () => {
  it('requires consent and a valid address', () => {
    expect(mailtoUrl('sales@example.com', 's', 'b', false)).toBeNull();
    expect(mailtoUrl('not-an-email', 's', 'b', true)).toBeNull();
    expect(mailtoUrl('sales@example.com', 'Quote', 'Hi', true)).toBe(
      'mailto:sales@example.com?subject=Quote&body=Hi',
    );
  });
});
