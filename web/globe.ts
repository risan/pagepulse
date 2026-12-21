import coordinates from 'country-iso-to-coordinates/iso-to-lat-lng.json';

const locations = new Map(Object.entries(coordinates));

export function countryCenter(code: string): [number, number] | undefined {
  const point = locations.get(code.toUpperCase())?.coordinate;
  if (!point?.[0] || !point[1]) {
    return undefined;
  }

  return [Number(point[1]), Number(point[0])];
}

export function longitudeDelta(start: number, target: number): number {
  // Drags can leave the globe several turns past the date line.
  const distance = target - start;
  return distance - 360 * Math.round(distance / 360);
}
