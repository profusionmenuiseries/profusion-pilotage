import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { Check, Plus, List, Columns3, CalendarDays, Pencil, Trash2, CheckCircle2, RotateCcw, Repeat } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { dateFr, dateHeureFr, isoJour, nomComplet, debutSemaine, ajouterJours } from '../lib/format.js';
import { PRIORITES, STATUTS_TACHE, CATEGORIES_TACHE } from '../lib/constantes.js';
import { Bouton, Badge, Modal, Chargement, Erreur, EnTete, Onglets, Vide, Avatar, useToast, useConfirm } from '../components/ui.jsx';
import { TacheForm } from '../components/Formulaires.jsx';
import { Commentaires, PiecesJointes, Historique } from '../components/Partages.jsx';
import { useActions } from '../components/Actions.jsx';

const CAT = { ...CATEGORIES_TACHE, probleme_chantier: 'Problème chantier', amelioration: 'Amélioration continue', controle_facturation: 'Contrôle avant facturation' };
const ordrePrio = { urgente: 0, haute: 1, normale: 2, basse: 3 };

export async function terminerTache(id, toast) {
  try { await q(supabase.from('taches').update({ statut: 'termine' }).eq('id', id)); toast('Tâche terminée — validation enregistrée'); window.dispatchEvent(new Event('lms:maj')); return true; }
  catch (e) { toast(e.message, 'erreur'); return false; }
}

export default function Taches() {
  const { id } = useParams();
  const nav = useNavigate();
  const { profil, parId, actifs, voitTout, parAgence, agenceActive } = useAuth();
  const toast = useToast();
  const actions = useActions();
  const [vue, setVue] = useState(() => { try { return localStorage.getItem('lms-vue-taches') || 'jour'; } catch { return 'jour'; } });
  const [affichage, setAffichage] = useState('liste');
  const [qui, setQui] = useState(voitTout ? '' : profil.id);
  const [recherche, setRecherche] = useState('');
  const { data, erreur, chargement, recharger, setData } = useDonnees(async () => {
    const t = await q(supabase.from('taches').select('*, chantiers(numero, intitule)').order('echeance', { ascending: true, nullsFirst: false }).limit(2000));
    return t;
  }, []);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);
  useEffect(() => { try { localStorage.setItem('lms-vue-taches', vue); } catch { /* */ } }, [vue]);

  const today = isoJour();
  const filtrees = useMemo(() => parAgence(data || []).filter((t) => !t.parent_id || vue === 'terminees')
    .filter((t) => !qui || t.responsable_id === qui || t.concernes?.includes(qui))
    .filter((t) => !recherche || `${t.titre} ${t.description || ''} ${t.chantiers?.numero || ''}`.toLowerCase().includes(recherche.toLowerCase())), [data, qui, recherche, vue, agenceActive]);
  const ouvertes = filtrees.filter((t) => t.statut !== 'termine');
  const groupes = {
    jour: ouvertes.filter((t) => t.echeance === today || (!t.echeance && t.statut === 'en_cours')),
    retard: ouvertes.filter((t) => t.echeance && t.echeance < today),
    venir: ouvertes.filter((t) => !t.echeance || t.echeance > today),
    toutes: ouvertes,
    terminees: filtrees.filter((t) => t.statut === 'termine').sort((a, b) => (b.termine_le || '').localeCompare(a.termine_le || '')),
  };
  const liste = [...groupes[vue]].sort((a, b) => vue === 'terminees' ? 0 : (a.echeance || '9').localeCompare(b.echeance || '9') || ordrePrio[a.priorite] - ordrePrio[b.priorite]);

  const changerStatut = async (t, statut) => {
    setData((d) => d.map((x) => (x.id === t.id ? { ...x, statut } : x)));
    try { await q(supabase.from('taches').update({ statut }).eq('id', t.id)); if (statut === 'termine') toast('Tâche terminée'); recharger(); }
    catch (e) { toast(e.message, 'erreur'); recharger(); }
  };

  return (
    <div>
      <EnTete titre="Tâches" sousTitre="Organisation collaborative : chacun valide ses tâches avec le bouton TERMINER.">
        <div className="segments" role="group" aria-label="Affichage">
          <button className={`seg ${affichage === 'liste' ? 'choisi' : ''}`} onClick={() => setAffichage('liste')}><List size={16} /> Liste</button>
          <button className={`seg ${affichage === 'kanban' ? 'choisi' : ''}`} onClick={() => setAffichage('kanban')}><Columns3 size={16} /> Kanban</button>
          <button className={`seg ${affichage === 'calendrier' ? 'choisi' : ''}`} onClick={() => setAffichage('calendrier')}><CalendarDays size={16} /> Calendrier</button>
        </div>
        <Bouton icone={Plus} onClick={() => actions.ouvrir('tache')}>Nouvelle tâche</Bouton>
      </EnTete>
      <div className="filtres">
        <input className="recherche" placeholder="Rechercher une tâche, un chantier…" value={recherche} onChange={(e) => setRecherche(e.target.value)} id="t-recherche" />
        <select value={qui} onChange={(e) => setQui(e.target.value)} aria-label="Collaborateur" id="t-qui">
          <option value="">Toute l’équipe</option>
          <option value={profil.id}>Mes tâches</option>
          {actifs.filter((u) => u.id !== profil.id).map((u) => <option key={u.id} value={u.id}>{nomComplet(u)}</option>)}
        </select>
      </div>
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      {chargement && !data ? <Chargement /> : affichage === 'kanban' ? (
        <Kanban taches={ouvertes.concat(groupes.terminees.slice(0, 20))} parId={parId} onStatut={changerStatut} onOuvrir={(t) => nav(`/taches/${t.id}`)} />
      ) : affichage === 'calendrier' ? (
        <CalendrierTaches taches={filtrees} onOuvrir={(t) => nav(`/taches/${t.id}`)} />
      ) : (
        <>
          <Onglets valeur={vue} onChange={setVue} options={[['jour', 'Mes tâches du jour', groupes.jour.length], ['retard', 'En retard', groupes.retard.length], ['venir', 'À venir', groupes.venir.length], ['toutes', 'Toutes ouvertes', groupes.toutes.length], ['terminees', 'Terminées', groupes.terminees.length]]} />
          <div className="carte" style={{ padding: '4px 14px' }}>
            {liste.length === 0 ? <Vide icone={CheckCircle2} titre={vue === 'retard' ? 'Aucune tâche en retard' : 'Rien ici'} texte={vue === 'jour' ? 'Aucune tâche prévue aujourd’hui.' : undefined} /> : (
              <div className="liste">
                {liste.map((t) => <LigneTache key={t.id} t={t} parId={parId} today={today} onTerminer={() => changerStatut(t, t.statut === 'termine' ? 'a_faire' : 'termine')} onOuvrir={() => nav(`/taches/${t.id}`)} />)}
              </div>
            )}
          </div>
        </>
      )}
      {id && <DetailTache id={id} onClose={() => nav('/taches')} />}
    </div>
  );
}

