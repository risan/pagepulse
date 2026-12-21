import { describe, expect, it } from 'vitest';
import { countryCenter, longitudeDelta } from './globe';

describe('country globe', () => {
  it('locates small countries even without a country outline', () => {
    const point = countryCenter('sg');
    expect(point?.[0]).toBeCloseTo(103.82, 2);
    expect(point?.[1]).toBeCloseTo(1.35, 2);
  });

  it('does not mark missing or empty coordinates in the Gulf of Guinea', () => {
    expect(countryCenter('unknown')).toBeUndefined();
    expect(countryCenter('UM')).toBeUndefined();
  });

  it('takes the shorter route even after dragging multiple times around the globe', () => {
    expect(longitudeDelta(170, -170)).toBe(20);
    expect(longitudeDelta(-170, 170)).toBe(-20);
    expect(longitudeDelta(895, -170)).toBe(15);
    expect(longitudeDelta(-895, 170)).toBe(-15);
  });
});
