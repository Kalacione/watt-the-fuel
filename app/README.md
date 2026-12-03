# Recharge ou Plein ? : PWA V1

PWA statique, sans framework ni build. Ouvrir `index.html` via un serveur HTTP (la géolocalisation exige HTTPS, sauf sur localhost).

- Lancer en local : `npm run serve` puis http://localhost:8080
- Tests : `npm test` (Node ≥ 18, 13 tests)
- `js/calcul.js` est une copie de `../docs/formules/calcul.js` (source unique). Après une modif des formules : `npm run sync` (un test vérifie que les deux sont identiques).

## Modules (un rôle chacun)
| Fichier | Rôle |
|---|---|
| `js/calcul.js` | Formules et verdict (copie du module `docs/formules/`) |
| `js/verdict.js` | Résultat de `comparer()` → textes, seuil « vert », jauge ×N maison |
| `js/carte.js` | Carte Leaflet de l'écran Autour (tuiles OSM), lien d'itinéraire |
| `js/carburants.js` | Flux v2 en direct (CORS), prix < 7 jours, médiane, cache localStorage 1 h, repli hors ligne |
| `js/bornes.js` | Lit `data/bornes.json` (format figé dans `docs/serveur/serveur-v1-v2.md`), fusion avec les prix saisis (le plus récent gagne), tri distance/prix |
| `js/geo.js` | GPS, repli code postal (geo.api.gouv.fr), distance |
| `js/reglages.js` | Réglages + prix saisis en localStorage, export/import JSON |
| `js/app.js` | Interface (3 écrans : Verdict, Autour, Réglages) |
| `sw.js` | Hors ligne : réseau d'abord, cache en secours |

## Données statiques
- `data/bornes.json` : **exemple fictif**, remplacé chaque nuit par le back.
- `data/tarifs-domicile.json` : tarifs Bleu CRE au 01/08/2026. À mettre à jour le 01/02/2027.

## Déploiement
Servi tel quel par un serveur web statique (voir « Mise en ligne » du README racine). `robots.txt` + `<meta name="robots" content="noindex">` déjà en place. Penser à incrémenter `CACHE` dans `sw.js` à chaque mise en ligne.

## Hors V1 (prévu V2)

`vendor/leaflet/` : Leaflet 1.9.4 tel quel (licence BSD-2), servi avec l'app, sans CDN.

Prix effectif avec frais de session, mix maison/borne (F7), « Mon offre » via Open DPE.
