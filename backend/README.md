# api Rust (V1)

```
backend/api/
├── Dockerfile       image ghcr.io/kalacione/watt-the-fuel-api:<hash>, construite par la CI
└── src/
    ├── tarif.rs     module pur : tarif OCPI → prix TTC €/kWh
    ├── bornes.rs    module pur : tarifs × statique → bornes.json
    ├── db.rs        SQLite : journal des générations (+ tables V2 vides)
    └── main.rs      planificateur, téléchargement, routes
```

Le compose de prod et la conf du serveur web vivent hors de ce dépôt. Ce que l'api attend : les variables ci-dessous, un dossier `DOSSIER_DATA` servi en statique sous `/data/`, et `/api/*` routé vers son port.

## Ce que fait l'api

- **V1** : au démarrage si `bornes.json` manque, puis chaque nuit à `HEURE_UTC`, télécharge `qualicharge-irve-tarifs`, `qualicharge-irve-statique` (data.gouv.fr) et la base IRVE consolidée (transport.data.gouv.fr, pour préciser les positions : ignorée si indisponible), et écrit `bornes.json` dans `DOSSIER_DATA` (format : `docs/serveur/serveur-v1-v2.md`, section « Format bornes.json »). En cas d'échec ou de 0 borne, l'ancien fichier est gardé ; le résultat est noté en base.
- `GET /api/sante` : dernière génération (date, statut, rapport). Sert de sonde.
- **V2** (prévu) : `POST /api/session`, `POST /api/prix`, `GET /api/carburant/{dept}` répondent 501.
- `api generer` : génère tout de suite et affiche le rapport de couverture (en prod : `docker compose exec api api generer`).

**Mémoire** : les fichiers statiques sont lus en flux. Mesuré le 04/12/2026 sur des CSV synthétiques de taille réelle (tarifs 4,7 Mo, statique 47 Mo, IRVE 106 Mo, 180 000 lignes) : pic à ~55 Mo pour `api generer`.

## Réglages (variables d'environnement)

`HEURE_UTC` (2), `URL_TARIFS`, `URL_STATIQUE`, `URL_IRVE` (liens stables data.gouv « latest »), `DOSSIER_DATA` (/data), `BASE` (/db/api.sqlite), `PORT` (8080).

## Tests

`cd api && cargo test`, ou `./watt.sh` option 1 (via Docker si `cargo` manque).
