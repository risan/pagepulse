import { describe, expect, it } from 'vitest';
import { cityCenter, clampZoom, countryCenter, longitudeDelta, maxZoom } from './globe';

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

describe('globe previews', () => {
  it('matches city names within a country, ignoring accents and allowing the City suffix', () => {
    expect(cityCenter({ 'BR:sao paulo': [-46.63, -23.55] }, 'BR:São Paulo')).toEqual([-46.63, -23.55]);
    expect(cityCenter({ 'US:new york city': [-74, 40.7] }, 'US:New York')).toEqual([-74, 40.7]);
    expect(cityCenter({ 'FR:paris': [2.35, 48.86] }, 'US:Paris')).toBeUndefined();
  });

  it('bounds zoom between a full globe and the maximum magnification', () => {
    expect(clampZoom(0.8)).toBe(1);
    expect(clampZoom(2.5)).toBe(2.5);
    expect(clampZoom(100)).toBe(maxZoom);
  });
});
