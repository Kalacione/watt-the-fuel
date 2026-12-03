# Watt the Fuel

Petite web app (PWA « Recharge ou Plein ? ») qui répond à une question : **à cette borne, recharger ma voiture électrique coûte-t-il moins cher que faire le plein d'essence ?**

Elle compare, aux 100 km, le prix d'une recharge à une borne publique, le prix d'un plein à la station du coin et le prix d'une recharge à la maison. Sans compte ni suivi : les réglages restent dans le navigateur.

<p>
  <img src="docs/captures/verdict.png" alt="Écran Verdict" width="250">
  <img src="docs/captures/autour.png" alt="Écran Autour" width="250">
  <img src="docs/captures/reglages.png" alt="Écran Réglages" width="250">
</p>

## Ce que fait l'app

- **Verdict** : vert, orange ou rouge pour une borne donnée, avec le gain par rapport à l'essence.
- **Autour** : liste des bornes proches (GPS ou code postal), triées par distance ou par prix.
- **Réglages** : conso du VE et de la voiture thermique (été / hiver), carburant, tarif maison. Export / import en JSON.
- Fonctionne hors ligne avec les dernières données connues.

## Comment ça calcule

Tout est dans un module pur, sans dépendance : [`docs/formules/calcul.js`](docs/formules/calcul.js) (détails et exemples : [`docs/formules/README.md`](docs/formules/README.md)).

| Notation | Sens |
|---|---|
| `ce` | conso du VE (kWh/100 km), valeur été et hiver |
| `ct` | conso thermique (L/100 km), valeur été et hiver |
| `pt` | prix du litre (€/L) |
| `pe` | prix du kWh (€/kWh), à la borne ou à la maison |

- Coût aux 100 km : `ce × pe` pour l'électrique, `ct × pt` pour l'essence.
- Prix du kWh d'équilibre : `ct × pt / ce`. En dessous, la borne est moins chère que l'essence.
- Gain = part économisée par rapport à l'essence.
  - **vert** (`rentable`) : gain ≥ 20 % (seuil réglable) ;
  - **orange** (`marginal`) : moins cher que l'essence, mais gain < 20 % ;
  - **rouge** (`pas_rentable`) : plus cher que l'essence.
- **Étalon maison** : `prix borne / prix maison`, affiché en « ×N le prix maison ».
- **Saison** : hiver de novembre à mars (selon le mois du téléphone, forçable à la main). La conso VE monte en hiver.

Exemple (été) : `ct = 7`, `pt = 2,00`, `ce = 15`, `pe = 0,65`, tarif Bleu Base `0,2001` :

```
essence      = 7 × 2,00              = 14,00 €/100 km
borne        = 15 × 0,65             =  9,75 €/100 km
seuil        = 7 × 2,00 / 15         =  0,933 €/kWh
gain         = 1 − 9,75 / 14,00      =  30 %   → vert
étalon       = 0,65 / 0,2001         = ×3,25
```

Limites connues : les frais de session ou à la minute ne sont pas encore intégrés au prix de la borne (signalés par `frais_en_plus`), et les pertes de recharge sont à 0 par défaut.

## Sources de données

