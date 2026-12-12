import { useEffect, useState } from 'react';
import { Plus, Trash2, CheckCircle2, AlertTriangle, PackageCheck } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { euro } from '../lib/format.js';
import { ecartsLigne, totalLignes } from '../lib/commandeLignes.js';
import { Bouton, Badge, Onglets, useToast, useConfirm } from './ui.jsx';
import { signalerMaj } from './Formulaires.jsx';

/**
 * Commande fournisseur ligne par ligne : ce qui est commandé, ce que l'ARC confirme, ce qui est reçu au dépôt.
 * La société de chaque ligne est imposée par la base (recopiée depuis la commande) : rien n'est envoyé par l'appli.
 */
export const CONTROLES = {
  a_controler: { label: 'À contrôler', ton: 'neutre' },
  conforme: { label: 'Conforme', ton: 'vert' },
  ecart: { label: 'Écart', ton: 'rouge' },
  correction_demandee: { label: 'Correction demandée', ton: 'orange' },
  corrige: { label: 'Corrigé', ton: 'vert' },
};
const n = (v) => (v === '' || v === null || v === undefined ? null : Number(String(v).replace(',', '.')));
const txt = (v) => (v === '' || v === undefined ? null : String(v).trim() || null);
const vide = () => ({ designation: '', reference: '', dimensions: '', coloris: '', options: '', quantite: 1, unite: 'u', prix_unitaire_ht: '' });

