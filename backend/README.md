# Back V1 : Caddy + api Rust (Docker)

```
backend/
├── docker-compose.yml   caddy + api
├── Caddyfile            PWA, /data/*.json, /api/* → api, logs IP tronquées 24 h
├── .env.example         DOMAINE, DOSSIER_PWA, HEURE_UTC
├── pwa/                 PWA construite (page provisoire)
└── api/                 Rust (axum + SQLite)
    └── src/
        ├── tarif.rs     module pur : tarif OCPI → prix TTC €/kWh
        ├── bornes.rs    module pur : tarifs × statique → bornes.json
        ├── db.rs        SQLite : journal des générations (+ tables V2 vides)
        └── main.rs      planificateur, téléchargement, routes
```

## Lancer
```sh
cp .env.example .env      # mettre ton domaine (DNS A/AAAA vers le serveur)
docker compose up -d --build
docker compose logs -f api   # 1re génération au démarrage (~1 min), puis chaque nuit
```
Ports 80 et 443 ouverts. Caddy obtient le certificat HTTPS tout seul.

## Commandes utiles
| But | Commande |
|---|---|
| Régénérer maintenant + rapport de couverture | `docker compose exec api api generer` |
| État de la dernière génération | `curl https://$DOMAINE/api/sante` |
| Tests | `cd api && cargo test` |
| Mettre à jour les images | `docker compose pull && docker compose up -d --build` |

## Ce que fait l'api
- **V1** : chaque nuit à `HEURE_UTC`, télécharge `qualicharge-irve-tarifs` et `qualicharge-irve-statique` (data.gouv.fr), écrit `/data/bornes.json` (format : `docs/serveur/serveur-v1-v2.md`, section « Format bornes.json »). En cas d'échec ou de 0 borne, l'ancien fichier est gardé ; le résultat est noté en base.
- **V2** (prévu) : `POST /api/session`, `POST /api/prix`, `GET /api/carburant/{dept}` répondent 501 pour l'instant.

## Réglages (variables d'environnement de `api`)
`HEURE_UTC` (2), `URL_TARIFS`, `URL_STATIQUE` (liens stables data.gouv « latest »), `DOSSIER_DATA` (/data), `BASE` (/db/api.sqlite), `PORT` (8080).

## Journaux
`logs/acces.log` : IP en /24 (IPv4) et /48 (IPv6), en-têtes retirés, fichier tourné toutes les 24 h, 1 seul ancien gardé.
