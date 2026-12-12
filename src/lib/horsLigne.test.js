import { describe, it, expect, beforeEach } from 'vitest';
import { memoriser, relire, effacerHorsLigne, memoriserProfil, relireProfil, erreurReseau } from './horsLigne.js';

// localStorage minimal pour l'environnement de test
beforeEach(() => {
  const m = new Map();
  globalThis.window = { localStorage: {
    getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    ...Object.defineProperty({}, 'keys', { value: () => [...m.keys()] }),
  } };
  // Object.keys(localStorage) : on expose les clés comme propriétés énumérables
  globalThis.window.localStorage = new Proxy(globalThis.window.localStorage, {
    ownKeys: () => [...m.keys()],
    getOwnPropertyDescriptor: (t, k) => (m.has(k) ? { enumerable: true, configurable: true, value: m.get(k) } : Reflect.getOwnPropertyDescriptor(t, k)),
  });
});

describe('hors connexion', () => {
  it('relit uniquement pour le même compte', () => {
    memoriser('j', 'u1', { a: 1 }, 1000);
    expect(relire('j', 'u1', 2000).donnees).toEqual({ a: 1 });
    expect(relire('j', 'u2', 2000)).toBeNull();
  });
  it('efface une copie de plus de 3 jours', () => {
    memoriser('j', 'u1', { a: 1 }, 0);
    expect(relire('j', 'u1', 4 * 86400000)).toBeNull();
    expect(relire('j', 'u1', 1000)).toBeNull(); // déjà effacée
  });
  it('ne garde rien pour un dirigeant, et efface à la déconnexion', () => {
    memoriserProfil({ id: 'd', role: 'direction', actif: true }, []);
    expect(relireProfil('d')).toBeNull();
    memoriserProfil({ id: 'p', role: 'poseur', actif: true, telephone: '06', email: 'x@y' }, [{ id: 'p', role: 'poseur', telephone: '06' }]);
    const c = relireProfil('p');
    expect(c.profil.role).toBe('poseur');
    expect(c.profil.telephone).toBeUndefined();
    expect(c.equipe[0].telephone).toBeUndefined();
    effacerHorsLigne();
    expect(relireProfil('p')).toBeNull();
  });
  it('reconnaît une coupure réseau', () => {
    expect(erreurReseau(new TypeError('Failed to fetch'))).toBe(true);
    expect(erreurReseau(new Error('permission denied for table'))).toBe(false);
  });
});
