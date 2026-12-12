import { describe, it, expect } from 'vitest';
import { heureArrivee, messageArrivee, lienSms, hhmm } from './arrivee.js';

describe('arrivée', () => {
  it('ajoute 15 % et arrondit aux 5 minutes', () => {
    const h = heureArrivee(new Date(2026, 11, 7, 9, 2), 20 * 60);
    expect(hhmm(h)).toBe('09h25');
  });
  it('message', () => {
    expect(messageArrivee({ prenom: 'Anthony', societe: 'Les Menuiseries du Soleil', heure: new Date(2026, 0, 1, 10, 25) }))
      .toBe("Bonjour, c'est Anthony des Menuiseries du Soleil. Je suis en route, j'arriverai chez vous vers 10h25. À tout à l'heure !");
  });
  it('société sans « de Les »', () => {
    expect(messageArrivee({ prenom: 'Léo', societe: 'AJL MENUISERIES', heure: new Date(2026, 0, 1, 9, 0) })).toContain('Léo de AJL MENUISERIES');
  });
  it('lien SMS Android et iPhone', () => {
    expect(lienSms('06 12 34 56 78', 'a b', 'Android')).toBe('sms:+33612345678?body=a%20b');
    expect(lienSms('06 12 34 56 78', 'a', 'iPhone')).toBe('sms:+33612345678&body=a');
  });
});
