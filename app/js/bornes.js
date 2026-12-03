// bornes.js — prix des bornes : bornes.json (produit chaque nuit par le back) + prix saisis.

import { distanceKm } from './geo.js';

export const AGE_REVERIFIER_JOURS = 30;

/** Charge bornes.json. En cas d'échec, renvoie une liste vide (la saisie manuelle reste possible). */
export async function chargerOfficielles(url = 'data/bornes.json', fetchFn = fetch) {
  try {
    const rep = await fetchFn(url);
    if (!rep.ok) throw new Error(rep.status);
    const j = await rep.json();
    return { bornes: j.bornes || [], genere_le: j.genere_le, source: j.source };
  } catch {
    return { bornes: [], genere_le: null, source: null, erreur: true };
  }
}

/**
 * Fusionne bornes officielles et prix saisis. Pour une même borne (même id),
 * on garde le prix le plus récent. Renvoie [{ id, nom, lat, lon, prix, date, origine, ... }].
 */
export function fusionner(officielles, mesPrix) {
  const parId = new Map();
  for (const b of officielles) {
    parId.set(b.id, { ...b, prix: b.prix_kwh, date: b.tarif_du, origine: 'officiel' });
  }
  for (const m of mesPrix) {
    const cle = cleSaisie(m), o = parId.get(cle);
    const saisie = { ...o, ...m, id: cle, prix: m.prix_kwh, prix_kwh_min: undefined, date: m.saisi_le, origine: 'saisi' };
    if (!o || !o.date || m.saisi_le >= o.date) parId.set(cle, saisie);
  }
  return [...parId.values()];
}

/** Identifiant d'un prix saisi : id officiel de la borne, sinon clé dérivée. */
export const cleSaisie = (m) => m.id || `perso-${m.saisi_le}-${m.lat}-${m.lon}`;

/** Bornes dans le rayon, avec distance, triées par 'distance' ou 'prix'. */
export function autour(bornes, position, rayonKm, tri = 'distance') {
  const liste = bornes
    .map((b) => ({ ...b, distance: distanceKm(position, b) }))
    .filter((b) => b.distance <= rayonKm);
  const cle = tri === 'prix' ? (b) => b.prix ?? Infinity : (b) => b.distance;
  return liste.sort((a, b) => cle(a) - cle(b));
}

export function aReverifier(date, maintenant = new Date()) {
  return !date || maintenant - new Date(date) > AGE_REVERIFIER_JOURS * 86400000;
}

/** Nouveau prix saisi, à la position du moment. */
export function nouvelleSaisie({ id = null, nom, prix, position }, maintenant = new Date()) {
  return { id, nom: nom || 'Ma borne', lat: position.lat, lon: position.lon,
    prix_kwh: prix, saisi_le: maintenant.toISOString().slice(0, 10) };
}
