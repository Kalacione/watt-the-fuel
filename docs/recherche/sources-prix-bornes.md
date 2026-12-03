# Prix au kWh des bornes publiques : sources ouvertes (France)

_Note du 03/12/2026. Corrige la conclusion provisoire du §5.2 du dossier initial._

## En bref

**Il existe désormais une source officielle ouverte, structurée et géolocalisable** :
le fichier `qualicharge-irve-tarifs` publié par QualiCharge (DGEC) sur data.gouv.fr,
sous Licence Ouverte 2.0, au format tarif OCPI (prix ad hoc TTC en €/kWh, €/h, forfait, avec plages horaires).
Il alimente déjà la carte officielle des bornes sur prix-carburants.gouv.fr.

**Limite principale** : couverture partielle, surtout la recharge rapide DC (≥ 50 kW sur la carte officielle),
et seulement les opérateurs qui envoient leurs tarifs. La recharge lente AC est peu ou pas couverte.

**Recommandation** : QualiCharge tarifs en source n°1, saisie manuelle en secours (déjà prévue), crowdsourcing plus tard.
Préparer le passage au schéma IRVE v3 (fichier tarifs national, obligatoire d'ici juin 2027).

## Pistes évaluées

| Piste | Couverture | Format | Licence | €/kWh exploitable ? |
|---|---|---|---|---|
| **QualiCharge `qualicharge-irve-tarifs`** | Surtout DC, opérateurs volontaires, croissante | CSV : `raw` (JSON tarif OCPI), `start`, `end`, `id_pdc_itinerance` (liste) | Licence Ouverte 2.0 | **Oui** (composant `ENERGY`) |
| Schéma IRVE **v3** (PAN, fichier `tarifs`) | Toutes bornes publiques à terme | CSV + colonnes JSON OCPI, maj ≤ 1 min | Licence Ouverte 2.0 | **Oui**, mais en alpha : rien de publié avant 2027 |
| IRVE v2.3.1 statique (base nationale actuelle) | ~180 700 PdC | champ `tarification` texte libre, `gratuit`, `paiement_acte` | Licence Ouverte 2.0 | Non (texte libre) |
| IRVE dynamique v2/v3 | ~117 800 PdC | état / occupation | Licence Ouverte 2.0 | Non (pas de prix) |
| Open Charge Map | Mondial, communautaire | API v3, champ `UsageCost` texte libre | CC BY 4.0 / CC0 selon source (une source NC) | Non sans parsing, qualité inégale |
| OpenStreetMap | Bornes cartographiées par bénévoles | tag `charge=0.45 EUR/1 kWh` (convention du wiki) | ODbL | Rarement renseigné, pas à jour |
| Gireve / roaming OCPI | Quasi totale | OCPI tariffs | **Propriétaire**, contrat B2B payant | Oui, mais fermé |
| Chargeprice, Chargemap… | Large | API | Propriétaire / payant | Fermé |
| Flux AFIR vers le PAN en DATEX II | Obligatoire depuis le 14/04/2026 | DATEX II | ? | Pas trouvé de flux FR publié |

## Détails utiles pour le dev

**QualiCharge tarifs**
- Jeu : https://www.data.gouv.fr/datasets/infrastructures-de-recharge-pour-vehicules-electriques-donnees-ouvertes
  (3 ressources : `qualicharge-irve-statique`, `-dynamique`, `-tarifs`, ~3,5 Mo, dernière maj 03/12/2026).
- Le jeu le dit lui-même : « Seuls les tarifs acquittés pour accéder à la recharge à l'acte sont recensés » et il « couvre principalement l'infrastructure de recharge en courant continu ».
- Colonnes déduites du code d'export (`src/opendata/data7.yaml` du dépôt MTES-MCT/qualicharge) : `raw`, `start`, `end`, `id_pdc_itinerance`.
- `raw` = objet Tariff OCPI 2.2/2.3 : `elements[].price_components[]` de `type` `ENERGY` (€/kWh), `TIME`, `PARKING_TIME`, `FLAT`, avec `restrictions` (heures, jours, kWh, puissance, durée). `tax_included` indique HT/TTC.
- Jointure géo : `id_pdc_itinerance` → fichier statique (coordonnées).
- Calcul €/kWh « effectif » : `ENERGY` + (`FLAT` / kWh rechargés) + (`TIME` × durée / kWh). Pour une 1re version, n'afficher que le prix `ENERGY` et signaler les frais en plus.
- Pas mesuré : le nombre de points couverts (téléchargement bloqué depuis mon environnement, voir plus bas).

**Schéma IRVE v3 (alpha, 05/10/2026)**
- https://github.com/etalab/schema-irve (release v3.0.0-alpha.1) : nouveau fichier `tarifs` (`tarif_id`, `element_index`, `devise`, `type`=AD_HOC_PAYMENT, `tax_included`=YES obligatoire, `restrictions`, `price_components`, `min_price`, `max_price`) ; le statique gagne `tarif_ids`.
- Couvre l'entrée F3 « prix ad hoc » du règlement d'exécution (UE) 2025/655 (AFIR art. 20), avec une mise à jour ≤ 1 minute.
- transport.data.gouv.fr : la v3 doit remplacer la v2 **d'ici juin 2027**, avec les tarifs obligatoires.
- Le format est très proche de QualiCharge (OCPI) : un même parseur servira aux deux.

**AFIR**
- Art. 20 + règlement d'exécution 2025/655 : le prix ad hoc est une donnée dynamique due au point d'accès national. Depuis le 14/04/2026, il doit être fourni en DATEX II (EVRoaming Foundation, NAP Data Extension 1.0). Je n'ai pas trouvé de flux DATEX II français public.
- Art. 5 (affichage du prix à la borne, au kWh pour ≥ 50 kW) : cité de mémoire, **à vérifier**.

**Projets open source existants**
- VoltPulse (github.com/NicolasKer/voltpulse) : PWA qui affiche déjà les €/kWh à partir de QualiCharge tarifs + IRVE dynamique. Projet très jeune (3 commits, licence non indiquée) : à lire pour s'inspirer, pas à reprendre.

## Ce que je n'ai pas pu vérifier

Mon environnement bloque data.gouv.fr (API, téléchargement) et schema.data.gouv.fr. Il reste donc à faire :
1. Télécharger `qualicharge-irve-tarifs` et compter les points couverts et la part d'AC.
2. Vérifier si `raw` est en TTC (`tax_included`) pour la majorité des lignes.
3. Vérifier l'article 5 d'AFIR sur l'affichage du prix.

Le fil de dev peut faire les points 1 et 2 en 5 minutes avec un accès réseau normal.

## Sources
- QualiCharge, jeu de données : https://www.data.gouv.fr/datasets/infrastructures-de-recharge-pour-vehicules-electriques-donnees-ouvertes
- Carte officielle (€/kWh, ≥ 50 kW) : https://www.prix-carburants.gouv.fr/rubrique/bornes-recharge/
- Code QualiCharge (modèle tarif, export) : https://github.com/MTES-MCT/qualicharge
- Base nationale IRVE (PAN), calendrier v3 : https://transport.data.gouv.fr/datasets/base-nationale-des-points-de-recharge-pour-vehicules-electriques-en-france-irve
- Schéma IRVE v3 alpha : https://github.com/etalab/schema-irve/releases/tag/v3.0.0-alpha.1
- FAQ QualiCharge (obligations) : https://www.qualicharge.beta.gouv.fr/foire-aux-questions/
- NAP Data Extension OCPI/AFIR : https://evroaming.org/wp-content/uploads/2026/09/OCPI-nap-extension-1.0.pdf
- Open Charge Map : https://openchargemap.org/about
- OSM `charge=*` : https://wiki.openstreetmap.org/wiki/Key:charge
- VoltPulse : https://github.com/NicolasKer/voltpulse
