import { describe, expect, it } from 'vitest';
import { recommendSeparation, type SepAdvisorInput } from './separation-advisor';

/**
 * The separation advisor is pure guidance to a service, with no prices or
 * promises. Pinned here: the output need dominates the artwork kind, photo
 * artwork for films goes simulated-process, and the white-underbase note
 * only ever appears for screen work on dark garments.
 */

const base: SepAdvisorInput = { artwork: 'flat', garment: 'light', need: 'films' };

describe('recommendSeparation', () => {
  it('recommends spot separation for flat artwork destined for screens', () => {
    expect(recommendSeparation(base)).toEqual({ id: 'spot', underbase: false });
  });

  it('recommends simulated process for photo artwork destined for screens', () => {
    expect(recommendSeparation({ ...base, artwork: 'photo' })).toEqual({
      id: 'simulated',
      underbase: false,
    });
  });

  it('lets the needed output dominate the artwork kind', () => {
    expect(recommendSeparation({ ...base, need: 'dtf' }).id).toBe('dtf');
    expect(recommendSeparation({ ...base, artwork: 'photo', need: 'dtf' }).id).toBe('dtf');
    expect(recommendSeparation({ ...base, need: 'editable' }).id).toBe('vectorize');
    expect(recommendSeparation({ ...base, artwork: 'photo', need: 'editable' }).id).toBe(
      'vectorize',
    );
  });

  it('adds the underbase note only for screen work on dark garments', () => {
    expect(recommendSeparation({ ...base, garment: 'dark' }).underbase).toBe(true);
    expect(recommendSeparation({ ...base, artwork: 'photo', garment: 'dark' }).underbase).toBe(
      true,
    );
    expect(recommendSeparation({ ...base, garment: 'dark', need: 'dtf' }).underbase).toBe(false);
    expect(recommendSeparation({ ...base, garment: 'dark', need: 'editable' }).underbase).toBe(
      false,
    );
    expect(recommendSeparation({ ...base, garment: 'light' }).underbase).toBe(false);
  });

  it('is deterministic for identical inputs', () => {
    const input: SepAdvisorInput = { artwork: 'photo', garment: 'dark', need: 'films' };
    expect(recommendSeparation(input)).toEqual(recommendSeparation(input));
  });
});
