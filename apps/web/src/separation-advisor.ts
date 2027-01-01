// Color-separation page advisor (progressive enhancement): the static copy
// already explains the services; this small entry only tailors a
// recommendation from the three answers and pre-fills the WhatsApp CTA.
// It is a separate entry from main.ts because the digital pages have no
// quote form, and main.ts requires #lead-form to exist.

import {
  recommendSeparation,
  type SepArtworkId,
  type SepGarmentId,
  type SepNeedId,
} from './lib/separation-advisor';
import { dictFor, t, type Dict, type Lang } from './lib/i18n';
import { initChrome } from './chrome';
import siteConfig from '../site.config.json';

// Shared header/reveal/contact behaviour — the same module every page loads.
// It initializes itself on import; this call is a no-op when it already ran.
initChrome();

const artworkSelect = document.getElementById('sep-artwork') as HTMLSelectElement | null;
const garmentSelect = document.getElementById('sep-garment') as HTMLSelectElement | null;
const needSelect = document.getElementById('sep-need') as HTMLSelectElement | null;
const resultBox = document.getElementById('sep-result');
const cta = document.getElementById('sep-cta') as HTMLAnchorElement | null;

if (artworkSelect && garmentSelect && needSelect && resultBox) {
  const lang: Lang = document.documentElement.lang.startsWith('ar') ? 'ar' : 'en';
  const dict: Dict = dictFor(lang);
  const whatsappDigits = siteConfig.whatsappNumber.replace(/\D/g, '');

  function render(): void {
    const result = recommendSeparation({
      artwork: artworkSelect!.value as SepArtworkId,
      garment: garmentSelect!.value as SepGarmentId,
      need: needSelect!.value as SepNeedId,
    });
    const title = t(dict, `sep.result.${result.id}.title`);

    resultBox!.replaceChildren();
    const heading = document.createElement('h3');
    heading.textContent = title;
    const body = document.createElement('p');
    body.textContent = t(dict, `sep.result.${result.id}.body`);
    resultBox!.append(heading, body);
    if (result.underbase) {
      const note = document.createElement('p');
      note.className = 'advisor-note';
      note.textContent = t(dict, 'sep.underbase');
      resultBox!.append(note);
    }

    if (cta) {
      if (whatsappDigits.length >= 7) {
        const message = t(dict, 'sep.ctaMessage', { title });
        cta.href = `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(message)}`;
      } else {
        cta.hidden = true;
        cta.removeAttribute('href');
      }
    }
  }

  for (const select of [artworkSelect, garmentSelect, needSelect]) {
    select.addEventListener('change', render);
  }
  render();
}
