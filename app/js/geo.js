// geo.js — position de l'utilisateur et distances.

/** Distance à vol d'oiseau (km), formule de haversine. */
export function distanceKm(a, b) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Position GPS du téléphone → { lat, lon }. Rejette si refusée ou indisponible. */
export function positionGps(timeout = 10000) {
  return new Promise((ok, ko) => {
    if (!navigator.geolocation) return ko(new Error('Géolocalisation indisponible'));
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude, source: 'gps' }),
      ko, { enableHighAccuracy: false, timeout, maximumAge: 5 * 60 * 1000 });
  });
}

/** Repli : centre de la commune d'un code postal (API Découpage administratif, Etalab). */
export async function positionCodePostal(cp, fetchFn = fetch) {
  const url = `https://geo.api.gouv.fr/communes?codePostal=${encodeURIComponent(cp)}&fields=nom,centre&limit=1`;
  const rep = await fetchFn(url);
  if (!rep.ok) throw new Error(`geo.api.gouv.fr : ${rep.status}`);
  const [c] = await rep.json();
  if (!c?.centre) throw new Error('Code postal inconnu');
  const [lon, lat] = c.centre.coordinates;
  return { lat, lon, source: `${cp} ${c.nom}`, nom: c.nom };
}

/** Nom de la commune sous un point (même API). null si inconnue ou hors ligne. */
export async function nomCommune({ lat, lon }, fetchFn = fetch) {
  try {
    const rep = await fetchFn(`https://geo.api.gouv.fr/communes?lat=${lat}&lon=${lon}&fields=nom&limit=1`);
    return rep.ok ? (await rep.json())[0]?.nom ?? null : null;
  } catch { return null; }
}
