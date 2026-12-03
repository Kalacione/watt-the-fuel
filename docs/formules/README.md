# Formules de rentabilité : borne vs essence vs maison

Fichiers : `calcul.js` (module pur, 0 dépendance), `calcul.test.js` (tests `node --test`, valeurs du dossier §4), `package.json`.
Lancer les tests : `npm test` (Node ≥ 18). Résultat : 14/14 OK. Les tests §4 gardent les chiffres du dossier (0,1940 €) car ils vérifient les formules, pas les tarifs.

## 1. Vérification du dossier (§3-4)

Tous les calculs du §4 sont justes (recalculés et repris dans les tests) :
coûts aux 100 km, seuils F3 (0,933 / 0,757 / 0,636 €/kWh), F4 (2,04 et 1,39 €/L), écart hiver −0,30 €, été −30 %, mix F7 = 0,306 €/kWh.

Points critiques :

1. **Comparaison hiver biaisée** : le VE passe à 22 kWh en hiver, mais le thermique reste à 7 L (moyenne annuelle). Un thermique consomme aussi plus l'hiver. → `ct` a maintenant une valeur été et hiver (7 / 7 par défaut, faute de chiffre sourcé). À régler quand on aura une source.
2. **Le prix à la borne n'est pas toujours au kWh** (frais de session, facturation à la minute, frais de stationnement). → `prixEffectif(total €, kWh)` ramène un ticket en €/kWh réel. C'est ce chiffre qu'il faut comparer au seuil.
3. **Pertes** : gardées à 0 par défaut (paramètre `pertes`), conforme au §8.
4. **F6 annuel** : avec deux saisons, l'économie annuelle doit être calculée par saison (km d'hiver × écart hiver + km d'été × écart été). La formule reste F6, appelée deux fois.
5. **Arrondis** : 18,5 × 0,65 = 12,025 → l'affichage peut donner 12,02 ou 12,03 selon l'arrondi flottant. Le module renvoie des nombres bruts, l'arrondi se fait à l'affichage.

## 2. Règle de saison

Hiver = **novembre à mars** (5 mois), été = avril à octobre. Basée sur le mois du téléphone, avec un bouton pour forcer la saison. Évolution possible : basculer selon la température locale (API météo).

## 3. Modèle de décision

`comparer({ ce, ct, pt, prixBorne, prixMaison?, saison?, pertes?, gainMin? })` renvoie les coûts aux 100 km (essence, borne, maison), les seuils, `gain`, `ratioMaison` et un verdict.

**Indicateur 1 : verdict vs essence** (`gain` = part économisée par rapport à l'essence, `gainMin` réglable, 20 % par défaut)

| Verdict | Condition | Affichage |
|---|---|---|
| `rentable` | économie ≥ 20 % | vert |
| `marginal` | moins cher que l'essence, mais < 20 % | orange |
| `pas_rentable` | plus cher que l'essence | rouge |

**Indicateur 2 : étalon maison** : `ratioMaison = prixBorne / prixMaison`. Exemple : 0,65 € contre 0,2001 € (Base) → « ×3,25 le prix maison », ou ×4,1 contre 0,1589 € (heures creuses). Il montre la marge du revendeur sans parler d'arnaque.

Exemples (essence à 7 L et 2 €/L, tarif Bleu au 01/08/2026 : Base 0,2001 €, HC 0,1589 €) :

| Cas | Gain vs essence | Verdict | Étalon Base | Étalon HC |
|---|---|---|---|---|
| Hiver, 0,65 € | −2 % | rouge | ×3,25 | ×4,1 |
| Été, 0,80 € | 14 % | orange | ×4,0 | ×5,0 |
| Été, 0,65 € | 30 % | vert | ×3,25 | ×4,1 |

Le module n'a aucun prix en dur : le prix maison vient de `tarifs-domicile.json` (voir notes/tarif-electricite-domicile.md), à mettre à jour en février et en août. Prochain changement : 1er février 2027.

Conseil « rentre recharger chez toi » : il faut l'autonomie restante et la distance au domicile. Hors périmètre pour l'instant, à ajouter quand le fil design aura tranché les saisies.

## 4. Carburant au choix (SP95 ou gazole)

Le module ne connaît aucun carburant : il reçoit `pt` (prix du litre) et `ct` (conso). Le choix se fait dans la config de l'app, qui passe le prix du bon carburant (`sp95_prix` ou `gazole_prix` du flux v2). Un diesel consomme moins qu'une essence, donc **la conso est liée au véhicule, pas au carburant** :

```js
vehiculesThermiques: [
  { nom: 'Essence', carburant: 'sp95',   ct: { ete: 7, hiver: 7 } },
  { nom: 'Diesel',  carburant: 'gazole', ct: { ete: 7, hiver: 7 } }, // conso à saisir
]
```

L'app appelle `comparer()` une fois par véhicule (cas des foyers à 2 voitures). Aucune conso diesel par défaut n'est sourcée : c'est à l'utilisateur de la saisir.

## 5. Question ouverte

- Les 5 % de marge pour la zone orange te vont ?
