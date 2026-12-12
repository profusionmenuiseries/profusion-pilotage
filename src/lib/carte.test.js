import { describe, it, expect } from 'vitest';
import { distanceKm, regrouper, communeDominante } from './carte.js';

const frejus = { lat: 43.433, lng: 6.737, ville: 'Fréjus' };
const raphael = { lat: 43.425, lng: 6.768, ville: 'Saint-Raphaël' };
const draguignan = { lat: 43.537, lng: 6.464, ville: 'Draguignan' };

describe('carte', () => {
  it('calcule une distance réaliste', () => {
    const d = distanceKm(frejus, raphael);
    expect(d).toBeGreaterThan(2);
    expect(d).toBeLessThan(4);
  });
  it('regroupe les points proches et laisse les isolés', () => {
    const g = regrouper([frejus, raphael, { ...frejus, lat: 43.44 }, draguignan], 8, 2);
    expect(g).toHaveLength(1);
    expect(g[0].points).toHaveLength(3);
  });
  it('ignore les points sans position', () => {
    expect(regrouper([{ lat: 0, lng: 0 }, { lat: 0, lng: 0 }], 8, 2)).toHaveLength(0);
  });
  it('donne la commune dominante', () => {
    expect(communeDominante([frejus, frejus, raphael])).toBe('Fréjus');
  });
});
