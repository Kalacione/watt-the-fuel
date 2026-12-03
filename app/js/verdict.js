// verdict.js — transforme le résultat de comparer() en textes et jauge. Pur, sans DOM.

import { comparer, saison as saisonDuJour } from './calcul.js';

export const fr = (n, d = 2) => (n == null || !isFinite(n) ? '–' : n.toFixed(d).replace('.', ','));

const JAUGE_MAX = 5; // ×5 le prix maison = bout de la jauge
const pos = (m) => ((Math.min(Math.max(m, 1), JAUGE_MAX) - 1) / (JAUGE_MAX - 1)) * 100;

/**
 * @param {object} p { ce, ct, pt, prixBorne, prixMaison, saison, gainMin, nomCarbu }
 * prixBorne peut être null : on n'affiche alors que le seuil.
 */
export function vueVerdict({ ce, ct, pt, prixBorne, prixMaison, saison, gainMin, nomCarbu }) {
  const s = saison === 'auto' || !saison ? saisonDuJour() : saison;
  const ctS = { ete: ct, hiver: ct };
  const base = comparer({ ce, ct: ctS, pt, prixBorne: prixBorne || 0, prixMaison, saison: s, gainMin });
  const seuilVert = base.seuilPrixKwh * (1 - gainMin); // borne « rentable » sous ce prix
  const vue = {
    saison: s, conso: ce[s],
    seuilVert, seuilEgal: base.seuilPrixKwh,
    coutCarbu: base.cout100.essence, coutMaison: base.cout100.maison,
    verdict: null,
  };
  if (!(prixBorne > 0)) return vue;

  const r = base, pct = Math.round(Math.abs(r.gain) * 100), ecart = Math.abs(r.ecartBorne);
  const textes = {
    rentable: { tag: 'RENTABLE', icone: '✓', titre: 'Recharge ici',
      detail: `${pct} % moins cher que le ${nomCarbu}, soit ${fr(ecart)} € gagnés tous les 100 km.` },
    marginal: { tag: 'PAS ASSEZ RENTABLE', icone: '~', titre: 'Ça ne vaut pas vraiment le coup',
      detail: `Seulement ${pct} % moins cher que le ${nomCarbu}. À la maison : ${fr(r.cout100.maison)} € les 100 km.` },
    pas_rentable: { tag: 'PAS RENTABLE', icone: '!', titre: `Le ${nomCarbu} est moins cher`,
      detail: `${pct} % plus cher que le ${nomCarbu} : ${fr(ecart)} € de plus tous les 100 km. Recharge juste ce qu'il faut pour rentrer.` },
  };
  const mEq = prixMaison ? base.seuilPrixKwh / prixMaison : null;
  const mV = mEq && mEq * (1 - gainMin);
  vue.verdict = {
    code: r.verdict, ...textes[r.verdict], gain: r.gain,
    coutBorne: r.cout100.borne,
    cout30: 30 * prixBorne, cout30Maison: prixMaison ? 30 * prixMaison : null,
    jauge: prixMaison ? {
      mult: r.ratioMaison, multVert: mV, multEq: mEq,
      wVert: pos(mV), wOrange: pos(mEq) - pos(mV), curseur: pos(r.ratioMaison),
    } : null,
  };
  return vue;
}
