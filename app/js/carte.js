// carte.js — carte Leaflet de l'écran Autour (tuiles OpenStreetMap).
// Politique OSM : attribution visible, pas de préchargement ni de cache hors ligne des tuiles
// (le service worker ignore les requêtes externes). À revoir si l'app devient publique et fréquentée.

let carte = null, calque = null, cadrage = '';
const marqueurs = new Map(); // id de borne ou de station (st-…) → marqueur

/** Lien d'itinéraire vers un point : ouvre l'app GPS du téléphone (Google Maps, ou Plans sur iPhone). */
export const lienItineraire = ({ lat, lon }) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;

/**
 * Dessine position, rayon, bornes et stations.
 * @param {HTMLElement} el
 * @param {{ position, rayon, bornes: [{id, nom, lat, lon, prix, code, html}], stations: [{id, nom, lat, lon, prix, label}], onBorne }} d
 */
export function dessinerCarte(el, { position, rayon, bornes, stations, onBorne }) {
  if (!globalThis.L || !position || !el.offsetWidth) return; // carte cachée : dessinée à l'affichage
  if (!carte) {
    carte = L.map(el, { zoomControl: true, attributionControl: true }).setView([position.lat, position.lon], 13);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">contributeurs OpenStreetMap</a>',
    }).addTo(carte);
    calque = L.layerGroup().addTo(carte);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-voir]');
      if (b) onBorne(b.dataset.voir);
    });
  }
  calque.clearLayers(); marqueurs.clear();
  const cercle = L.circle([position.lat, position.lon], { radius: rayon * 1000, color: '#0E7C74', weight: 1, fillOpacity: 0.04, interactive: false }).addTo(calque);
  L.circleMarker([position.lat, position.lon], { radius: 7, color: '#fff', weight: 3, fillColor: '#2B6CB0', fillOpacity: 1 })
    .bindTooltip('Toi').addTo(calque);

  const pin = (texte, classe) => L.divIcon({ className: '', html: `<span class="pin ${classe}">${texte}</span>`, iconSize: [52, 24], iconAnchor: [26, 12] });
  for (const s of stations) {
    marqueurs.set(s.id, L.marker([s.lat, s.lon], { icon: pin(s.label, 'station'), title: s.nom }).bindPopup(s.html).addTo(calque));
  }
  for (const b of bornes) {
    marqueurs.set(b.id, L.marker([b.lat, b.lon], { icon: pin(b.label, b.code || 'inconnu'), title: b.nom, zIndexOffset: 1000 })
      .bindPopup(b.html).addTo(calque));
  }

  // Recadrer seulement si la position ou le rayon change (on garde le zoom de l'utilisateur sinon).
  const cle = `${position.lat},${position.lon},${rayon}`;
  if (cle !== cadrage) { carte.fitBounds(cercle.getBounds(), { padding: [8, 8] }); cadrage = cle; }
}

/** À appeler quand l'écran devient visible (Leaflet mesure mal une carte cachée). */
export function redimensionner() {
  if (carte) { carte.invalidateSize(); cadrage = ''; }
}

/** Centre la carte sur une borne ou une station et ouvre sa bulle. */
export function montrer(id) {
  const m = marqueurs.get(id);
  if (m) { carte.setView(m.getLatLng(), Math.max(carte.getZoom(), 15)); m.openPopup(); }
}
