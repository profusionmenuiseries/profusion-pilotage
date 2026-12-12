// Dépôts de la société : lieux de stockage des articles et de livraison des commandes.
import { useState } from 'react';
import { Plus, Pencil, Star, ArrowRightLeft } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { nombre } from '../lib/format.js';
import { Bouton, Badge, Modal, Champ, Vide, useToast } from './ui.jsx';

/** Dépôts visibles (de la société affichée), actifs d'abord, principal en tête */
export function useDepots() {
  const { parAgence, agenceActive } = useAuth();
  const r = useDonnees(() => q(supabase.from('depots').select('id, agence_id, nom, adresse, principal, actif, notes').order('principal', { ascending: false }).order('nom')).catch(() => []), [agenceActive]);
  const tous = parAgence(r.data || []);
  return { ...r, depots: tous.filter((d) => d.actif), tous };
}

/** Liste et édition des dépôts */
export function GestionDepots({ onChange }) {
  const { tous, recharger } = useDepots();
  const [edit, setEdit] = useState(null);
  const toast = useToast();
  const principal = async (d) => {
    try {
      // Un seul dépôt principal par société : on retire l'ancien d'abord
      const ancien = tous.find((x) => x.principal && x.agence_id === d.agence_id);
      if (ancien) await q(supabase.from('depots').update({ principal: false }).eq('id', ancien.id));
      await q(supabase.from('depots').update({ principal: true }).eq('id', d.id));
      toast(`${d.nom} est le dépôt principal`); recharger(); onChange?.();
    } catch (e) { toast(e.message, 'erreur'); }
  };
  return (
    <div className="pile" style={{ gap: 12 }}>
      <p className="discret" style={{ margin: 0 }}>Un dépôt par lieu de stockage (atelier, entrepôt, local d’une autre agence…). Chaque article de stock et chaque livraison fournisseur peut être rattaché à un dépôt.</p>
      {tous.length === 0 ? <Vide titre="Aucun dépôt" texte="Tant qu’aucun dépôt n’est créé, le stock est géré comme un seul lieu." /> : (
        <div className="table-zone"><table>
          <thead><tr><th>Dépôt</th><th>Adresse</th><th /></tr></thead>
          <tbody>{tous.map((d) => (
            <tr key={d.id} style={d.actif ? undefined : { opacity: 0.55 }}>
              <td><strong>{d.nom}</strong> {d.principal && <Badge ton="info">principal</Badge>} {!d.actif && <Badge ton="neutre">fermé</Badge>}</td>
              <td>{d.adresse || '—'}</td>
              <td className="stock-actions">
                {d.actif && !d.principal && <Bouton taille="petit" variante="fantome" icone={Star} onClick={() => principal(d)}>Principal</Bouton>}
                <Bouton taille="petit" variante="fantome" icone={Pencil} onClick={() => setEdit(d)} aria-label={`Modifier ${d.nom}`} />
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <div><Bouton icone={Plus} onClick={() => setEdit({})}>Ajouter un dépôt</Bouton></div>
      {edit && <Modal titre={edit.id ? `Modifier ${edit.nom}` : 'Nouveau dépôt'} onClose={() => setEdit(null)} petit><FormDepot depot={edit} onFini={() => { setEdit(null); recharger(); onChange?.(); }} premier={!tous.length} /></Modal>}
    </div>
  );
}

function FormDepot({ depot, onFini, premier }) {
  const toast = useToast();
  const [f, setF] = useState({ nom: '', adresse: '', notes: '', actif: true, ...depot });
  const [envoi, setEnvoi] = useState(false);
  const valider = async (e) => {
    e.preventDefault(); setEnvoi(true);
    const ligne = { nom: f.nom.trim(), adresse: f.adresse?.trim() || null, notes: f.notes?.trim() || null, actif: !!f.actif };
    try {
      // La société du dépôt est déduite par la base (société affichée de l'utilisateur)
      if (depot.id) await q(supabase.from('depots').update(ligne).eq('id', depot.id));
      else await q(supabase.from('depots').insert({ ...ligne, principal: !!premier }));
      toast(depot.id ? 'Dépôt modifié' : 'Dépôt ajouté'); onFini();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <form className="formulaire" onSubmit={valider}>
      <Champ label="Nom *" large><input id="dp-nom" value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} required maxLength={120} placeholder="Ex. Atelier Fréjus" autoFocus /></Champ>
      <Champ label="Adresse" large><input id="dp-adr" value={f.adresse || ''} onChange={(e) => setF({ ...f, adresse: e.target.value })} /></Champ>
      <Champ label="Notes" large><textarea id="dp-notes" rows={2} value={f.notes || ''} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Horaires, code du portail…" /></Champ>
      {depot.id && <label className="champ-large"><input type="checkbox" checked={!!f.actif} onChange={(e) => setF({ ...f, actif: e.target.checked })} /> Dépôt en service</label>}
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>{depot.id ? 'Enregistrer' : 'Ajouter'}</Bouton></div>
    </form>
  );
}

/** Transfert d'une quantité vers un autre dépôt (contrôlé par la base : même société, stock suffisant) */
export function FormTransfert({ a, depots, onFini }) {
  const toast = useToast();
  const autres = depots.filter((d) => d.id !== a.depot_id && d.agence_id === a.agence_id);
  const [cible, setCible] = useState(autres[0]?.id || '');
  const [qte, setQte] = useState(String(Number(a.quantite) || 0).replace('.', ','));
  const [envoi, setEnvoi] = useState(false);
  const valider = async (e) => {
    e.preventDefault();
    const n = Number(String(qte).replace(',', '.')) || 0;
    if (!cible || n <= 0) return toast('Choisissez le dépôt et la quantité.', 'erreur');
    setEnvoi(true);
    try { await q(supabase.rpc('transferer_stock', { p_article: a.id, p_depot: cible, p_quantite: n })); toast('Transfert enregistré'); onFini(); } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  if (!autres.length) return <p>Aucun autre dépôt en service. Ajoutez-en un depuis le bouton « Dépôts ».</p>;
  return (
    <form className="formulaire" onSubmit={valider}>
      <p className="discret champ-large" style={{ margin: 0 }}>En stock ici : <strong>{nombre(a.quantite)} {a.unite}</strong></p>
      <Champ label="Vers le dépôt" large><select id="tr-depot" value={cible} onChange={(e) => setCible(e.target.value)}>{autres.map((d) => <option key={d.id} value={d.id}>{d.nom}</option>)}</select></Champ>
      <Champ label="Quantité" large><input id="tr-qte" inputMode="decimal" value={qte} onChange={(e) => setQte(e.target.value)} /></Champ>
      <div className="actions-bas"><Bouton type="submit" icone={ArrowRightLeft} chargement={envoi}>Transférer</Bouton></div>
    </form>
  );
}
