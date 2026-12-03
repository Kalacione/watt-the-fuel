# 0001 Hébergement de la V1

Statut : acceptée le 2026-12-03.

## Contexte

Le pack Docker d'origine (Caddy + api, déployé par `watt.sh` avec `git pull` sur le serveur) prenait les ports 80/443, gérait son propre TLS, construisait l'image sur le serveur et y laissait un clone du dépôt.

## Choix

- L'app est servie sur `wtf.kalacione.com` par un reverse proxy déjà en place, qui termine le TLS, sert la PWA et `bornes.json`, et route `/api/*` vers l'api.
- Caddy sort du dépôt.
- La CI publie l'image de l'api sur GHCR, au hash du commit de `main`. Le déploiement se fait hors de ce dépôt, sans clone ni accès GitHub sur le serveur.

## Conséquences

- Ce dépôt fournit l'image de l'api et la PWA (`app/`). Compose de prod, proxy et procédure de mise en ligne vivent dans le dépôt d'infra, privé.
- `watt.sh` ne sert plus qu'au dev local (tests, PWA en local).
