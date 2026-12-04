# Briques

Chaque outil retenu, écarté ou à l'étude prend une ligne. Les briques d'infra sont dans [celles de kalanet](https://github.com/Kalacione/kalanet/blob/main/docs/briques.md).

| Brique | Besoin | Statut | Raison |
|---|---|---|---|
| PWA HTML/JS sans framework ni build | L'app | Retenue (2026-12-03) | Rien à construire, servie telle quelle |
| API prix-carburants (data.economie.gouv.fr), appel direct du navigateur | Prix du litre | Retenue (2026-12-03) | CORS ouvert, aucun serveur à tenir |
| QualiCharge (data.gouv.fr) | Prix et position des bornes | Retenue (2026-12-03) | Seule source ouverte des tarifs publiés |
| Api Rust (axum, SQLite), boucle tokio | Générer `bornes.json` chaque nuit | Retenue (2026-12-03) | Un binaire, pas de conteneur cron à part ; prêt pour les routes V2 |
| Caddy dans le compose du projet | HTTPS, statique, proxy | Écartée (2026-12-03) | Un reverse proxy existe déjà côté serveur ([0001](decisions/0001-hebergement.md)) |
| `watt.sh` qui déploie (`git pull` + `compose up` sur le serveur) | Mettre en ligne | Écartée (2026-12-03) | Laissait un clone et un accès GitHub sur un serveur public. Déploiement fait hors de ce dépôt |
| Cloudflare Pages / Worker + D1 | Héberger V1 / V2 | Plan B | Écartés le 03/12/2026 pour tout garder chez soi, en Docker |
| Leaflet 1.9.4, copié dans `app/vendor/` | Carte de l'écran Autour | Retenue (2026-12-03) | Léger, libre, sans build ni CDN |
| Tuiles tile.openstreetmap.org | Fond de carte | Retenue (2026-12-03), à revoir | Gratuit et OK pour un usage perso (attribution, pas de cache hors ligne). Si l'app devient publique et fréquentée : autre fournisseur |
| Lien Google Maps (`maps/dir/?api=1`) | Bouton « Y aller » | Retenue (2026-12-03) | Ouvre l'app GPS du téléphone, Android comme iPhone, sans clé |
| Base nationale IRVE consolidée (transport.data.gouv.fr) | Positions plus précises des bornes tarifées | Retenue (2026-12-04) | Même licence et même schéma que QualiCharge. Les bornes sans tarif restent écartées : inutiles au calcul |
| OpenStreetMap `amenity=charging_station` | Positions plus fines | À l'étude (2026-12-04) | ODbL : fusionner dans `bornes.json` le passe sous ODbL (partage à l'identique). À mesurer d'abord |
| Open Charge Map | Bornes et prix manquants | Écartée (2026-12-04) | En France, surtout des imports IRVE ; clé API, licence variable selon la source |
| Chargemap | Bornes et prix manquants | Écartée (2026-12-04) | Données propriétaires (prix issus du roaming, payant) |
