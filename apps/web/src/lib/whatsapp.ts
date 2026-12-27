/**
 * Builds links the visitor opens and sends by hand. Nothing is sent
 * automatically: no bulk messages, no background requests.
 * Without consent, no link is produced.
 */
export function whatsappUrl(number: string, text: string, consent: boolean): string | null {
  if (!consent) return null;
  const digits = number.replace(/\D/g, '');
  if (digits.length < 7) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function mailtoUrl(
  email: string,
  subject: string,
  body: string,
  consent: boolean,
): string | null {
  if (!consent || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