export function LignesCommande({ commande, onMaj }) {
  const toast = useToast();
  const confirmer = useConfirm();
  const [vue, setVue] = useState('commande');
  const [lignes, setLignes] = useState(null);
  const [nouvelle, setNouvelle] = useState(vide());
  const [envoi, setEnvoi] = useState(false);
  const charger = async () => {
    try { setLignes(await q(supabase.from('commandes_lignes').select('*').eq('commande_id', commande.id).order('position').order('created_at'))); }
    catch (e) { toast(e.message, 'erreur'); setLignes([]); }
  };
  useEffect(() => { charger(); }, [commande.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const apres = () => { signalerMaj(); onMaj?.(); charger(); };
  const maj = async (l, champs) => {
    try { await q(supabase.from('commandes_lignes').update(champs).eq('id', l.id)); apres(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const ajouter = async (e) => {
    e.preventDefault();
    if (!nouvelle.designation.trim()) return toast('Désignation obligatoire.', 'erreur');
    if (!(n(nouvelle.quantite) > 0)) return toast('Quantité supérieure à 0.', 'erreur');
    setEnvoi(true);
    try {
      await q(supabase.from('commandes_lignes').insert({
        commande_id: commande.id, position: (lignes?.length || 0) + 1, designation: nouvelle.designation.trim(), reference: txt(nouvelle.reference),
        dimensions: txt(nouvelle.dimensions), coloris: txt(nouvelle.coloris), options: txt(nouvelle.options), quantite: n(nouvelle.quantite), unite: txt(nouvelle.unite) || 'u', prix_unitaire_ht: n(nouvelle.prix_unitaire_ht),
      }));
      setNouvelle(vide()); apres();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  const supprimer = async (l) => {
    if (!(await confirmer(`Retirer la ligne « ${l.designation} » de la commande ?`, { danger: true, libelle: 'Retirer' }))) return;
    try { await q(supabase.from('commandes_lignes').delete().eq('id', l.id)); apres(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const reprendreTotal = async () => {
    const t = Math.round(totalLignes(lignes, vue === 'arc' ? 'arc' : 'commande') * 100) / 100;
    if (!(await confirmer(`Reprendre ${euro(t, true)} HT comme prix d’achat de la commande ? La rentabilité du chantier sera recalculée.`, { libelle: 'Reprendre le total' }))) return;
    try { await q(supabase.from('commandes').update({ montant_ht: t }).eq('id', commande.id)); toast('Prix d’achat mis à jour'); signalerMaj(); onMaj?.(); } catch (e) { toast(e.message, 'erreur'); }
  };
  // ARC identique à la commande : on recopie et on valide toutes les lignes encore à contrôler
  const arcConforme = async () => {
    const aFaire = (lignes || []).filter((l) => l.controle === 'a_controler');
    if (!aFaire.length) return;
    if (!(await confirmer(`Confirmer que l’ARC reprend exactement les ${aFaire.length} ligne(s) commandée(s) ?`, { libelle: 'ARC conforme' }))) return;
    try {
      for (const l of aFaire) await q(supabase.from('commandes_lignes').update({ arc_designation: l.designation, arc_dimensions: l.dimensions, arc_coloris: l.coloris, arc_quantite: l.quantite, arc_prix_unitaire_ht: l.prix_unitaire_ht, controle: 'conforme' }).eq('id', l.id));
      toast('ARC contrôlé : conforme'); apres();
    } catch (e) { toast(e.message, 'erreur'); }
  };
  const toutRecu = async () => {
    const aFaire = (lignes || []).filter((l) => Number(l.quantite_recue) < Number(l.quantite));
    if (!aFaire.length) return;
    try { for (const l of aFaire) await q(supabase.from('commandes_lignes').update({ quantite_recue: l.quantite }).eq('id', l.id)); toast('Commande réceptionnée complète'); apres(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const setN = (k) => (e) => setNouvelle({ ...nouvelle, [k]: e.target.value });
  if (lignes === null) return <p className="discret">Chargement des lignes…</p>;
  const nbEcarts = lignes.filter((l) => ['ecart', 'correction_demandee'].includes(l.controle)).length;
  const nbAControler = lignes.filter((l) => l.controle === 'a_controler').length;
  const nbManquants = lignes.filter((l) => Number(l.quantite_recue) < Number(l.quantite)).length;
  const total = totalLignes(lignes, vue === 'arc' ? 'arc' : 'commande');
  return (
    <div className="pile">
      <Onglets valeur={vue} onChange={setVue} options={[['commande', 'Commandé', lignes.length], ['arc', 'Contrôle ARC', nbAControler + nbEcarts], ['reception', 'Réception', nbManquants]]} />

      {vue === 'commande' && <>
        {lignes.length > 0 && (
          <div className="table-zone"><table>
            <thead><tr><th>Désignation</th><th>Réf.</th><th>Dimensions</th><th>Coloris</th><th className="num">Qté</th><th className="num">PU HT</th><th className="num">Total HT</th><th /></tr></thead>
            <tbody>{lignes.map((l) => (
              <tr key={l.id}>
                <td>{l.designation}{l.options && <div className="discret">{l.options}</div>}</td><td>{l.reference || '—'}</td><td>{l.dimensions || '—'}</td><td>{l.coloris || '—'}</td>
                <td className="num">{Number(l.quantite)} {l.unite !== 'u' ? l.unite : ''}</td><td className="num">{l.prix_unitaire_ht !== null ? euro(l.prix_unitaire_ht, true) : '—'}</td>
                <td className="num">{l.prix_unitaire_ht !== null ? euro(Number(l.quantite) * Number(l.prix_unitaire_ht), true) : '—'}</td>
                <td><Bouton taille="petit" variante="fantome" icone={Trash2} onClick={() => supprimer(l)} aria-label="Retirer la ligne" /></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <form className="formulaire" onSubmit={ajouter} style={{ borderTop: lignes.length ? '1px solid var(--bordure, #e3e5e8)' : 0, paddingTop: lignes.length ? 10 : 0 }}>
          <label className="champ champ-large"><span className="champ-label">Désignation *</span><input value={nouvelle.designation} onChange={setN('designation')} placeholder="Ex. : Fenêtre PVC 2 vantaux oscillo-battant" maxLength={500} /></label>
          <label className="champ"><span className="champ-label">Référence</span><input value={nouvelle.reference} onChange={setN('reference')} maxLength={200} /></label>
          <label className="champ"><span className="champ-label">Dimensions (L × H)</span><input value={nouvelle.dimensions} onChange={setN('dimensions')} placeholder="1200 × 1350" maxLength={200} /></label>
          <label className="champ"><span className="champ-label">Coloris</span><input value={nouvelle.coloris} onChange={setN('coloris')} placeholder="Blanc / RAL 7016" maxLength={200} /></label>
          <label className="champ"><span className="champ-label">Quantité *</span><input inputMode="decimal" value={nouvelle.quantite} onChange={setN('quantite')} /></label>
          <label className="champ"><span className="champ-label">Prix unitaire HT</span><input inputMode="decimal" value={nouvelle.prix_unitaire_ht} onChange={setN('prix_unitaire_ht')} /></label>
          <label className="champ champ-large"><span className="champ-label">Options</span><input value={nouvelle.options} onChange={setN('options')} placeholder="Ex. : petits bois, vitrage feuilleté, poignée sécurité" maxLength={1000} /></label>
          <div className="actions-bas"><Bouton type="submit" icone={Plus} variante="secondaire" chargement={envoi}>Ajouter la ligne</Bouton></div>
        </form>
      </>}

      {vue === 'arc' && (lignes.length === 0 ? <p className="discret">Saisissez d’abord les lignes commandées : l’ARC sera comparé ligne par ligne.</p> : <>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {nbEcarts > 0 ? <Badge ton="rouge"><AlertTriangle size={12} /> {nbEcarts} écart(s) à régler</Badge> : nbAControler === 0 ? <Badge ton="vert"><CheckCircle2 size={12} /> ARC contrôlé</Badge> : <Badge ton="neutre">{nbAControler} ligne(s) à contrôler</Badge>}
          {nbAControler > 0 && <Bouton taille="petit" icone={CheckCircle2} onClick={arcConforme}>L’ARC est conforme à la commande</Bouton>}
        </div>
        {lignes.map((l) => <LigneArc key={l.id} l={l} onMaj={(champs) => maj(l, champs)} />)}
      </>)}

      {vue === 'reception' && (lignes.length === 0 ? <p className="discret">Saisissez d’abord les lignes commandées pour pointer la réception au dépôt.</p> : <>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {nbManquants === 0 ? <Badge ton="vert"><PackageCheck size={12} /> Tout est reçu</Badge> : <Badge ton="orange">{nbManquants} ligne(s) pas encore reçue(s)</Badge>}
          {nbManquants > 0 && <Bouton taille="petit" icone={PackageCheck} onClick={toutRecu}>Tout est arrivé</Bouton>}
        </div>
        <div className="table-zone"><table>
          <thead><tr><th>Désignation</th><th className="num">Commandé</th><th className="num">Reçu</th><th>Emplacement au dépôt</th><th>Reçu le</th></tr></thead>
          <tbody>{lignes.map((l) => (
            <tr key={l.id}>
              <td>{l.designation}{l.dimensions && <div className="discret">{l.dimensions}{l.coloris ? ` · ${l.coloris}` : ''}</div>}</td>
              <td className="num">{Number(l.quantite)}</td>
              <td className="num"><input inputMode="decimal" style={{ width: 70 }} defaultValue={Number(l.quantite_recue)} aria-label={`Quantité reçue : ${l.designation}`} onBlur={(e) => { const v = n(e.target.value); if (v !== null && v >= 0 && v !== Number(l.quantite_recue)) maj(l, { quantite_recue: v }); }} /></td>
              <td><input defaultValue={l.emplacement || ''} maxLength={200} placeholder="Ex. : allée B, rack 3" aria-label={`Emplacement : ${l.designation}`} onBlur={(e) => { const v = txt(e.target.value); if (v !== (l.emplacement || null)) maj(l, { emplacement: v }); }} /></td>
              <td>{l.recu_le ? new Date(l.recu_le).toLocaleDateString('fr-FR') : '—'}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </>)}

      {lignes.some((l) => l.prix_unitaire_ht !== null) && (
        <p className="discret" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: 0 }}>
          Total des lignes {vue === 'arc' ? 'selon l’ARC' : 'commandées'} : <b>{euro(total, true)} HT</b>
          {Math.abs(total - Number(commande.montant_ht || 0)) > 0.01 && <>
            <span>(prix d’achat de la commande : {euro(commande.montant_ht, true)})</span>
            <Bouton taille="petit" variante="secondaire" onClick={reprendreTotal}>Reprendre ce total</Bouton>
          </>}
        </p>
      )}
    </div>
  );
}

function LigneArc({ l, onMaj }) {
  const [f, setF] = useState(() => ({ arc_quantite: l.arc_quantite ?? '', arc_prix_unitaire_ht: l.arc_prix_unitaire_ht ?? '', arc_dimensions: l.arc_dimensions ?? '', arc_coloris: l.arc_coloris ?? '', controle_note: l.controle_note ?? '' }));
  useEffect(() => { setF({ arc_quantite: l.arc_quantite ?? '', arc_prix_unitaire_ht: l.arc_prix_unitaire_ht ?? '', arc_dimensions: l.arc_dimensions ?? '', arc_coloris: l.arc_coloris ?? '', controle_note: l.controle_note ?? '' }); }, [l]);
  const ecarts = ecartsLigne({ ...l, arc_quantite: n(f.arc_quantite), arc_prix_unitaire_ht: n(f.arc_prix_unitaire_ht), arc_dimensions: txt(f.arc_dimensions), arc_coloris: txt(f.arc_coloris) });
  const valeurs = () => ({ arc_quantite: n(f.arc_quantite), arc_prix_unitaire_ht: n(f.arc_prix_unitaire_ht), arc_dimensions: txt(f.arc_dimensions), arc_coloris: txt(f.arc_coloris), controle_note: txt(f.controle_note) });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const c = CONTROLES[l.controle] || CONTROLES.a_controler;
  return (
    <div className="carte" style={{ padding: 10 }}>
      <div className="carte-tete" style={{ gap: 8 }}>
        <div><b>{l.designation}</b><div className="discret">Commandé : {Number(l.quantite)} × {l.prix_unitaire_ht !== null ? euro(l.prix_unitaire_ht, true) : '—'}{l.dimensions ? ` · ${l.dimensions}` : ''}{l.coloris ? ` · ${l.coloris}` : ''}</div></div>
        <Badge ton={c.ton}>{c.label}</Badge>
      </div>
      <div className="formulaire">
        <label className="champ"><span className="champ-label">Qté ARC</span><input inputMode="decimal" value={f.arc_quantite} onChange={set('arc_quantite')} /></label>
        <label className="champ"><span className="champ-label">PU HT ARC</span><input inputMode="decimal" value={f.arc_prix_unitaire_ht} onChange={set('arc_prix_unitaire_ht')} /></label>
        <label className="champ"><span className="champ-label">Dimensions ARC</span><input value={f.arc_dimensions} onChange={set('arc_dimensions')} maxLength={200} /></label>
        <label className="champ"><span className="champ-label">Coloris ARC</span><input value={f.arc_coloris} onChange={set('arc_coloris')} maxLength={200} /></label>
        <label className="champ champ-large"><span className="champ-label">Note</span><input value={f.controle_note} onChange={set('controle_note')} maxLength={1000} placeholder="Ex. : vitrage non feuilleté sur l’ARC, demandé correction le…" /></label>
      </div>
      {ecarts.length > 0 && <p className="retard" style={{ margin: '4px 0' }}><AlertTriangle size={14} /> Écart : {ecarts.join(' · ')}</p>}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <Bouton taille="petit" disabled={ecarts.length > 0} title={ecarts.length ? 'Il reste un écart avec la commande' : undefined} onClick={() => onMaj({ ...valeurs(), controle: l.controle === 'correction_demandee' ? 'corrige' : 'conforme' })}>{l.controle === 'correction_demandee' ? 'Corrigé par le fournisseur' : 'Conforme'}</Bouton>
        <Bouton taille="petit" variante="secondaire" onClick={() => onMaj({ ...valeurs(), controle: 'ecart' })}>Écart</Bouton>
        <Bouton taille="petit" variante="secondaire" onClick={() => onMaj({ ...valeurs(), controle: 'correction_demandee' })}>Correction demandée</Bouton>
        {l.controle !== 'a_controler' && <Bouton taille="petit" variante="fantome" onClick={() => onMaj({ controle: 'a_controler' })}>Remettre à contrôler</Bouton>}
      </div>
    </div>
  );
}
