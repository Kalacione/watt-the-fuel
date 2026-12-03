# CLAUDE.md

Point d'entrée pour un agent. Rien n'est recopié ici : chaque règle vit dans le fichier cité.

## Avec qui tu travailles

Djé. Tutoiement, réponses brèves, en français. KISS, DRY, YAGNI : le plus petit changement qui marche, l'existant avant le maison.

## À lire avant d'écrire du code

1. [README.md](README.md) : ce qu'est Watt the fuel, l'arborescence, les commandes de dev et de test.
2. Règles communes à tous les projets (R1…) : [kalanet docs/conventions.md](https://github.com/Kalacione/kalanet/blob/main/docs/conventions.md). Sur une machine du réseau : `~/projects/kalanet/docs/conventions.md`.
3. Recettes (secret, déploiement, image, backup) : [kalanet docs/recettes](https://github.com/Kalacione/kalanet/blob/main/docs/recettes/README.md).
4. [docs/decisions/](docs/decisions/README.md) : ce qui est tranché. On ne revient pas sur une décision prise sans en ouvrir une nouvelle.
5. [docs/briques.md](docs/briques.md) : outils retenus et écartés. Ne propose pas une brique écartée sans fait nouveau.
6. Selon la tâche : [charte graphique](docs/design.md), [formules](docs/formules/README.md), [conception serveur](docs/serveur/serveur-v1-v2.md), [sources](docs/sources/).

## L'infra est dans kalanet

Ce dépôt fournit l'image de l'api et la PWA (`app/`), et dit ce que l'api attend ([backend/README.md](backend/README.md)). [kalanet](https://github.com/Kalacione/kalanet) (privé) dit **où et comment** elle tourne : [docs/deployer.md](https://github.com/Kalacione/kalanet/blob/main/docs/deployer.md).

**Ce dépôt est public** : aucun nom de machine, IP, chemin serveur, nom de réseau ou détail de l'infra ici, ni dans les commits, issues et PR. Ça reste dans kalanet.

Un besoin côté infra (route, port, variable, sonde) : tu le dis à Djé, tu ne le fais pas ici.

## Propre à ce projet

- Variables de l'api : [backend/README.md](backend/README.md). Une nouvelle variable se signale à Djé (le compose de prod est dans kalanet).
- Image : `ghcr.io/kalacione/watt-the-fuel-api:<hash du commit>`, construite par `.github/workflows/ci.yml`.
- `app/js/calcul.js` est une copie de `docs/formules/calcul.js` : on modifie la source, puis `npm run sync`.
- PWA modifiée : incrémenter `CACHE` dans `app/sw.js`, sinon les téléphones gardent l'ancienne version.

## Avant de pousser

- Les vérifications du README (« Avant de pousser ») passent.
- Travail sur une branche, puis PR. `main` reste déployable.
- Une brique ajoutée ou écartée prend sa ligne dans `docs/briques.md`.
