/**
 * Separation file advisor: pure guidance for which digital service fits an
 * artwork, based on the three questions the color-separation page asks
 * (artwork kind, garment color, and the output the printer needs). Like the
 * quote-form technique advisor it carries NO prices and NO promises: the
 * recommendation text (in the i18n dictionaries) describes what to send and
 * what comes back, and the final service is always confirmed with the
 * visitor on WhatsApp/email before anything is paid for.
 */

export type SepArtworkId = 'flat' | 'photo';
export type SepGarmentId = 'light' | 'dark';
export type SepNeedId = 'films' | 'dtf' | 'editable';

export interface SepAdvisorInput {
  artwork: SepArtworkId;
  garment: SepGarmentId;
  need: SepNeedId;
}

export type SepRecommendationId = 'spot' | 'simulated' | 'dtf' | 'vectorize';

export interface SepAdvisorResult {
  /** i18n key suffix under `sep.result.*` describing the recommended service. */
  id: SepRecommendationId;
  /** True when a white underbase note should be shown for a dark garment. */
  underbase: boolean;
}

export function recommendSeparation(input: SepAdvisorInput): SepAdvisorResult {
  let id: SepRecommendationId;
  if (input.need === 'dtf') {
    id = 'dtf';
  } else if (input.need === 'editable') {
    id = 'vectorize';
  } else if (input.artwork === 'photo') {
    id = 'simulated';
  } else {
    id = 'spot';
  }
  // A white underbase only matters for screen printing on dark garments:
  // DTF prep and editable-vector redraws handle white through the printer's
  // own RIP/output path, so the note stays screen-specific.
  const underbase = input.garment === 'dark' && (id === 'spot' || id === 'simulated');
  return { id, underbase };
}
