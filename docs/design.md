# Charte graphique

Source de vérité des couleurs : les variables CSS en tête de [`app/style.css`](../app/style.css). Ce fichier les explique, il ne les remplace pas : une couleur qui change se change d'abord là.

## Logo

Une pompe dont le corps forme le « ! », et un tuyau qui finit en prise électrique. Le nom s'écrit **Watt the fuel !**, la pompe faisant office de « ! ».

| Fond sombre | Fond clair |
|---|---|
| <img src="logo/logo-texte-sombre.png" alt="Watt the fuel !, fond sombre" width="300"> | <img src="logo/logo-texte-clair.png" alt="Watt the fuel !, fond clair" width="300"> |
| <img src="logo/logo.svg" alt="Pompe, fond sombre" width="64"> | <img src="logo/logo-clair.svg" alt="Pompe, fond clair" width="64"> |

| Fichier | Usage |
|---|---|
| [`logo/logo-texte-sombre.svg`](logo/logo-texte-sombre.svg) / [`.png`](logo/logo-texte-sombre.png) | Nom + pompe, fond sombre |
| [`logo/logo-texte-clair.svg`](logo/logo-texte-clair.svg) / [`.png`](logo/logo-texte-clair.png) | Nom + pompe, fond clair (README) |
| [`logo/logo.svg`](logo/logo.svg) | Pompe seule, « ! » couleur encre (fond sombre) |
| [`logo/logo-clair.svg`](logo/logo-clair.svg) | Pompe seule, « ! » blanc (fond clair) |
| [`logo/logo-1024.png`](logo/logo-1024.png) | Grand format, fond transparent |

Le PNG fige la police ; le SVG prend celle du système (Space Grotesk si installée).

Logo avec le nom : le « ! » de la pompe a la hauteur du W, et son point est posé sur la ligne de base du texte (socle et prise dépassent dessous). Pas de soulignement. Même règle pour le titre de l'appli (`.titre-app`).

### Icônes de l'appli (`app/`)

| Fichier | Usage |
|---|---|
| `icon.svg` | Favicon des navigateurs récents, icône du manifeste |
| `favicon.ico` | Favicon 16, 32 et 48 px |
| `icon-192.png`, `icon-512.png` | Icône du manifeste (écran d'accueil) |
| `icon-maskable-512.png` | Android, masque rond : la pompe tient dans la zone sûre (cercle de 80 %) |
| `apple-touch-icon.png` | iPhone (180 px, carré : iOS arrondit lui-même) |
| `logo.svg` | Pompe du titre de l'appli |

Règles : la pompe est centrée à l'œil (un peu à droite du centre géométrique, car la masse est à gauche) ; jamais de contour, d'ombre ni de dégradé.

## Couleurs

### Marque

| | Hex | Rôle |
|---|---|---|
| Turquoise | `#14B8A6` | Pompe du logo |
| Ambre | `#E8B04B` | Tuyau et prise du logo |
| Encre | `#12171C` | Texte, bandeau, fond des icônes |

### Interface (`--…` dans `app/style.css`)

| Variable | Hex | Rôle |
|---|---|---|
| `--fond` | `#F3F4F1` | Fond de page |
| `--encre` | `#12171C` | Texte principal, bandeau du haut |
| `--gris` | `#59636B` | Texte secondaire |
| `--gris2` | `#B9C2C9` | Texte secondaire sur fond sombre |
| `--bord` | `#C3C9CD` | Bordures de champs |
| `--accent` | `#0E7C74` | Liens, boutons, onglet actif |

### Verdict

Toujours une couleur **et** un mot (Rentable, Limite, Pas rentable) : la couleur seule ne suffit pas (daltonisme).

| Verdict | Texte | Fond | Jauge |
|---|---|---|---|
| Rentable | `--vert` `#17703F` | `--vert-f` `#E8F4EC` | `#4FA872` |
| Limite | `--orange` `#9A5200` | `--orange-f` `#FCF1E3` | `#E0A040` |
| Pas rentable | `--rouge` `#A8261D` | `--rouge-f` `#FBEAE8` | `#D9645A` |

## Typographie

| Usage | Police | Taille |
|---|---|---|
| Chiffres clés, titres | Space Grotesk (repli Inter, police système) | 17 à 34 px, gras |
| Texte | Inter (repli police système) | 15 px ; 12 px pour le secondaire |

Les prix utilisent des chiffres à chasse fixe (`font-variant-numeric: tabular-nums`) pour s'aligner en colonne. Format français : virgule décimale, espace avant €.

## Composants

- **Pastille de prix** (liste Verdict) : prix en gros dans un cartouche coloré de largeur fixe, verdict en couleur centré dessous.
- **Coût aux 100 km** (liste Autour, cartes du haut) : le chiffre que l'on compare ; unités toujours écrites (€/L, €/kWh, /100 km).
- **Cartes** : fond blanc, rayon 16 px, ombre légère. Bandeau du haut : fond encre, rayon 24 px en bas.
- **Onglets du bas** : icône au trait (2 px, couleur du texte) au-dessus du libellé ; onglet actif en turquoise foncé, icône posée sur une pilule `#DDF1EE`.
- **Liste déroulante** : pilule blanche bordée, chevron maison à droite, libellés d'un mot.
- **Cibles tactiles** : 44 px minimum.
