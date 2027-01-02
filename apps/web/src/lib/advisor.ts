import { parseQuantityNumbers, type DesignStatusId, type GarmentId } from './lead';

/**
 * Technique advisor: pure guidance for which print techniques usually fit a
 * request, based on the three things the quote form already asks for
 * (garment, approximate quantity, design status). Deliberately NO prices,
 * no minimum quantities, and no timelines — those are confirmed per order,
 * per the site copy and the launch-content guard. The final technique is
 * always confirmed with the visitor in the quote.
 */

export const TECHNIQUE_IDS = [
  'screen',
  'dtf',
  'dtg',
  'vinyl',
  'plastisol',
  'foam',
  'rubber',
  'waterbased',
] as const;
export type TechniqueId = (typeof TECHNIQUE_IDS)[number];

export interface AdvisorInput {
  garment: GarmentId;
  quantity: string;
  designStatus: DesignStatusId;
}

export interface AdvisorResult {
  /** Top suggestions, best first (at most MAX_SUGGESTIONS). Empty when the quantity is missing or unusable. */
  techniques: TechniqueId[];
  /** i18n key for an extra note, or null. */
  noteKey: string | null;
}

export const MAX_SUGGESTIONS = 3;

/**
 * Base ranking by the lower bound of the quantity range: screen setup
 * amortizes at volume, while DTF/vinyl avoid setup costs for small runs.
 * The lower bound is used on purpose — for a range like "20 إلى 40" it is
 * safer to assume the small end when judging setup-heavy techniques.
 */
function baseRanking(minQuantity: number): TechniqueId[] {
  if (minQuantity < 10) {
    return ['dtf', 'dtg', 'vinyl', 'screen', 'plastisol', 'waterbased', 'foam', 'rubber'];
  }
  if (minQuantity < 50) {
    return ['dtf', 'dtg', 'screen', 'plastisol', 'vinyl', 'waterbased', 'foam', 'rubber'];
  }
  return ['screen', 'dtf', 'dtg', 'plastisol', 'vinyl', 'waterbased', 'foam', 'rubber'];
}

/**
 * Garment-specific preferences layered on top of the base ranking:
 * - Workwear/uniforms get a durable logo treatment first (vinyl, then screen).
 * - On fleece (hoodies), large screen-print areas are less crisp, so below
 *   large volumes DTF/vinyl rank ahead of screen printing.
 */
function applyGarmentPreference(
  garment: GarmentId,
  ranking: TechniqueId[],
  minQuantity: number,
): TechniqueId[] {
  const list = [...ranking];
  if (garment === 'workwear') {
    return ['vinyl', 'screen', ...list.filter((id) => id !== 'vinyl' && id !== 'screen')];
  }
  if (garment === 'hoodie' && minQuantity < 100) {
    const screenIdx = list.indexOf('screen');
    const vinylIdx = list.indexOf('vinyl');
    if (screenIdx !== -1 && vinylIdx !== -1 && screenIdx < vinylIdx) {
      list.splice(screenIdx, 1);
      const newVinylIdx = list.indexOf('vinyl');
      list.splice(newVinylIdx + 1, 0, 'screen');
    }
  }
  return list;
}

export function recommendTechniques(input: AdvisorInput): AdvisorResult {
  const numbers = parseQuantityNumbers(input.quantity);
  if (!numbers || numbers.length === 0) {
    return { techniques: [], noteKey: 'advisor.needQuantity' };
  }
  const minQuantity = Math.min(...numbers);
  const ranking = applyGarmentPreference(input.garment, baseRanking(minQuantity), minQuantity);
  return {
    techniques: ranking.slice(0, MAX_SUGGESTIONS),
    noteKey: input.designStatus === 'ready' ? null : 'advisor.designHelp',
  };
}
