/**
 * N° de semaine affiché à côté de chaque champ date de l'appli (« S47 »), mis à jour en direct :
 * les fournisseurs et les équipes raisonnent en semaines.
 */
import { semaineDe } from './format.js';

function maj(input) {
  const v = input.value;
  let etiquette = input.nextElementSibling;
  if (!etiquette || !etiquette.classList?.contains('semaine-auto')) {
    etiquette = document.createElement('span');
    etiquette.className = 'semaine-auto';
    input.insertAdjacentElement('afterend', etiquette);
  }
  const s = v ? semaineDe(v.slice(0, 10)) : null;
  const texte = s ? `Semaine ${s}` : '';
  if (etiquette.textContent !== texte) etiquette.textContent = texte;
  etiquette.style.display = texte ? '' : 'none';
}

export function activerSemaines() {
  const tout = () => document.querySelectorAll('input[type="date"], input[type="datetime-local"]').forEach((i) => { if (!i.closest('[data-sans-semaine]')) maj(i); });
  document.addEventListener('input', (e) => { if (e.target.matches?.('input[type="date"], input[type="datetime-local"]')) maj(e.target); });
  document.addEventListener('change', (e) => { if (e.target.matches?.('input[type="date"], input[type="datetime-local"]')) maj(e.target); });
  // Valeurs posées par l'appli (formulaires pré-remplis, ARC lus…) : rafraîchies régulièrement
  setInterval(tout, 700);
  tout();
}