function LigneTache({ t, parId, today, onTerminer, onOuvrir }) {
  const fait = t.statut === 'termine';
  return (
    <div className="ligne">
      <button className={`case-terminer ${fait ? 'fait' : ''}`} onClick={onTerminer} title={fait ? 'Rouvrir' : 'TERMINER LA TÂCHE'} aria-label={fait ? 'Rouvrir la tâche' : 'Terminer la tâche'}><Check size={16} /></button>
      <button className="ligne-corps lien-ligne" onClick={onOuvrir} style={{ background: 'none', border: 0, textAlign: 'left', padding: 0 }}>
        <div className="ligne-titre" style={fait ? { textDecoration: 'line-through', color: 'var(--texte-2)' } : null}>{t.titre}</div>
        <div className="ligne-meta">
          {t.echeance && <span className={!fait && t.echeance < today ? 'retard' : ''}>Échéance {dateFr(t.echeance)}</span>}
          {t.chantiers && <span>{t.chantiers.numero}</span>}
          <span>{CAT[t.categorie] || t.categorie}</span>
          {t.recurrence !== 'aucune' && <span><Repeat size={12} /> {t.recurrence}</span>}
          {fait && t.termine_le && <span>Terminée le {dateHeureFr(t.termine_le)} par {nomComplet(parId[t.termine_par])}</span>}
        </div>
      </button>
      <Badge ton={PRIORITES[t.priorite].ton}>{PRIORITES[t.priorite].label}</Badge>
      <Avatar p={parId[t.responsable_id]} />
    </div>
  );
}

