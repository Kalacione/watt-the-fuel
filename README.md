# Watt the Fuel

Comparateur coût **plein d'essence vs recharge électrique** (PWA « Recharge ou Plein ? »).

| Dossier | Contenu |
|---|---|
| [`app/`](app/) | PWA statique (HTML/JS, sans build). Tests : `cd app && npm test` |
| [`backend/`](backend/) | Caddy + api Rust (axum, SQLite) en Docker : génère `bornes.json` chaque nuit. Tests : `cd backend/api && cargo test` |
| [`docs/`](docs/) | Formules de calcul (source unique de `calcul.js`), conception serveur V1/V2, sources de données, recherches, notes tarifs |

## Quel script lancer

`./watt.sh` : menu numéroté qui affiche l'état (Node, Cargo, Docker, `.env`, conteneurs, santé de l'api) puis propose :
tests, PWA en local (http://localhost:8080), déploiement Docker, mise à jour (`git pull` + reconstruction),
régénération de `bornes.json` avec rapport de couverture, journaux, arrêt. Au 1er déploiement il crée `backend/.env` (domaine demandé, PWA = `app/`).

Détails : voir [`app/README.md`](app/README.md) et [`backend/README.md`](backend/README.md).

`app/js/calcul.js` est une copie de `docs/formules/calcul.js` : modifier la source puis `cd app && npm run sync`.
