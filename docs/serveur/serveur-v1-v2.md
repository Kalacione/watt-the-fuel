# Côté serveur : V1 perso et V2 publique

_Note du 03/12/2026. Pas de code. Base : recherche/requetes-deportees.md (conception validée)._

## En bref
- **Décision du 03/12/2026 (révisée) : tout sur ton serveur, en Docker, backend Rust sans Laravel.** Remplace le choix Cloudflare Worker + D1, qui reste le plan B. Voir « Pack Docker » plus bas.
- **V1 perso : aucun serveur.** Un hébergement statique + la tâche GitHub Actions nocturne. 0 €.
- **V2 publique : un seul petit service d'écriture** (3 routes) + une base SQLite. Recommandé : Cloudflare Worker + D1, gratuit jusqu'à ~100 000 requêtes/jour.
- **Logique métier dans un module pur** (validation, confirmations), comme `formules/calcul.js` : le service n'est qu'un adaptateur. On peut changer d'hébergeur ou de framework (ex. Laravel Rust) sans réécrire les règles.

## V1 perso (appel direct + cache local)
| Brique | Choix | Coût |
|---|---|---|
| PWA | Cloudflare Pages (ou GitHub Pages) | 0 € |
| bornes.json, stations de référence, tarifs-domicile.json | Tâche GitHub Actions nocturne, publiée avec la PWA | 0 € |
| Prix carburant | Appel direct navigateur → API (CORS OK) + cache localStorage | 0 € |
| Domaine | Optionnel (`*.pages.dev` suffit) | ~10 €/an si pris |

**V1 sur un serveur public non annoncé (choix de Djé, 03/12/2026)** : sans risque, car la V1 ne reçoit rien (fichiers statiques seulement).
- Ajouter `robots.txt` (Disallow) + `<meta name="robots" content="noindex">` pour rester discret.
- Afficher la mention des sources (Etalab 2.0 : prix-carburants, QualiCharge, CRE) : obligatoire dès que c'est accessible.
- Journaux du serveur web : rotation ultra courte (24 h, 1 seul fichier gardé) + IP tronquées dans Caddy (filtre `ip_mask` : /24 en IPv4, /48 en IPv6). Erreurs seulement si possible.
- Réglages perso (véhicule, tarif maison) : en localStorage, jamais dans les fichiers publiés.
- Tâche de nuit : GitHub Actions qui déploie sur ton serveur, ou un cron sur le serveur même (plus simple).

Pré-requis : un dépôt GitHub (pour les Actions). Rien à exploiter, aucune donnée perso reçue.
Point à vérifier : taille de bornes.json (limite 25 Mio par fichier sur Pages ; découper par département sinon).

## V2 publique (cache partagé + remontée des prix)

### Routes
| Route | Rôle |
|---|---|
| `POST /session` | Reçoit le jeton Turnstile, le vérifie (siteverify), rend un jeton de session HMAC 24 h. |
| `POST /prix` | Jeton de session + lot ≤ 100 stations. Couches 2 à 4 : limites, plausibilité, enregistrement, confirmation. 1 envoi sur 50 revérifié auprès de l'API (en tâche de fond). |
| `GET /carburant/:dept` | JSON des prix confirmés du département. Cache CDN 5 à 15 min : quasi aucune charge. |
| Tâche planifiée (1×/jour) | Rotation du sel IP, purge des empreintes IP > 24 h, des envois non confirmés > 7 j, des bannissements expirés. |

La liste des stations de référence et les médianes par département restent produites par la tâche nocturne (statique).

### Stockage (SQLite / D1), 4 tables
- `envoi` : station, carburant, prix, maj, jeton, empreinte IP /24, reçu_le.
- `prix_publie` : station, carburant, prix, maj, dept, confirmé_le.
- `banni` : jeton, jusqu_a.
- `compteur` : clé (jeton ou IP), jour, nb (limites de débit).

Ordre de grandeur : ~10 000 stations × 2-3 carburants, quelques Mo. Très loin des 5 Go gratuits.

