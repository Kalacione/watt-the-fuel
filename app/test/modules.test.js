import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { mediane, lireStations, urlStations, prixLocal } from '../js/carburants.js';
import { fusionner, autour, aReverifier, nouvelleSaisie } from '../js/bornes.js';
import { distanceKm, nomCommune } from '../js/geo.js';
import { normaliser, importer, exporter, prixMaison, charger, sauver, DEFAUTS } from '../js/reglages.js';
import { vueVerdict, fr } from '../js/verdict.js';

const paris = { lat: 48.8566, lon: 2.3522 };
const tarifs = JSON.parse(readFileSync(new URL('../data/tarifs-domicile.json', import.meta.url)));
const memoire = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('calcul.js de l’app = copie exacte de formules/calcul.js', { skip: !existsSync(new URL('../../docs/formules/calcul.js', import.meta.url)) }, () => {
  assert.equal(readFileSync(new URL('../js/calcul.js', import.meta.url), 'utf8'),
    readFileSync(new URL('../../docs/formules/calcul.js', import.meta.url), 'utf8'));
});

test('médiane paire, impaire, vide', () => {
  assert.equal(mediane([3, 1, 2]), 2);
  assert.equal(mediane([4, 1, 3, 2]), 2.5);
  assert.equal(mediane([]), null);
});

test('URL API : POINT(lon lat), rayon, carburant', () => {
  const u = decodeURIComponent(urlStations('gazole', paris, 10).replace(/\+/g, ' '));
  assert.match(u, /POINT\(2\.3522 48\.8566\)/);
  assert.match(u, /10km/);
  assert.match(u, /gazole_prix IS NOT NULL/);
});

const json = { results: [
  { id: 1, adresse: 'A', ville: 'Paris', geom: { lat: 48.86, lon: 2.35 }, e10_prix: 1.9, e10_maj: '2026-12-03T08:00:00+00:00' },
  { id: 2, adresse: 'B', ville: 'Paris', geom: { lat: 48.87, lon: 2.36 }, e10_prix: 2.0, e10_maj: '2026-11-01T08:00:00+00:00' }, // trop vieux
  { id: 3, adresse: 'C', ville: 'Paris', geom: { lat: 48.85, lon: 2.34 }, e10_prix: 2.1, e10_maj: '2026-12-02T08:00:00+00:00' },
] };

test('stations : prix de plus de 7 jours écartés, distance calculée', () => {
  const s = lireStations(json, 'e10', paris, new Date('2026-12-03T12:00:00Z'));
  assert.deepEqual(s.map((x) => x.id), ['1', '3']);
  assert.ok(s[0].distance < 1);
});

test('prixLocal : API puis cache hors ligne', async () => {
  const store = memoire();
  const ok = async () => ({ ok: true, json: async () => ({ results: json.results.map((r) => ({ ...r, e10_maj: new Date().toISOString() })) }) });
  const r1 = await prixLocal('e10', paris, 10, { fetchFn: ok, store });
  assert.equal(r1.prix, 2.0); assert.equal(r1.nb, 3);
  // cache vieilli + réseau coupé → dernier prix, marqué hors ligne
  const cle = 'rop.carbu.e10.48.86.2.35.10';
  const vieux = { ...JSON.parse(store.getItem(cle)), lu_le: '2026-01-01T00:00:00Z' };
  store.setItem(cle, JSON.stringify(vieux));
  const r2 = await prixLocal('e10', paris, 10, { fetchFn: async () => { throw new Error('hors ligne'); }, store });
  assert.equal(r2.prix, 2.0); assert.equal(r2.horsLigne, true);
  await assert.rejects(prixLocal('e10', paris, 5, { fetchFn: async () => { throw new Error('x'); }, store }));
});

const officielles = [
  { id: 'A', nom: 'Rapide', lat: 48.86, lon: 2.35, prix_kwh: 0.44, prix_kwh_min: 0.3, tarif_du: '2026-12-01' },
  { id: 'B', nom: 'Loin', lat: 49.5, lon: 2.35, prix_kwh: 0.30, tarif_du: '2026-12-01' },
];

