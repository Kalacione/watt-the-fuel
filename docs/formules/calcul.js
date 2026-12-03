// calcul.js — module de calcul pur (aucune dépendance, aucun réseau, aucun DOM).
// Unités : conso VE en kWh/100 km, conso thermique en L/100 km, prix en €/kWh et €/L.
// Les valeurs par défaut (prix, consos) vivent dans la config de l'app, pas ici.

// --- Formules de base (dossier §3) ---

/** F1 / F2 : coût aux 100 km = conso × prix */
export const cout100 = (conso, prix) => conso * prix;

/** F3 : prix du kWh d'équilibre. L'électrique gagne si Pe < résultat. */
export const seuilPrixKwh = (ct, pt, ce) => (ct * pt) / ce;

/** F4 : prix du litre d'équilibre. L'électrique gagne si Pt > résultat. */
export const seuilPrixLitre = (ce, pe, ct) => (ce * pe) / ct;

/** F5 : écart aux 100 km, positif = l'électrique gagne. */
export const ecart100 = (ct, pt, ce, pe) => ct * pt - ce * pe;

/** F6 : économie annuelle (€) pour un écart aux 100 km donné. */
export const economieAnnuelle = (ecart, kmAnnuels) => (ecart * kmAnnuels) / 100;

/** F7 : prix moyen du kWh selon la répartition des recharges.
 *  profils = [{ part: 0.7, prix: 0.1579 }, ...], somme des parts = 1. */
export function prixMoyen(profils) {
  const somme = profils.reduce((s, p) => s + p.part, 0);
  if (Math.abs(somme - 1) > 1e-6) throw new Error(`Somme des parts = ${somme}, attendu 1`);
  return profils.reduce((s, p) => s + p.part * p.prix, 0);
}

/** Pertes de recharge optionnelles (0 par défaut, à mesurer, jamais supposer). */
export const consoFacturee = (ce, pertes = 0) => ce * (1 + pertes);

/** Prix effectif d'une recharge à partir du ticket (frais de session, facturation
 *  à la minute… tout est ramené en €/kWh). */
export const prixEffectif = (totalEuros, kwhFactures) => totalEuros / kwhFactures;

// --- Saison ---

/** Hiver = novembre à mars inclus, été = avril à octobre. */
export const MOIS_HIVER = [11, 12, 1, 2, 3];
export const saison = (date = new Date()) =>
  MOIS_HIVER.includes(date.getMonth() + 1) ? 'hiver' : 'ete';

// --- Modèle de décision ---

/**
 * Compare borne, maison et essence pour une saison donnée.
 * @param {object} p
 * @param {{ete:number, hiver:number}} p.ce   conso VE (kWh/100 km)
 * @param {{ete:number, hiver:number}} p.ct   conso thermique de référence (L/100 km)
 * @param {number} p.pt          prix du litre (€/L)
 * @param {number} p.prixBorne   prix du kWh à la borne (€/kWh)
 * @param {number} [p.prixMaison] prix du kWh à domicile (€/kWh), optionnel
 * @param {'ete'|'hiver'} [p.saison] défaut : saison du jour
 * @param {number} [p.pertes=0]  pertes de recharge (0,1 = 10 %)
 * @param {number} [p.gainMin=0.20] économie minimale vs essence pour dire « rentable » (20 %)
 */
export function comparer({ ce, ct, pt, prixBorne, prixMaison, saison: s = saison(), pertes = 0, gainMin = 0.20 }) {
  const ceS = consoFacturee(ce[s], pertes);
  const ctS = ct[s];
  const essence = cout100(ctS, pt);
  const borne = cout100(ceS, prixBorne);
  const gain = (essence - borne) / essence; // part économisée vs essence (0,3 = 30 %)

  const verdict =
    gain >= gainMin ? 'rentable' :      // vert
    gain > 0 ? 'marginal' :             // orange : moins cher, mais pas assez
    'pas_rentable';                     // rouge : plus cher que l'essence

  return {
    saison: s,
    cout100: {
      essence,
      borne,
      maison: prixMaison == null ? null : cout100(ceS, prixMaison),
    },
    seuilPrixKwh: seuilPrixKwh(ctS, pt, ceS),
    seuilPrixLitre: seuilPrixLitre(ceS, prixBorne, ctS),
    ecartBorne: essence - borne, // F5, positif = borne gagne
    gain,
    // Indicateur « étalon maison » : prix borne / prix maison (ex. 3,4 = 3,4× le prix maison)
    ratioMaison: prixMaison ? prixBorne / prixMaison : null,
    verdict, // 'rentable' | 'marginal' | 'pas_rentable'
  };
}
