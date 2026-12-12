import { describe, it, expect } from 'vitest';
import { memePersonne, dateMaterielPret, equipesDePose, proposerPoses, jourIso } from './propositionsPose.js';

describe('propositions de pose', () => {
  it('reconnaît une personne malgré une faute de frappe', () => {
    expect(memePersonne('Joris KHEREL', 'Joris  Kehrel')).toBe(true);
    expect(memePersonne('Jérémy DAMANINIS', 'Jeremy Damaninis')).toBe(true);
    expect(memePersonne('Romain COMBE', 'Joris Kehrel')).toBe(false);
  });
  it('matériel prêt : semaine de livraison prise en fin de semaine, pose le jour ouvré suivant', () => {
    const r = dateMaterielPret([{ statut: 'commandee', date_ar: '2026-11-05', date_livraison_prevue: '2026-11-16' }], new Date('2026-11-10T10:00'));
    expect(jourIso(r.pret)).toBe('2026-11-23');
    const att = dateMaterielPret([{ statut: 'commandee', date_ar: null, date_livraison_prevue: null }], new Date('2026-11-10T10:00'));
    expect(att.pret).toBe(null);
    expect(att.attente.length).toBe(1);
  });
  it('équipes habituelles et premier créneau libre, sans doublon entre dossiers', () => {
    const poses = [...Array(3)].map(() => ({ intervenants: ['Joris KHEREL', 'Thomas Pepitone'] })).concat([...Array(2)].map(() => ({ intervenants: ['Romain COMBE', 'Jérémy DAMANINIS'] })));
    const equipes = equipesDePose(poses);
    expect(equipes.length).toBe(2);
    const cmd = [{ statut: 'commandee', date_ar: '2026-11-05', date_livraison_prevue: '2026-11-16' }];
    const evts = [{ debut: '2026-11-23T07:00:00Z', fin: '2026-11-24T16:00:00Z', intervenants: ['Joris KHEREL', 'Thomas Pepitone'], titre: 'Pose X' }];
    const r = proposerPoses({ dossiers: [{ id: 'a', nom: 'A', commandes: cmd, jours: 1 }, { id: 'b', nom: 'B', commandes: cmd, jours: 2 }], evts, equipes, aujourdhui: new Date('2026-11-10T10:00') });
    expect(r[0].propositions[0].equipe).toEqual(['Jérémy DAMANINIS', 'Romain COMBE']);
    expect(jourIso(r[0].propositions[0].debut)).toBe('2026-11-23');
    // B ne peut pas prendre la même équipe le 23 : Joris/Thomas sont libres le 25
    const b = r[1].propositions.map((p) => `${p.equipe[0]} ${jourIso(p.debut)}`);
    expect(b).not.toContain('Jérémy DAMANINIS 2026-11-23');
  });
});
