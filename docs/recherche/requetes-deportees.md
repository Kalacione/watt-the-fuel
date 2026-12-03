# Requêtes déportées / cache partagé alimenté par les clients : étude

_Note du 03/12/2026. Pas de code applicatif._

## Verdict
**Ne pas faire de cache partagé alimenté par les clients.** L'architecture prévue est déjà déportée et le risque de blacklist est quasi nul.
Si un jour il faut soulager l'API ou contourner un CORS bloquant : la tâche planifiée publie aussi l'export du flux carburant en statique.

## Le modèle actuel est déjà « déporté »
- Prix carburant : appel direct depuis le navigateur de chaque utilisateur. Pas de serveur à nous, donc rien à blacklister côté projet.
- Quota Opendatasoft anonyme : compté **par IP** et fixé par le portail (ordre de grandeur : quelques milliers d'appels/jour, chiffre exact non vérifié). Un utilisateur fait quelques appels par jour : il n'atteindra jamais son quota.
- Prix bornes : 1 téléchargement/nuit par GitHub Actions d'un fichier data.gouv. Usage prévu par le producteur.
- Licence Etalab 2.0 : réutilisation et rediffusion libres, avec mention de la source.

## Ce que coûterait le cache partagé
| Coût | Détail |
|---|---|
| Serveur + base | Il faut un endpoint d'écriture : fin du « statique sans serveur ». |
| Empoisonnement | N'importe qui peut envoyer un faux prix. Les réponses de l'API ne sont pas signées : impossible de prouver qu'un résultat vient de la source. Parade = re-vérifier côté serveur, donc refaire les requêtes qu'on voulait éviter. |
| RGPD | Position + IP reçues par notre serveur = donnée personnelle : mention d'information, registre, durée de conservation, sécurité. |
| Fraîcheur | Flux mis à jour toutes les 10 min ; un cache 24 h donne des prix moins frais que l'appel direct. |
| Couverture | Zones peu fréquentées jamais en cache, donc appels directs de toute façon. |
| Licence | OK (Etalab 2.0), seul point sans problème. |

## Alternatives, du plus simple au plus lourd
1. **Cache local** (localStorage, ~30-60 min) : moins d'appels, mode hors-ligne. Déjà dans le plan de secours.
2. **Export statique du flux carburant** par la même tâche GitHub Actions (toutes les heures par ex.), champs utiles seulement, éventuellement découpé par département ; l'app filtre par rayon localement. Zéro appel API par utilisateur, aucune position envoyée nulle part. À n'activer que si CORS bloque ou si l'API devient instable.
3. Cache partagé crowdsourcé : à écarter.

## Déclencheurs pour passer de 1 à 2
- ~~Le test CORS échoue.~~ CORS confirmé le 03/12/2026 : appel direct depuis le navigateur OK.
- Erreurs 429 ou disponibilité médiocre observées en usage réel.

---

# Conception retenue (03/12/2026) : remontée des prix par les utilisateurs

_Décision de Djé : on le fait, cible = version publique. L'étude ci-dessus reste comme référence des risques._

## Principe
1. L'app lit d'abord le **cache partagé** (fichiers statiques par département, sur CDN).
2. Si la zone manque ou date de plus de X h (ex. 6 h pour le carburant) : l'app appelle l'API officielle directement (CORS confirmé le 03/12/2026), affiche le résultat, puis **le renvoie** au serveur.
3. Le serveur valide, compte les confirmations, et republie les fichiers statiques.

Lecture = statique (aucune charge serveur). Écriture = un seul petit endpoint.

## Pourquoi pas un « hash partagé »
Tout secret embarqué dans une web app est lisible (F12 → source). Un attaquant le récupère en 1 minute et signe ce qu'il veut. Ça ne protège de rien.

## Protection qui tient la route (4 couches simples)
| Couche | Contre quoi | Comment |
|---|---|---|
| 1. Jeton anti-bot | Scripts, flood | Cloudflare Turnstile (gratuit, invisible, sans cookie pub) : l'app obtient un jeton, le serveur le vérifie. Ensuite le serveur délivre un **jeton de session signé** (HMAC côté serveur, durée 24 h) utilisé pour les envois suivants. Le secret reste sur le serveur. |
| 2. Limites | Flood par un vrai client | Max N envois/jour par jeton et par IP ; payload limité (≤ 100 stations, schéma strict). |
| 3. Plausibilité | Valeurs absurdes | Prix entre 0,80 et 3,50 €/L ; `_maj` ni dans le futur ni > 7 jours ; `id` station connu (liste de référence publiée par la tâche nocturne) ; écart à la médiane du département < 30 %. |
| 4. Confirmation + contrôle par sondage | Faux prix plausibles | Une valeur (station, carburant, prix, `_maj`) n'est publiée qu'après **2 envois identiques** de clients différents (jetons et IP /24 différents). En plus, le serveur **revérifie lui-même** auprès de l'API : 1 envoi sur 50 au hasard + tout envoi qui contredit une valeur déjà confirmée. Un mensonge détecté → jeton banni, ses envois non confirmés supprimés. |

La couche 4 est la vraie ancre : elle utilise la source officielle, à très faible dose (quelques dizaines d'appels/jour côté serveur, aucun risque de blacklist).

## Données envoyées (RGPD minimal)
- **Pas de position de l'utilisateur** : seulement les enregistrements de stations (données publiques déjà dans la réponse API).
- IP : utilisée pour la limite de débit, gardée sous forme hachée avec sel tournant quotidien, effacée sous 24 h.
- Pas de compte. Une mention dans la page « confidentialité » suffit (intérêt légitime : anti-abus).

## Stack conseillée (KISS)
- Endpoint d'écriture : Cloudflare Worker + D1 (SQLite) ou KV, offre gratuite. Ou une petite fonction sur ton serveur, même logique.
- Publication : le Worker régénère `carburant/<dept>.json` à chaque confirmation, ou une tâche toutes les 15 min.
- Pas de changement pour les bornes de base : bornes.json nocturne reste tel quel.

## Bornes
QualiCharge est déjà téléchargé en entier chaque nuit : rien à déporter. Le seul apport des utilisateurs serait des **prix saisis à la main** pour les bornes absentes (surtout AC). Même pipeline, mais la couche 4 n'a pas de source à interroger : il faut 3 confirmations concordantes et une expiration à 30 jours. À faire dans un second temps.

## Ordre de mise en œuvre
1. v1 perso : appel direct + cache local (déjà prévu).
2. v2 publique : lecture du cache statique + endpoint d'envoi avec couches 1 à 3.
3. Couche 4 (confirmations + sondage) dès l'ouverture publique.
4. Prix bornes saisis par les utilisateurs.