### Hébergement : comparaison
| | **A. Cloudflare Worker + D1** (recommandé) | B. Laravel Rust (ou Node) + SQLite sur un serveur à toi | C. Supabase (Postgres + Edge Functions) |
|---|---|---|---|
| Coût | 0 € jusqu'à 100 k req/jour, puis 5 $/mois | 0 € si serveur existant, sinon quelques €/mois (VPS) | 0 € (500 Mo), puis ~25 $/mois |
| Turnstile | Même compte, natif | Fonctionne (simple appel HTTP) | Fonctionne |
| Exploitation | Rien à patcher, pas de serveur | OS, mises à jour, TLS, sauvegardes, supervision : à ta charge | Projet mis en pause après ~1 semaine sans activité (offre gratuite) |
| Maturité | Stable | Laravel Rust : **bêta depuis le 01/12/2026**, stable annoncée sous 6 à 8 semaines | Stable |
| Portabilité | Bonne si logique en module pur | Totale | Moyenne (Postgres + API Supabase) |

Limites gratuites Cloudflare (vérifiées le 03/12/2026) : Workers 100 000 req/jour, 10 ms CPU/requête ; D1 5 M lignes lues et 100 000 écrites/jour, 5 Go ; KV 1 000 écritures/jour (d'où D1 plutôt que KV) ; Turnstile gratuit, 20 widgets.

**Laravel Rust** : pas sur Cloudflare Workers ; se déploie en binaire sur ton serveur ou sur Laravel Cloud (tarif à vérifier). Intéressant pour apprendre, mais 3 routes n'exploitent pas un framework complet, et une bêta en production publique ajoute du risque. Bonne fenêtre : la V2, qui arrivera après la V1, quand il sera annoncé stable.

### Coûts
- V1 : 0 € (+ domaine optionnel).
- V2 option A : 0 € tant que < 100 k req/jour (~30 à 50 k sessions/jour), puis 5 $/mois.
- V2 option B : prix du serveur.

### Exploitation
- Secrets : clé Turnstile et clé HMAC en variables secrètes (jamais dans le code de l'app).
- Sauvegarde : export SQLite quotidien (D1 : restauration à un instant donné intégrée).
- Surveillance : alerte d'usage à 80 % des quotas, journal des rejets (motif seulement, pas d'IP).
- Bouton d'arrêt : variable `ECRITURE_OUVERTE=false` → l'app retombe sur l'appel direct (V1).

### RGPD
- Pas de position, pas de compte, pas de cookie de suivi.
- IP : empreinte salée (sel tourné chaque jour), effacée sous 24 h ; finalité anti-abus (intérêt légitime).
- Jeton de session en localStorage : strictement nécessaire, pas de consentement.
- Hébergeur = sous-traitant (Cloudflare : DPA standard, transfert US encadré par le Data Privacy Framework). À citer dans la page confidentialité.
- Registre de traitement : une fiche (anti-abus, données = empreinte IP + jeton, durée 24 h / 7 j).

## Pack Docker (option retenue)

_Mise à jour du 03/12/2026 : Caddy retiré du dépôt, voir [décision 0001](../decisions/0001-hebergement.md). Le reste de cette section est l'historique._

| Conteneur | Rôle |
|---|---|
| `caddy` | Sert la PWA et les JSON statiques, TLS automatique, reverse proxy vers `api`. |
| `api` (Rust : axum + SQLite) | V1 : seulement les tâches planifiées (téléchargement QualiCharge chaque nuit, génération des JSON). V2 : ajoute les 3 routes (`/session`, `/prix`, `/carburant/:dept`). |

- **Planificateur dans le binaire** (crate `tokio-cron-scheduler` ou une simple boucle) : pas de conteneur cron à part.
- SQLite dans un volume Docker ; sauvegarde = copie quotidienne du fichier (`sqlite3 .backup`).
- Règles anti-abus dans un module Rust pur, testé à part (`cargo test`).
- Turnstile reste utilisable (simple appel HTTP).
- Option : passer le domaine derrière le proxy gratuit Cloudflare pour absorber le flood avant ton serveur.
- À ta charge : mises à jour de l'OS et des images, pare-feu, supervision.

**Code V1 livré le 03/12/2026 : `backend/`** (voir `backend/README.md`). Planificateur = simple boucle tokio (pas de crate cron). SQLite sert en V1 au journal des générations (`GET /api/sante`) ; les 4 tables V2 sont créées vides. Les 3 routes V2 existent sous `/api/…` et répondent 501. Logs Caddy : `ip_mask` /24 /48, en-têtes supprimés, `roll_interval 24h` + `roll_keep 1`.

## Format bornes.json (V1, figé le 03/12/2026)
Servi en statique : `/data/bornes.json` (même origine que la PWA, compressé gzip/zstd). Un seul fichier national ; découpe par département seulement s'il dépasse ~5 Mo.

```json
{
  "version": 1,
  "genere_le": "2026-12-03T02:30:00Z",
  "source": "QualiCharge et base nationale IRVE (data.gouv.fr, transport.data.gouv.fr), Licence Ouverte 2.0",
  "nb": 1,
  "bornes": [
    { "id": "FRTSLP12345", "nom": "Aire A6", "operateur": "Tesla",
      "lat": 48.85, "lon": 2.35, "puissance_kw": 250, "nb_pdc": 8,
      "prix_kwh": 0.57, "prix_kwh_min": 0.22,
      "frais_en_plus": true, "ttc": true, "tarif_du": "2026-11-06" }
  ]
}
```

| Champ | Sens |
|---|---|
| `id` | `id_station_itinerance` (une entrée par **station**, pas par point de charge : fichier ~10× plus petit) |
| `puissance_kw` | Puissance max des points de charge de la station |
| `nb_pdc` | Nombre de points de charge |
| `prix_kwh`, `prix_kwh_min`, `frais_en_plus`, `ttc`, `tarif_du` | **Absents** si aucun tarif publié (depuis le 04/12/2026 : stations sans prix incluses, affichées « prix inconnu ») |
| `prix_kwh` | **Toujours TTC**, €/kWh. Prix `ENERGY` le plus haut (prudent : heures pleines) |
| `prix_kwh_min` | Prix `ENERGY` le plus bas (heures creuses). Égal à `prix_kwh` si prix fixe |
| `frais_en_plus` | Composant `FLAT`, `TIME`, `PARKING_TIME` ou `CONGESTION_TIME` à prix > 0 |
| `ttc` | `true` : l'opérateur déclare le TTC (`tax_included: YES`). `false` : prix publié HT, converti ×(1 + `vat`/100), 20 % par défaut |
| `tarif_du` | Date de début du tarif appliqué (AAAA-MM-JJ) |

Règles : tarif valide aujourd'hui (`start` ≤ maintenant < `end`) ; si plusieurs, le plus récent. Stations sans coordonnées : absentes. Fichiers statiques lus dans l'ordre QualiCharge puis base IRVE consolidée ; un point de charge déjà vu est ignoré. Code : `backend/api/src/tarif.rs` et `bornes.rs`.

**Constat du 03/12/2026 (échantillon, API tabulaire data.gouv)** : ~90 % des tarifs sont au format OCPI 2.2 sans `tax_included`, avec `vat: 20` ; les valeurs (ex. 0,491667 = 0,59/1,2) confirment qu'ils sont **HT**. Seul Tesla déclare `YES`. D'où la conversion systématique.

## Ordre de mise en œuvre
1. V1 : dépôt GitHub + Pages + Action nocturne.
2. Module pur `remontee.js` (règles des couches 2 à 4) + tests, sans hébergeur.
3. V2 : adaptateur (Worker ou Laravel Rust) + D1/SQLite + Turnstile + `GET /carburant/:dept`.
4. Prix bornes saisis par les utilisateurs : nouvelle table, même module.

## Sources
- Tarifs Workers/D1/KV : https://developers.cloudflare.com/workers/platform/pricing/
- Turnstile : https://developers.cloudflare.com/turnstile/plans
- Supabase, mise en pause : https://supabase.com/kb/faqs/platform/free-project-pausing
- Laravel Rust : https://laravel.com/blog/introducing-laravel-for-rust et https://laravel.com/blog/laravel-rust-and-laravel-cloud-for-every-framework
