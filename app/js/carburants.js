// carburants.js — prix du carburant autour de moi (flux instantané v2, data.economie.gouv.fr).
// Appel direct depuis le navigateur (CORS ouvert), médiane locale, cache local.

import { distanceKm } from './geo.js';

const API = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records';
export const AGE_MAX_JOURS = 7;   // prix plus vieux ignorés
export const CACHE_MS = 60 * 60 * 1000; // 1 h

/** URL de l'API pour un carburant, une position et un rayon. Attention : POINT(lon lat). */
export function urlStations(carburant, { lat, lon }, rayonKm) {
  const pt = `geom'POINT(${lon} ${lat})'`;
  const p = new URLSearchParams({
    where: `within_distance(geom, ${pt}, ${rayonKm}km) AND ${carburant}_prix IS NOT NULL`,
    order_by: `distance(geom, ${pt})`,
    select: `id,adresse,ville,geom,${carburant}_prix,${carburant}_maj`,
    limit: '100',
  });
  return `${API}?${p}`;
}

/** Réponse API → stations [{ id, nom, lat, lon, prix, maj, distance }], prix trop vieux écartés. */
export function lireStations(json, carburant, position, maintenant = new Date()) {
  const limite = maintenant.getTime() - AGE_MAX_JOURS * 86400000;
  return (json.results || [])
    .map((s) => ({
      id: String(s.id),
      nom: [s.adresse, s.ville].filter(Boolean).join(', '),
      lat: s.geom?.lat, lon: s.geom?.lon,
      prix: Number(s[`${carburant}_prix`]),
      maj: s[`${carburant}_maj`],
    }))
    .filter((s) => s.prix > 0 && s.lat != null && new Date(s.maj).getTime() >= limite)
    .map((s) => ({ ...s, distance: distanceKm(position, s) }));
}

export function mediane(valeurs) {
  if (!valeurs.length) return null;
  const v = [...valeurs].sort((a, b) => a - b), m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

const cleCache = (c, pos, r) => `rop.carbu.${c}.${pos.lat.toFixed(2)}.${pos.lon.toFixed(2)}.${r}`;

/**
 * Prix de référence local. Renvoie { prix, nb, stations, lu_le, source, horsLigne? } ou null.
 * Ordre : cache récent → API → dernier cache, même vieux (hors ligne).
 */
export async function prixLocal(carburant, position, rayonKm, { fetchFn = fetch, store = globalThis.localStorage } = {}) {
  const cle = cleCache(carburant, position, rayonKm);
  let cache = null;
  try { cache = JSON.parse(store.getItem(cle)); } catch { /* cache illisible */ }
  if (cache && Date.now() - new Date(cache.lu_le).getTime() < CACHE_MS) return cache;
  try {
    const rep = await fetchFn(urlStations(carburant, position, rayonKm));
    if (!rep.ok) throw new Error(`API carburants : ${rep.status}`);
    const stations = lireStations(await rep.json(), carburant, position);
    const res = { prix: mediane(stations.map((s) => s.prix)), nb: stations.length, stations,
      lu_le: new Date().toISOString(), source: 'flux v2' };
    if (res.prix != null) store.setItem(cle, JSON.stringify(res));
    return res;
  } catch (e) {
    if (cache) return { ...cache, horsLigne: true };
    throw e;
  }
}