| Donnée | Source | Fraîcheur | Licence |
|---|---|---|---|
| Prix des carburants | [Flux instantané v2](https://www.data.gouv.fr/datasets/prix-des-carburants-en-france-flux-instantane-v2-amelioree) (DGCCRF), API data.economie.gouv.fr, appelée en direct par le navigateur | 10 min ; prix ignorés au-delà de 7 jours ; médiane des stations proches | [Licence Ouverte / Etalab 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/) |
| Prix et position des bornes | [QualiCharge](https://www.data.gouv.fr/datasets/infrastructures-de-recharge-pour-vehicules-electriques-donnees-ouvertes), jeux `qualicharge-irve-tarifs` et `qualicharge-irve-statique` (data.gouv.fr), transformés chaque nuit par l'api en `bornes.json` | 1 fois par nuit | [Licence Ouverte / Etalab 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/) |
| Tarif maison | Tarif Bleu résidentiel 6 kVA TTC ([CRE](https://www.cre.fr/documents/open-data/historique-des-tarifs-reglementes-de-vente-delectricite-pour-les-consommateurs-residentiels.html)), saisi à la main dans [`app/data/tarifs-domicile.json`](app/data/tarifs-domicile.json) | à mettre à jour en février et en août (prochain : 01/02/2027) | « © CRE », licence à confirmer |
| Code postal → position | [geo.api.gouv.fr](https://geo.api.gouv.fr/) | à la demande | [Licence Ouverte / Etalab 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/) |

La mention des sources est affichée dans l'app (obligatoire avec Etalab 2.0).

À savoir sur les bornes : QualiCharge ne couvre que les opérateurs qui publient leurs tarifs. La plupart les publient HT : l'api les convertit en TTC (TVA 20 % par défaut). Format du fichier : [`docs/serveur/serveur-v1-v2.md`](docs/serveur/serveur-v1-v2.md#format-bornesjson-v1-figé-le-03122026).

## Organisation du dépôt

| Dossier | Contenu |
|---|---|
| [`app/`](app/) | PWA statique, HTML/JS sans framework ni build |
| [`backend/`](backend/) | Caddy (HTTPS, fichiers statiques) + api Rust (axum, SQLite) en Docker. Génère `bornes.json` chaque nuit |
| [`docs/`](docs/) | Formules (source de `calcul.js`), conception serveur V1/V2, sources de données, notes |
| [`watt.sh`](watt.sh) | Menu pour tester, servir en local, déployer et mettre à jour |

## Getting started

Prérequis : `git`, `bash`. Ensuite selon ce que tu fais :

- tester et servir en local : Node ≥ 18 et `python3` ;
- déployer : Docker avec le plugin `compose`, un domaine qui pointe vers le serveur (DNS A/AAAA), ports 80 et 443 ouverts ;
- tests Rust (optionnel) : `cargo`.

```sh
git clone https://github.com/Kalacione/watt-the-fuel.git
cd watt-the-fuel
./watt.sh
```

Le script affiche l'état (outils présents, `.env`, conteneurs, santé de l'api) puis un menu numéroté.

### En local

1. Option **1** : lance les tests (app, formules, api Rust si `cargo` est là).
2. Option **2** : sert la PWA sur http://localhost:8080.

En local, `app/data/bornes.json` est un **exemple fictif** : les vraies bornes n'arrivent qu'avec le back. Les prix carburant, eux, sont réels (appel direct à l'API). Le GPS marche sur `localhost` ; ailleurs, il faut HTTPS.

Sans le script :

```sh
cd app && npm test && npm run serve
```

### Sur un serveur (Docker)

1. Option **4** : au premier lancement, le script crée `backend/.env` (il demande le domaine), puis lance `docker compose up -d --build`. Caddy obtient le certificat HTTPS tout seul.
2. La première génération de `bornes.json` démarre avec l'api (~1 min). Option **7** pour suivre les journaux, option **6** pour la relancer à la main avec un rapport de couverture.
3. Vérifier : `https://<ton-domaine>/api/sante`.

Ensuite :

- **Mettre à jour** : option **5** (`git pull` + reconstruction des conteneurs). Si la PWA a changé, incrémente `CACHE` dans [`app/sw.js`](app/sw.js) avant de déployer, sinon les téléphones gardent l'ancienne version.
- **Arrêter** : option **8**. Les données restent dans les volumes Docker.

Réglages du back (`backend/.env`) : `DOMAINE`, `DOSSIER_PWA`, `HEURE_UTC` (heure de la génération nocturne). Détails : [`backend/README.md`](backend/README.md).

## Modifier les formules

`app/js/calcul.js` est une copie de `docs/formules/calcul.js`. Modifier la source, puis :

```sh
cd app && npm run sync && npm test
```

Un test échoue si les deux fichiers diffèrent.

## Vie privée

- Pas de compte, pas de cookie, pas de mesure d'audience.
- Réglages et prix saisis : `localStorage` du téléphone, jamais envoyés.
- Position : sert seulement à trier les bornes et à interroger l'API carburant.
- Journaux Caddy : IP tronquées (/24 en IPv4, /48 en IPv6), gardés 24 h.
- Le site n'est pas indexé (`robots.txt` + `noindex`).

## Et après (V2)

Prévu, pas fait : carte des bornes, prix effectif avec frais de session, mix maison / borne, partage des prix saisis entre utilisateurs (routes `/api/session`, `/api/prix`, `/api/carburant/{dept}`, qui répondent 501 pour l'instant). Conception : [`docs/serveur/serveur-v1-v2.md`](docs/serveur/serveur-v1-v2.md).

## Licence

Code sous [WTFPL v2](LICENSE) : fais-en ce que tu veux. Les données réutilisées gardent leur propre licence (voir plus haut), dont la mention des sources exigée par l'Etalab 2.0.