function Kanban({ taches, parId, onStatut, onOuvrir }) {
  const [survol, setSurvol] = useState(null);
  return (
    <div className="kanban">
      {Object.entries(STATUTS_TACHE).map(([k, v]) => {
        const col = taches.filter((t) => t.statut === k);
        return (
          <div key={k} className={`kanban-col ${survol === k ? 'survol' : ''}`} onDragOver={(e) => { e.preventDefault(); setSurvol(k); }} onDragLeave={() => setSurvol(null)}
            onDrop={(e) => { setSurvol(null); const t = taches.find((x) => x.id === e.dataTransfer.getData('text')); if (t && t.statut !== k) onStatut(t, k); }}>
            <h3>{v.label} <span>{col.length}</span></h3>
            {col.map((t) => (
              <div key={t.id} className="kcarte" draggable onDragStart={(e) => e.dataTransfer.setData('text', t.id)} onClick={() => onOuvrir(t)}>
                <span className="kcarte-titre">{t.titre}</span>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <Badge ton={PRIORITES[t.priorite].ton}>{PRIORITES[t.priorite].label}</Badge>
                  <span className="discret">{dateFr(t.echeance)}</span>
                  <Avatar p={parId[t.responsable_id]} taille={24} />
                </div>
                {k !== 'termine' && <select aria-label="Changer le statut" value={k} onClick={(e) => e.stopPropagation()} onChange={(e) => onStatut(t, e.target.value)} style={{ padding: '4px 6px', fontSize: 13 }}>{Object.entries(STATUTS_TACHE).map(([s, x]) => <option key={s} value={s}>{x.label}</option>)}</select>}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function CalendrierTaches({ taches, onOuvrir }) {
  const [mois, setMois] = useState(() => { const d = new Date(); d.setDate(1); return d; });
  const debut = debutSemaine(mois);
  const jours = Array.from({ length: 42 }, (_, i) => ajouterJours(debut, i));
  const today = isoJour();
  return (
    <div>
      <div className="filtres">
        <Bouton variante="secondaire" taille="petit" onClick={() => setMois(new Date(mois.getFullYear(), mois.getMonth() - 1, 1))}>‹</Bouton>
        <strong style={{ textTransform: 'capitalize', minWidth: 140, textAlign: 'center' }}>{mois.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</strong>
        <Bouton variante="secondaire" taille="petit" onClick={() => setMois(new Date(mois.getFullYear(), mois.getMonth() + 1, 1))}>›</Bouton>
      </div>
      <div className="cal-mois">
        {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((j) => <div key={j} className="entete">{j}</div>)}
        {jours.map((d) => {
          const iso = isoJour(d);
          const du = taches.filter((t) => t.echeance === iso);
          return (
            <div key={iso} className={`cal-jour ${d.getMonth() !== mois.getMonth() ? 'hors' : ''} ${iso === today ? 'aujourdhui' : ''}`}>
              <span className="cal-num">{d.getDate()}</span>
              {du.slice(0, 3).map((t) => <button key={t.id} className={`cal-evt ${t.statut === 'termine' ? 'termine' : ''}`} style={{ background: t.priorite === 'urgente' ? '#C23B3B' : t.priorite === 'haute' ? '#C9771A' : '#5B6470' }} onClick={() => onOuvrir(t)}>{t.titre}</button>)}
              {du.length > 3 && <span className="cal-plus">+{du.length - 3}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DetailTache({ id, onClose }) {
  const { parId, profil, estGestion, estDirection } = useAuth();
  const toast = useToast();
  const confirmer = useConfirm();
  const actions = useActions();
  const [edition, setEdition] = useState(false);
  const { data: t, erreur, recharger } = useDonnees(() => q(supabase.from('taches').select('*, chantiers(id, numero, intitule), sav(id, numero)').eq('id', id).maybeSingle()), [id]);
  const { data: sous, recharger: rechSous } = useDonnees(() => q(supabase.from('taches').select('*').eq('parent_id', id).order('created_at')), [id]);
  useEffect(() => { const f = () => { recharger(); rechSous(); }; window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger, rechSous]);
  if (erreur) return <Modal titre="Tâche" onClose={onClose}><Erreur message={erreur} /></Modal>;
  if (!t) return <Modal titre="Tâche" onClose={onClose}>{t === null ? <p>Tâche introuvable ou accès non autorisé.</p> : <Chargement />}</Modal>;
  const fait = t.statut === 'termine';
  const supprimer = async () => {
    if (!(await confirmer(`Supprimer la tâche « ${t.titre} » ? La suppression est tracée dans l’historique.`, { danger: true, libelle: 'Supprimer' }))) return;
    try { await q(supabase.from('taches').delete().eq('id', t.id)); toast('Tâche supprimée'); window.dispatchEvent(new Event('lms:maj')); onClose(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const basculerSous = async (s) => { try { await q(supabase.from('taches').update({ statut: s.statut === 'termine' ? 'a_faire' : 'termine' }).eq('id', s.id)); rechSous(); } catch (e) { toast(e.message, 'erreur'); } };
  return (
    <Modal titre={edition ? 'Modifier la tâche' : 'Tâche'} onClose={onClose} large>
      {edition ? <TacheForm tache={t} onFini={() => { setEdition(false); recharger(); }} /> : (
        <div className="pile">
          <div className="fiche-entete">
            <div>
              <h2 style={{ fontSize: '1.3rem' }}>{t.titre}</h2>
              <div className="ligne-meta" style={{ marginTop: 6 }}>
                <Badge ton={STATUTS_TACHE[t.statut].ton}>{STATUTS_TACHE[t.statut].label}</Badge>
                <Badge ton={PRIORITES[t.priorite].ton}>{PRIORITES[t.priorite].label}</Badge>
                <span>{CAT[t.categorie] || t.categorie}</span>
              </div>
            </div>
            <div className="page-actions">
              <Bouton variante="secondaire" icone={Pencil} onClick={() => setEdition(true)}>Modifier</Bouton>
              {(estGestion || t.created_by === profil.id) && <Bouton variante="fantome" icone={Trash2} onClick={supprimer} aria-label="Supprimer" />}
            </div>
          </div>
          {fait ? (
            <div className="bandeau bandeau-info"><CheckCircle2 size={18} /> Terminée le {dateHeureFr(t.termine_le)} par {nomComplet(parId[t.termine_par])}
              <Bouton variante="secondaire" taille="petit" icone={RotateCcw} onClick={async () => { await q(supabase.from('taches').update({ statut: 'a_faire' }).eq('id', t.id)); recharger(); }}>Rouvrir</Bouton></div>
          ) : (
            <Bouton className="btn-xl btn-valider" icone={Check} onClick={async () => { if (await terminerTache(t.id, toast)) recharger(); }}>TERMINER LA TÂCHE</Bouton>
          )}
          <div className="grille g2">
            <dl className="infos">
              <dt>Responsable</dt><dd>{nomComplet(parId[t.responsable_id])}</dd>
              <dt>Concernés</dt><dd>{t.concernes?.length ? t.concernes.map((c) => nomComplet(parId[c])).join(', ') : '—'}</dd>
              <dt>Échéance</dt><dd>{dateFr(t.echeance)}</dd>
              <dt>Créée le</dt><dd>{dateHeureFr(t.created_at)} par {nomComplet(parId[t.created_by])}</dd>
              {t.chantiers && <><dt>Chantier</dt><dd><Link to={`/chantiers/${t.chantiers.id}`}>{t.chantiers.numero} — {t.chantiers.intitule}</Link></dd></>}
              {t.sav && <><dt>SAV</dt><dd><Link to={`/sav/${t.sav.id}`}>{t.sav.numero}</Link></dd></>}
              {t.recurrence !== 'aucune' && <><dt>Récurrence</dt><dd>{t.recurrence}</dd></>}
            </dl>
            <div>{t.description ? <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{t.description}</p> : <p className="discret">Pas de description.</p>}</div>
          </div>
          <div>
            <div className="carte-tete"><h3>Sous-tâches</h3><Bouton variante="secondaire" taille="petit" icone={Plus} onClick={() => actions.ouvrir('tache', { parent_id: t.id, chantier_id: t.chantier_id, responsable_id: t.responsable_id, titre: '' })}>Ajouter</Bouton></div>
            {(sous || []).length === 0 ? <p className="discret">Aucune sous-tâche.</p> : (sous || []).map((s) => (
              <div key={s.id} className="ligne">
                <button className={`case-terminer ${s.statut === 'termine' ? 'fait' : ''}`} onClick={() => basculerSous(s)} aria-label="Terminer la sous-tâche"><Check size={16} /></button>
                <div className="ligne-corps"><div className="ligne-titre">{s.titre}</div><div className="ligne-meta"><span>{nomComplet(parId[s.responsable_id])}</span><span>{dateFr(s.echeance)}</span></div></div>
              </div>
            ))}
          </div>
          <div><h3 style={{ marginBottom: 8 }}>Photos et pièces jointes</h3><PiecesJointes entite="tache" id={t.id} dossiers={['photos', 'autre']} compact /></div>
          <div><h3 style={{ marginBottom: 8 }}>Commentaires</h3><Commentaires entite="tache" id={t.id} /></div>
          <div><Historique table="taches" id={t.id} /></div>
        </div>
      )}
    </Modal>
  );
}