test('fusion : le prix le plus récent gagne, saisie hors base ajoutée', () => {
  const mes = [
    { id: 'A', prix_kwh: 0.50, saisi_le: '2026-12-02', lat: 48.86, lon: 2.35 },
    { id: null, nom: 'Parking', prix_kwh: 0.65, saisi_le: '2026-12-02', lat: 48.857, lon: 2.353 },
  ];
  const f = fusionner(officielles, mes);
  const a = f.find((b) => b.id === 'A');
  assert.equal(a.prix, 0.50); assert.equal(a.origine, 'saisi'); assert.equal(a.nom, 'Rapide'); assert.equal(a.prix_kwh_min, undefined);
  assert.equal(f.length, 3);
  const vieilleSaisie = fusionner(officielles, [{ id: 'A', prix_kwh: 0.9, saisi_le: '2026-11-01' }]);
  assert.equal(vieilleSaisie.find((b) => b.id === 'A').prix, 0.44);
});

test('autour : filtre par rayon, tri distance ou prix', () => {
  const f = fusionner(officielles, [{ id: null, nom: 'P', prix_kwh: 0.65, saisi_le: '2026-12-02', lat: 48.8567, lon: 2.3523 }]);
  assert.deepEqual(autour(f, paris, 10).map((b) => b.nom), ['P', 'Rapide']);
  assert.deepEqual(autour(f, paris, 10, 'prix').map((b) => b.nom), ['Rapide', 'P']);
  assert.equal(autour(f, paris, 100).length, 3);
});

test('distance Paris–Lyon ≈ 392 km', () => {
  assert.ok(Math.abs(distanceKm(paris, { lat: 45.764, lon: 4.8357 }) - 392) < 3);
});

test('prix à revérifier après 30 jours', () => {
  const now = new Date('2026-12-03');
  assert.equal(aReverifier('2026-11-20', now), false);
  assert.equal(aReverifier('2026-10-01', now), true);
  assert.equal(nouvelleSaisie({ nom: '', prix: 0.5, position: paris }, now).nom, 'Ma borne');
});

test('réglages : défauts, bornes, import/export, stockage', () => {
  const r = normaliser({ rayon: 99, gainMin: 0.5, actif: 7 });
  assert.equal(r.rayon, 25); assert.equal(r.gainMin, 0.25); assert.equal(r.actif, 0);
  assert.deepEqual(importer(exporter(DEFAUTS)), normaliser());
  assert.throws(() => importer('pas du json'));
  const store = memoire(); sauver({ ...normaliser(), rayon: 3 }, store);
  assert.equal(charger(store).rayon, 3);
  assert.equal(charger(memoire()).rayon, 10);
});

test('tarif maison : Base par défaut, perso si saisi', () => {
  assert.equal(prixMaison(normaliser(), tarifs).prix, 0.2001);
  assert.equal(prixMaison(normaliser({ tarif: 'hc' }), tarifs).prix, 0.1589);
  assert.equal(prixMaison(normaliser({ tarif: 'perso', prixPerso: 0.18 }), tarifs).prix, 0.18);
});

// Cas du README des formules (7 L, 2 €/L, Base 0,2001 €)
const base = { ce: { ete: 15, hiver: 22 }, ct: 7, pt: 2, prixMaison: 0.2001, gainMin: 0.2, nomCarbu: 'SP95-E10' };
test('verdict : les 3 cas de référence', () => {
  const h = vueVerdict({ ...base, saison: 'hiver', prixBorne: 0.65 });
  assert.equal(h.verdict.code, 'pas_rentable'); assert.equal(fr(h.verdict.jauge.mult), '3,25');
  assert.equal(vueVerdict({ ...base, saison: 'ete', prixBorne: 0.80 }).verdict.code, 'marginal');
  assert.equal(vueVerdict({ ...base, saison: 'ete', prixBorne: 0.65 }).verdict.code, 'rentable');
});

test('verdict : seuil affiché = seuil F3 × (1 − 20 %), sans borne pas de verdict', () => {
  const v = vueVerdict({ ...base, saison: 'hiver', prixBorne: null });
  assert.equal(v.verdict, null);
  assert.equal(fr(v.seuilEgal), '0,64');      // 14 / 22
  assert.equal(fr(v.seuilVert), '0,51');
  assert.equal(fr(v.coutMaison), '4,40');
});

import { lienItineraire } from '../js/carte.js';
test('lien d’itinéraire vers la borne', () => {
  assert.equal(lienItineraire({ lat: 43.2, lon: 6.1 }), 'https://www.google.com/maps/dir/?api=1&destination=43.2,6.1');
});

test('nomCommune : nom sous le point, null si erreur', async () => {
  const ok = async () => ({ ok: true, json: async () => [{ nom: 'Paris' }] });
  assert.equal(await nomCommune({ lat: 48.85, lon: 2.35 }, ok), 'Paris');
  assert.equal(await nomCommune({ lat: 0, lon: 0 }, async () => { throw new Error('hors ligne'); }), null);
});
