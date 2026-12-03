// Tests : node --test  (runner intégré à Node ≥ 18, aucune dépendance)
// Valeurs reprises du dossier §4.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cout100, seuilPrixKwh, seuilPrixLitre, ecart100, economieAnnuelle,
  prixMoyen, consoFacturee, prixEffectif, saison, comparer,
} from './calcul.js';

const proche = (a, b, tol = 0.005) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

test('§4.1 coût aux 100 km', () => {
  proche(cout100(15, 0.65), 9.75);
  proche(cout100(22, 0.65), 14.30);
  proche(cout100(15, 0.44), 6.60);
  proche(cout100(22, 0.44), 9.68);
  proche(cout100(7, 2.00), 14.00);
});

test('§4.2 seuils F3 et F4', () => {
  proche(seuilPrixKwh(7, 2, 15), 0.933, 0.0005);
  proche(seuilPrixKwh(7, 2, 18.5), 0.757, 0.0005);
  proche(seuilPrixKwh(7, 2, 22), 0.636, 0.0005);
  proche(seuilPrixLitre(22, 0.65, 7), 2.04);
  proche(seuilPrixLitre(15, 0.65, 7), 1.39);
});

test('§4.2 écart hiver -0,30 €, été -30 %', () => {
  proche(ecart100(7, 2, 22, 0.65), -0.30);
  proche(ecart100(7, 2, 15, 0.65) / 14, 0.304);
});

test('F6 économie annuelle', () => {
  proche(economieAnnuelle(4.25, 15000), 637.5);
});

test('§4.3 domicile et mix F7', () => {
  proche(cout100(15, 0.1940), 2.91);
  proche(cout100(22, 0.1940), 4.27);
  proche(cout100(15, 0.1579), 2.37);
  proche(cout100(22, 0.1579), 3.47);
  const mix = prixMoyen([{ part: 0.7, prix: 0.1579 }, { part: 0.3, prix: 0.65 }]);
  proche(mix, 0.306, 0.0005);
  proche(cout100(15, mix), 4.58);
  proche(cout100(22, mix), 6.72);
});

test('F7 refuse des parts dont la somme ≠ 1', () => {
  assert.throws(() => prixMoyen([{ part: 0.5, prix: 0.2 }]));
});

test('pertes et prix effectif', () => {
  proche(consoFacturee(15), 15);
  proche(consoFacturee(15, 0.1), 16.5);
  proche(prixEffectif(26, 40), 0.65);
});

test('saison : nov-mars = hiver', () => {
  assert.equal(saison(new Date(2026, 11, 3)), 'hiver'); // décembre
  assert.equal(saison(new Date(2026, 2, 31)), 'hiver'); // mars
  assert.equal(saison(new Date(2026, 3, 1)), 'ete');    // avril
  assert.equal(saison(new Date(2026, 9, 31)), 'ete');   // octobre
  assert.equal(saison(new Date(2026, 10, 1)), 'hiver'); // novembre
});

const base = { ce: { ete: 15, hiver: 22 }, ct: { ete: 7, hiver: 7 }, pt: 2.0, prixMaison: 0.2001 }; // tarif Bleu Base au 01/08/2026

test('décision hiver à 0,65 € : pas rentable (+2 %), ×3,25 maison', () => {
  const r = comparer({ ...base, prixBorne: 0.65, saison: 'hiver' });
  assert.equal(r.verdict, 'pas_rentable');
  proche(r.ratioMaison, 3.25);
  proche(r.cout100.borne, 14.30);
  proche(r.cout100.essence, 14.00);
  proche(r.cout100.maison, 4.40);
  proche(r.ecartBorne, -0.30);
});

test('décision été à 0,65 € : rentable', () => {
  assert.equal(comparer({ ...base, prixBorne: 0.65, saison: 'ete' }).verdict, 'rentable');
});

test('décision été à 0,80 € : marginal (-14 %)', () => {
  const r = comparer({ ...base, prixBorne: 0.80, saison: 'ete' });
  assert.equal(r.verdict, 'marginal');
  proche(r.gain, 0.143);
});

test('seuil gainMin réglable', () => {
  assert.equal(comparer({ ...base, prixBorne: 0.80, saison: 'ete', gainMin: 0.10 }).verdict, 'rentable');
});

test('sans prix maison → null', () => {
  const r = comparer({ ...base, prixMaison: undefined, prixBorne: 0.44, saison: 'ete' });
  assert.equal(r.cout100.maison, null);
  assert.equal(r.ratioMaison, null);
});

test('étalon heures creuses 0,1589 € : ×4,1', () => {
  const r = comparer({ ...base, prixMaison: 0.1589, prixBorne: 0.65, saison: 'hiver' });
  proche(r.ratioMaison, 4.09);
});
