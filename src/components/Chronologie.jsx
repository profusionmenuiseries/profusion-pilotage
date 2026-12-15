// Chronologie d'un dossier, façon CRM : tout ce qui s'est passé au même endroit, du plus récent au plus ancien,
// avec en tête les rendez-vous à venir et une zone pour ajouter une note.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  StickyNote, CalendarDays, Truck, Receipt, Wallet, Paperclip, MessageCircle, Send, Eye, PenLine, Wrench, ClipboardCheck,
  ListChecks, Flag, Ruler, MessagesSquare, CalendarClock, BellRing, Package,
} from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { dateFr, heureFr, euro, nomComplet, isoJour } from '../lib/format.js';
import { ETAPE_LABEL, CATEGORIES_EVT } from '../lib/constantes.js';
import { Avatar, Bouton, Chargement, useToast } from './ui.jsx';

const FILTRES = [['tout', 'Tout'], ['notes', 'Notes'], ['rdv', 'Rendez-vous'], ['argent', 'Argent'], ['docs', 'Documents'], ['client', 'Client']];
const s = (p) => p.catch(() => []);

export default function Chronologie({ c }) {
  const { profil, parId, voitChiffres } = useAuth();
  const toast = useToast();
  const [filtre, setFiltre] = useState('tout');
  const [note, setNote] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const id = c.id;
  const { data, recharger } = useDonnees(async () => {
    const [notes, evts, cmd, fac, pay, pj, mc, rel, dv, sav, cr, tch, jr, chat, stock] = await Promise.all([
      s(q(supabase.from('commentaires').select('id, auteur_id, texte, created_at').eq('entite', 'chantier').eq('entite_id', id))),
      s(q(supabase.from('evenements').select('id, titre, categorie, debut, fin, statut, responsable_id').eq('chantier_id', id).neq('statut', 'annule'))),
      voitChiffres ? s(q(supabase.from('commandes').select('id, numero, objet, montant_ht, date_commande, date_ar, date_livraison_prevue, date_livraison_reelle, created_at, fournisseurs(nom)').eq('chantier_id', id))) : [],
      voitChiffres ? s(q(supabase.from('factures').select('id, numero, type, date_facture, montant_ttc, created_at, encaissements(id, date_encaissement, montant_ttc, mode)').eq('chantier_id', id))) : [],
      voitChiffres ? s(q(supabase.from('paiements_recus').select('id, date_paiement, montant_ttc, mode, nature, created_by, created_at').eq('chantier_id', id))) : [],
      s(q(supabase.from('pieces_jointes').select('id, nom, dossier, auteur_id, created_at').eq('entite', 'chantier').eq('entite_id', id))),
      s(q(supabase.from('messages_client').select('id, de_client, auteur_id, texte, created_at').eq('chantier_id', id))),
      s(q(supabase.from('relances').select('id, type, canal, destinataire, envoye, detail, created_at, auteur_id').eq('chantier_id', id))),
      s(q(supabase.from('devis_client').select('id, numero, libelle, vu_le, vues, signe_le, signe_nom, created_at').eq('chantier_id', id))),
      s(q(supabase.from('sav').select('id, numero, description, statut, date_declaration, created_at').eq('chantier_id', id))),
      s(q(supabase.from('comptes_rendus').select('id, date_intervention, travaux_realises, termine, auteur_id, created_at').eq('chantier_id', id))),
      s(q(supabase.from('taches').select('id, titre, statut, echeance, termine_le, responsable_id, created_at').eq('chantier_id', id))),
      s(q(supabase.from('journal').select('id, action, avant, apres, user_id, le').eq('table_nom', 'chantiers').eq('enregistrement_id', id).order('le').limit(300))),
      s(q(supabase.from('chat_messages').select('id, auteur_id, texte, created_at').eq('chantier_id', id))),
      s(q(supabase.from('stock_mouvements').select('id, type, quantite, motif, auteur_id, created_at, stock_articles(designation, unite)').eq('chantier_id', id))),
    ]);
    const L = [];
    const add = (date, type, groupe, icone, titre, detail, extra = {}) => { if (date) L.push({ date, type, groupe, icone, titre, detail, ...extra }); };
    notes.forEach((n) => add(n.created_at, 'note', 'notes', StickyNote, `Note de ${nomComplet(parId[n.auteur_id]) || 'l’équipe'}`, n.texte, { auteur: n.auteur_id, note: true }));
    chat.forEach((m) => add(m.created_at, 'chat', 'notes', MessagesSquare, `${nomComplet(parId[m.auteur_id]) || 'Un collègue'} en a parlé dans les messages`, m.texte, { auteur: m.auteur_id }));
    stock.forEach((m) => add(m.created_at, 'stock', 'argent', Package, `${m.type === 'entree' ? 'Retour en stock' : 'Sortie de stock'} : ${String(m.quantite).replace('.', ',')} ${m.stock_articles?.unite || ''} ${m.stock_articles?.designation || ''}`.replace(/\s+/g, ' '), [m.motif, m.auteur_id && `par ${nomComplet(parId[m.auteur_id])}`].filter(Boolean).join(', ')));
    const maintenant = new Date().toISOString();
    evts.forEach((e) => {
      const cat = CATEGORIES_EVT[e.categorie];
      add(e.debut, 'rdv', 'rdv', CalendarDays, `${cat?.label || 'Rendez-vous'} ${e.debut > maintenant ? 'prévu' : e.statut === 'termine' ? 'réalisé' : 'passé'} le ${dateFr(e.debut)} à ${heureFr(e.debut)}`, [e.titre, e.responsable_id && `avec ${nomComplet(parId[e.responsable_id])}`].filter(Boolean).join(', '), { futur: e.debut > maintenant, couleur: cat?.couleur, evt: e });
    });
    cmd.forEach((x) => {
      add(x.date_commande || x.created_at, 'commande', 'argent', Truck, `Commande ${x.fournisseurs?.nom || ''} ${x.numero || ''}`.trim(), [x.objet, voitChiffres && Number(x.montant_ht) > 0 && `${euro(x.montant_ht)} HT`].filter(Boolean).join(', '));
      if (x.date_ar) add(x.date_ar, 'arc', 'docs', ClipboardCheck, `ARC reçu de ${x.fournisseurs?.nom || 'fournisseur'}`, x.date_livraison_prevue ? `Livraison prévue le ${dateFr(x.date_livraison_prevue)}` : '');
      if (x.date_livraison_reelle) add(x.date_livraison_reelle, 'livraison', 'argent', Truck, `Livraison reçue de ${x.fournisseurs?.nom || 'fournisseur'}`, x.objet);
    });
    fac.forEach((f) => {
      add(f.date_facture || f.created_at, 'facture', 'argent', Receipt, `Facture ${f.numero || ''} (${f.type})`, euro(f.montant_ttc) + ' TTC');
      (f.encaissements || []).forEach((e) => add(e.date_encaissement, 'encaissement', 'argent', Wallet, `Règlement reçu ${euro(e.montant_ttc)}`, [e.mode, f.numero && `facture ${f.numero}`].filter(Boolean).join(', '), { positif: true }));
    });
    pay.forEach((p) => add(p.date_paiement || p.created_at, 'paiement', 'argent', Wallet, `Paiement reçu ${euro(p.montant_ttc)}`, [p.nature, p.mode].filter(Boolean).join(', '), { positif: true }));
    if (voitChiffres) (c.revelhome?.reglements || []).forEach((r) => r.paye_le && add(r.paye_le, 'rh', 'argent', Wallet, `${r.type === 'acompte' ? 'Acompte' : 'Solde'} payé${r.ttc ? ` ${euro(r.ttc)}` : ''}`, `Revel’Home${r.devis ? `, devis ${r.devis}` : ''}`, { positif: true }));
    pj.forEach((p) => add(p.created_at, 'pj', 'docs', p.dossier === 'metre_papier' ? Ruler : Paperclip, `Document ajouté : ${p.nom}`, `${p.dossier?.replace(/_/g, ' ')}${p.auteur_id ? `, par ${nomComplet(parId[p.auteur_id])}` : ''}`));
    mc.forEach((m) => add(m.created_at, 'msgclient', 'client', m.de_client ? MessageCircle : Send, m.de_client ? 'Message du client' : `Réponse au client${m.auteur_id ? ` par ${nomComplet(parId[m.auteur_id])}` : ''}`, m.texte));
    rel.forEach((r) => add(r.created_at, 'relance', 'client', r.canal === 'sms' ? MessageCircle : BellRing, r.canal === 'sms' ? `${r.type === 'rappel_rdv' ? 'SMS de rappel automatique' : 'SMS envoyé au client'}${r.auteur_id ? ` par ${nomComplet(parId[r.auteur_id])}` : ''}${r.envoye === false ? ' (échec)' : ''}` : `${{ envoi_devis: 'Devis envoyé', devis: 'Relance du devis', paiement: 'Relance de paiement', message: 'Message envoyé au client', sav_accuse: 'Accusé de réception SAV envoyé', suivi_hebdo: 'Point d’avancement du lundi envoyé' }[r.type] || 'Relance'} ${r.canal === 'email' ? 'par e-mail' : r.canal ? `par ${r.canal}` : ''}`.trim(), r.canal === 'sms' ? (r.detail || '') : [r.destinataire, r.envoye === false && 'non envoyé'].filter(Boolean).join(', ')));
    dv.forEach((d) => {
      if (d.vu_le) add(d.vu_le, 'vu', 'client', Eye, `Le client a ouvert le devis ${d.numero || ''}`.trim(), d.vues > 1 ? `${d.vues} consultations` : '');
      if (d.signe_le) add(d.signe_le, 'signe', 'client', PenLine, `Devis ${d.numero || ''} signé en ligne`.trim(), d.signe_nom ? `par ${d.signe_nom}` : '', { positif: true });
    });
    sav.forEach((x) => add(x.date_declaration || x.created_at, 'sav', 'rdv', Wrench, `SAV ${x.numero || ''} déclaré`, x.description, { lien: '/sav' }));
    cr.forEach((x) => add(x.created_at, 'cr', 'rdv', ClipboardCheck, `Rapport d’intervention${x.auteur_id ? ` de ${nomComplet(parId[x.auteur_id])}` : ''}`, [x.travaux_realises, x.termine ? 'chantier terminé' : 'reste à faire'].filter(Boolean).join(', ')));
    tch.forEach((t) => {
      if (t.termine_le) add(t.termine_le, 'tache', 'notes', ListChecks, `Tâche faite : ${t.titre}`, t.responsable_id ? nomComplet(parId[t.responsable_id]) : '');
      else add(t.created_at, 'tache', 'notes', ListChecks, `Tâche créée : ${t.titre}`, t.echeance ? `Pour le ${dateFr(t.echeance)}` : '');
    });
    jr.forEach((j) => {
      const a = j.avant?.etape, b = j.apres?.etape;
      if (['creation', 'insert'].includes(String(j.action || '').toLowerCase())) add(j.le, 'creation', 'notes', Flag, 'Dossier créé', j.user_id ? `par ${nomComplet(parId[j.user_id])}` : '');
      else if (a && b && a !== b) add(j.le, 'etape', 'notes', Flag, `Étape : ${ETAPE_LABEL[b] || b}`, `avant : ${ETAPE_LABEL[a] || a}${j.user_id ? `, par ${nomComplet(parId[j.user_id])}` : ''}`, { etape: true });
    });
    if (!jr.length && c.created_at) add(c.created_at, 'creation', 'notes', Flag, 'Dossier créé', '');
    if (c.date_signature) add(c.date_signature, 'signature', 'client', PenLine, 'Devis signé', c.prix_vente_ht && voitChiffres ? `${euro(c.prix_vente_ht)} HT` : '', { positif: true });
    return L.sort((x, y) => String(y.date).localeCompare(String(x.date)));
  }, [id, voitChiffres]);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);

  const aVenir = useMemo(() => (data || []).filter((x) => x.futur).sort((a, b) => a.date.localeCompare(b.date)), [data]);
  const [tout, setTout] = useState(false);
  // Les envois automatiques répétés (point du lundi, rappels…) ne prennent qu'une ligne : la plus récente, avec le nombre d'envois
  const passes = useMemo(() => {
    const l = (data || []).filter((x) => !x.futur && (filtre === 'tout' || x.groupe === filtre));
    const vus = new Map(); const r = [];
    for (const x of l) {
      const cle = x.note ? null : `${x.titre}|${x.detail || ''}`;
      if (cle && vus.has(cle)) { vus.get(cle).repet += 1; continue; }
      const y = { ...x, repet: 1 }; if (cle) vus.set(cle, y); r.push(y);
    }
    return r;
  }, [data, filtre]);
  const LIMITE = 6;
  const visibles = tout ? passes : passes.slice(0, LIMITE);
  const parJour = useMemo(() => {
    const r = [];
    for (const x of visibles) {
      const j = String(x.date).slice(0, 10);
      if (!r.length || r.at(-1).j !== j) r.push({ j, l: [] });
      r.at(-1).l.push(x);
    }
    return r;
  }, [visibles]);
  const nb = (g) => (data || []).filter((x) => !x.futur && (g === 'tout' || x.groupe === g)).length;
  const libJour = (j) => (j === isoJour() ? "Aujourd'hui" : j === isoJour(new Date(Date.now() - 86400000)) ? 'Hier' : dateFr(j));

  const ajouterNote = async (e) => {
    e.preventDefault();
    if (!note.trim()) return;
    setEnvoi(true);
    try { await q(supabase.from('commentaires').insert({ entite: 'chantier', entite_id: id, texte: note.trim(), auteur_id: profil.id })); setNote(''); recharger(); }
    catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };

  return (
    <div className="chrono">
      <form className="chrono-note" onSubmit={ajouterNote}>
        <Avatar p={profil} taille={34} />
        <textarea id="chrono-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ajouter une note : appel du client, info chantier, décision…"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) ajouterNote(e); }} />
        <Bouton type="submit" chargement={envoi} disabled={!note.trim()}>Ajouter</Bouton>
      </form>

      {aVenir.length > 0 && (
        <div className="chrono-avenir">
          <h3><CalendarClock size={16} /> À venir</h3>
          {aVenir.map((x, i) => (
            <div key={'f' + i} className="chrono-item futur" style={{ '--c': x.couleur || 'var(--soleil)' }}>
              <span className="chrono-ico"><x.icone size={15} /></span>
              <div className="chrono-corps"><strong>{x.titre}</strong>{x.detail && <p>{x.detail}</p>}</div>
            </div>
          ))}
        </div>
      )}

      <div className="chrono-filtres" role="tablist" aria-label="Filtrer la chronologie">
        {FILTRES.filter(([k]) => voitChiffres || k !== 'argent').map(([k, l]) => (
          <button key={k} role="tab" aria-selected={filtre === k} className={filtre === k ? 'actif' : ''} onClick={() => setFiltre(k)}>{l} <span>{nb(k)}</span></button>
        ))}
      </div>

      {!data ? <Chargement /> : parJour.length === 0 ? <p className="discret chrono-vide">Rien pour l’instant dans cette catégorie.</p> : (
        <ol className="chrono-liste">
          {parJour.map(({ j, l }) => (
            <li key={j} className="chrono-jour">
              <div className="chrono-date">{libJour(j)}</div>
              {l.map((x, i) => (
                <div key={i} className={`chrono-item ${x.type} ${x.positif ? 'positif' : ''} ${x.note ? 'est-note' : ''}`} style={x.couleur ? { '--c': x.couleur } : undefined}>
                  <span className="chrono-ico">{x.note && parId[x.auteur] ? <Avatar p={parId[x.auteur]} taille={28} /> : <x.icone size={15} />}</span>
                  <div className="chrono-corps">
                    <div className="chrono-titre"><strong>{x.lien ? <Link to={x.lien}>{x.titre}</Link> : x.titre}{x.repet > 1 && <span className="discret" style={{ fontWeight: 500 }}> · {x.repet} fois</span>}</strong>{String(x.date).length > 10 && <time>{heureFr(x.date)}</time>}</div>
                    {x.detail && <p>{x.detail}</p>}
                  </div>
                </div>
              ))}
            </li>
          ))}
        </ol>
      )}
      {data && passes.length > LIMITE && (
        <button type="button" className="btn btn-secondaire chrono-plus" onClick={() => setTout((v) => !v)}>
          {tout ? 'Réduire' : `Voir toute l’activité (${passes.length - LIMITE} de plus)`}
        </button>
      )}
    </div>
  );
}
