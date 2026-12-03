// reglages.js — réglages perso et prix saisis, en localStorage. Aucun compte, aucun serveur.

export const CARBURANTS = {
  e10: 'SP95-E10', sp95: 'SP95', sp98: 'SP98', gazole: 'Gazole', e85: 'E85',
};

export const DEFAUTS = {
  version: 1,
  ce: { ete: 15, hiver: 22 },         // conso VE, kWh/100 km
  saison: 'auto',                     // 'auto' | 'ete' | 'hiver'
  rayon: 10,                          // km, 1 à 25
  gainMin: 0.20,                      // 0,15 à 0,25
  vehicules: [                        // conso liée au véhicule, pas au carburant
    { nom: 'Essence', carburant: 'e10', ct: 7 },
    { nom: 'Diesel', carburant: 'gazole', ct: 6.2 },
  ],
  actif: 0,                           // index du véhicule de référence
  tarif: 'base',                      // id de tarifs-domicile.json, ou 'perso'
  prixPerso: null,                    // €/kWh, si tarif = 'perso'
  cp: '',                             // code postal saisi : prime sur le GPS
  prixCarbuManuel: {},                // { e10: 1.95 } : secours si l'API ne répond pas
  mesPrix: [],                        // [{ id, nom, lat, lon, prix_kwh, saisi_le }]
};

const CLE = 'rop.reglages';

/** Complète un objet partiel avec les défauts (tolère les vieux exports). */
export function normaliser(r = {}) {
  const out = { ...structuredClone(DEFAUTS), ...r };
  out.ce = { ...DEFAUTS.ce, ...(r.ce || {}) };
  out.rayon = Math.min(25, Math.max(1, Number(out.rayon) || DEFAUTS.rayon));
  out.gainMin = Math.min(0.25, Math.max(0.15, Number(out.gainMin) || DEFAUTS.gainMin));
  if (!Array.isArray(out.vehicules) || !out.vehicules.length) out.vehicules = structuredClone(DEFAUTS.vehicules);
  if (!(out.actif >= 0 && out.actif < out.vehicules.length)) out.actif = 0;
  if (!Array.isArray(out.mesPrix)) out.mesPrix = [];
  return out;
}

export function charger(store = globalThis.localStorage) {
  try { return normaliser(JSON.parse(store.getItem(CLE)) || {}); }
  catch { return normaliser(); }
}

export function sauver(r, store = globalThis.localStorage) {
  store.setItem(CLE, JSON.stringify(r));
}

export const exporter = (r) => JSON.stringify(r, null, 2);

export function importer(texte) {
  const obj = JSON.parse(texte); // lève une erreur si le fichier est invalide
  if (typeof obj !== 'object' || obj === null) throw new Error('Fichier invalide');
  return normaliser(obj);
}

/** Prix du kWh maison retenu, avec son libellé. */
export function prixMaison(r, tarifs) {
  if (r.tarif === 'perso' && r.prixPerso > 0) return { prix: r.prixPerso, libelle: 'mon offre' };
  const t = tarifs.options.find((o) => o.id === r.tarif) || tarifs.options[0];
  const [a, m, j] = tarifs.date_effet.split('-');
  return { prix: t.prix, libelle: `${t.nom} au ${j}/${m}/${a} (CRE)` };
}
