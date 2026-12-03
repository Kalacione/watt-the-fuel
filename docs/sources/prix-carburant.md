# Prix carburant géolocalisés : source retenue

_Note du 03/12/2026. Pas de code applicatif._

## Recommandation
**Source principale : flux instantané v2 (DGCCRF), via l'API Opendatasoft de data.economie.gouv.fr.**
Officielle, gratuite, sans clé, mise à jour toutes les 10 min, filtre par rayon GPS côté serveur.

## Ce qui est vérifié
| Point | Résultat | Source |
|---|---|---|
| Licence | Licence Ouverte / Etalab 2.0 (réutilisation libre, citer la source) | [data.gouv.fr](https://www.data.gouv.fr/datasets/prix-des-carburants-en-france-flux-instantane-v2-amelioree) |
| Fraîcheur | MAJ toutes les 10 min ; moissonnage à 15 min depuis le 22/05/2026 | idem |
| Couverture | 9 833 stations (test du 03/12/2026) | sortie d'API citée dans un notebook public (Furkan-Mtl/fuel-prices-france) |
| Champs prix | `gazole_prix, sp95_prix, e10_prix, sp98_prix, e85_prix, gplc_prix` (€/L), chacun avec `<carburant>_maj` (date) | même notebook + 5 projets GitHub qui les utilisent |
| Autres champs utiles | `id, latitude, longitude, geom, adresse, ville, cp, departement, horaires_jour, horaires_automate_24_24, services_service, carburants_disponibles, carburants_rupture_temporaire, <carburant>_rupture_type` | idem |
| Filtre GPS | `within_distance(geom, geom'POINT(lon lat)', 5km)` dans `where` ; tri possible par `distance(geom, geom'POINT(lon lat)')` dans `order_by` | [doc Explore v2.1](https://data.enseignementsup-recherche.gouv.fr/api/explore/v2.1/documentation) + usage dans plusieurs projets |
| Limites API | `limit` max 100 par page (largement assez pour un rayon de quelques km) ; quota anonyme non chiffré | doc Explore v2.1 |
| Fiabilité | 02/11 → 02/12/2026 : 24 jours à 100 %, 6 jours à 97,9-99,6 %, 1 jour à 76,5 % (03/11) | [transport.data.gouv.fr](https://transport.data.gouv.fr/resources/81736) |

**Attention :** l'ordre est `POINT(longitude latitude)`, pas lat/lon.

## Requête type (rayon 5 km, 20 stations les plus proches)
```
https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records
  ?where=within_distance(geom, geom'POINT(2.3522 48.8566)', 5km) AND e10_prix IS NOT NULL
  &order_by=distance(geom, geom'POINT(2.3522 48.8566)')
  &select=id,adresse,ville,geom,e10_prix,e10_maj,gazole_prix,gazole_maj,sp98_prix,sp98_maj
  &limit=20
```
(paramètres à encoder en URL)

## Ce qui n'est PAS vérifié en direct
- **Appel réel** : l'hôte data.economie.gouv.fr est bloqué depuis mon environnement. La syntaxe est confirmée par la doc et par du code en production.
- **CORS : vérifié OK le 03/12/2026** (test navigateur depuis example.com : `total_count: 9833`). La web app peut appeler l'API en direct, sans relais.

## Règles d'usage conseillées
- Ignorer un prix si `<carburant>_maj` a plus de 7 jours, ou si le carburant est en rupture.
- Prix de référence local = **médiane** des stations dans le rayon (résiste aux valeurs aberrantes). Agrégats possibles côté API (`avg`, `count`), mais pas de médiane : calculer côté client.

## Plan de secours (du plus simple au plus lourd)
1. **Cache navigateur** : garder la dernière réponse valide (localStorage) avec sa date ; l'afficher si l'API ne répond pas.
2. **Saisie manuelle** du prix au litre par l'utilisateur.
3. **Si l'API tombe souvent** : petit relais serveur qui télécharge l'export complet (`/exports/json`) toutes les 10-15 min et le sert en statique. Même schéma, aucun changement côté app.
4. **Flux brut d'origine** (`donnees.roulez-eco.fr/opendata/instantane_ruptures`, XML zippé) : à utiliser seulement côté serveur, si data.economie.gouv.fr est en panne.
5. API communautaire ([API prix-carburants](https://www.data.gouv.fr/reuses/api-prix-carburants)) : non officielle, dernier recours.

Les moyennes nationales hebdo (ministère de la Transition écologique) ne servent pas pour une app géolocalisée ; au mieux comme repère.
