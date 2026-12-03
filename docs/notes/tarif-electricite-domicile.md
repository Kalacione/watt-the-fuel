# Recharge à domicile : prix du kWh

> Note du 3 décembre 2026. France métropolitaine continentale, tarif Bleu résidentiel, 6 kVA, TTC.

## 1. Tarif Bleu en vigueur depuis le 1er août 2026 [vérifié dans le CSV de la CRE]

| Option | Plage | €/kWh TTC | Avant (fév.–juil. 2026) |
|---|---|---|---|
| Base | 24 h/24 | **0,2001** | 0,1940 |
| HP/HC | Heures pleines | 0,2142 | 0,2065 |
| HP/HC | Heures creuses | **0,1589** | 0,1579 |
| Tempo bleu | HC / HP | 0,1356 / 0,1654 | |
| Tempo blanc | HC / HP | 0,1536 / 0,1921 | |
| Tempo rouge | HC / HP | 0,1615 / **0,7295** | |

- Ton chiffre d'environ 0,19 € correspond à l'ancien tarif Base. Il est désormais de **0,2001 €**.
- Les prix Tempo viennent de Selectra et Kelwatt, et ne sont pas recoupés dans le CSV de la CRE.
- **Prochain changement : 1er février 2027.** La CRE a annoncé une hausse probable, sans chiffre pour l'instant (rattrapage du mécanisme de capacité, accise en baisse). Il faudra mettre la valeur à jour à cette date.
- Ce que ça change pour le comparateur : en heures creuses, 100 km coûtent **2,38 €** à 15 kWh et **3,50 €** à 22 kWh, contre 9,75 € et 14,30 € à la borne à 0,65 €.

## 2. Open data CRE [vérifié]

- Page : https://www.cre.fr/documents/open-data/historique-des-tarifs-reglementes-de-vente-delectricite-pour-les-consommateurs-residentiels.html (mise à jour du 26/08/2026)
- Fichiers CSV, un par option :
  - `https://www.cre.fr/fileadmin/Documents/Open_data/Marches_de_detail/Option_Base.csv`
  - `.../Option_HPHC.csv`, `.../Option_Tempo.csv`, `.../Notice.txt`
- Format : séparateur `;`, décimales avec une virgule, dates au format `JJ/MM/AAAA`. Une `DATE_FIN` vide signifie que le tarif est en vigueur.
  - Base : `DATE_DEBUT;DATE_FIN;P_SOUSCRITE;PART_FIXE_HT;PART_FIXE_TTC;PART_VARIABLE_HT;PART_VARIABLE_TTC`
  - HP/HC : `…;PART_VARIABLE_HC_HT;PART_VARIABLE_HC_TTC;PART_VARIABLE_HP_HT;PART_VARIABLE_HP_TTC`
- Ligne à lire : `P_SOUSCRITE = 6` (ou la puissance de l'utilisateur) avec `DATE_FIN` vide.
- Limites :
  - Aucune licence n'est indiquée (« © CRE, tous droits réservés » en bas de page). Le jeu est aussi publié sur data.gouv.fr ; licence à confirmer avant de redistribuer les données.
  - Les fichiers sont mis à jour seulement deux fois par an.

## 3. Variations géographiques

- **Métropole continentale, réseau Enedis ou entreprise locale de distribution (ELD)** : le tarif Bleu est le même partout. Le principe de péréquation tarifaire impose un prix national.
- **Corse et Outre-mer (ZNI)** : le prix hors taxes est le même qu'en métropole (notice CRE), mais les taxes diffèrent. EDF SEI publie ses propres grilles par territoire, par exemple pour la Corse : https://corse.edf.fr/sites/sei_corse/files/2026-04/bleu_residentiel_corse.pdf
- **Conclusion** : la géolocalisation n'apporte **rien** pour la recharge à domicile en métropole. On peut l'ignorer en V1.

## 4. Offres de marché (hors tarif réglementé)

- Il n'existe **aucune source officielle ouverte** des prix des fournisseurs alternatifs. Le comparateur du Médiateur (energie-info.fr) n'a pas d'API publique.
- **API Open DPE** (signalée par Djé) : https://open-dpe.fr/API-prix-electricite/ [testée le 03/12/2026]
  - Liste des offres : `https://open-dpe.fr/api/v1/electricity.php` → 79 offres (EDF, TotalEnergies, Engie, Octopus, Enercoop, Alterna, ilek…). Ekwateur n'y figure pas.
  - Une offre précise : `?tarif=EDF_bleu`. La réponse JSON contient `date_tarif`, `date_extraction` et `options`. Chaque option (`base`, `HC/HP`, Tempo) donne `prix_kWh` et `abonnement.puissance_kVA`.
  - Gratuite et sans clé. Mise à jour chaque mois. Les quotas ne sont pas indiqués.
  - **Point faible** : les grilles PDF sont converties en JSON par un modèle de langage. Sur l'offre `EDF_bleu`, les prix HC, HP et Tempo correspondent à ceux de la CRE, mais **le prix Base est faux** (0,1985 € au lieu de 0,2001 €). Les unités et le TTC ne sont pas précisés. L'abonnement ressemble à un prix en €/jour. Aucune licence n'est indiquée pour les données, et le service est maintenu par un projet tiers.
  - **Usage conseillé** : liste des offres de marché pour pré-remplir le champ, avec la mention « à vérifier sur ta facture ». Ne pas s'en servir comme référence pour le tarif Bleu.

## 5. Recommandation pour l'app (KISS)

1. **Valeur par défaut (comparaison publique) : tarif Bleu Base TTC, soit 0,2001 €/kWh** (choix de Djé : une valeur moyenne, ni la plus basse ni la plus haute).
   - Pourquoi Base : c'est le prix moyen « tout compris » officiel, valable 24 h/24, et il ne dépend d'aucune plage horaire. Il se situe entre HC (0,1589 €) et HP (0,2142 €), et la source est unique : le CSV de la CRE.
   - Alternatives écartées :
     - moyenne pondérée HP/HC : il faudrait inventer une répartition des heures, que rien ne source ;
     - moyenne des offres Open DPE : les données sont extraites par IA, avec au moins une erreur constatée, et le panel des offres n'est pas représentatif.
2. **Profil « Domicile » personnalisable** : une liste déroulante Base / Heures creuses / Tempo / Personnalisé, pour l'usage privé de chacun.
3. **Personnalisé** : un champ où l'utilisateur saisit le prix de son contrat. La valeur est gardée en local (localStorage). En V2, ajouter « Choisir mon offre » qui pré-remplit ce champ à partir d'Open DPE, en passant par le cache JSON côté serveur et jamais par un appel direct depuis le navigateur.
4. Les tarifs Bleu sont stockés dans **un petit fichier JSON statique** (`tarifs-domicile.json`) qui contient la date d'effet et la source. On le met à jour à la main en février et en août. Pas d'appel à la CRE au démarrage.
5. Plus tard, si besoin : un script qui génère ce JSON à partir du CSV de la CRE ; la puissance souscrite ; le calendrier Tempo du jour (couleur publiée par RTE) ; la part de recharge à domicile et à la borne (formule F7).
6. L'app affiche toujours le prix utilisé avec sa date, par exemple « 0,1589 €/kWh, tarif Bleu HC au 01/08/2026 ».

## Sources

- CSV de la CRE, options Base et HP/HC (consultés le 03/12/2026) : voir le §2
- Communiqué de la CRE du 16/07/2026, hausse de 2,5 % au 1er août : https://www.cre.fr/fileadmin/Documents/Communiques_de_presse/2026/260716_CP_TRVE_Aout_2026.pdf
- Délibération CRE n° 2026-147 : https://www.cre.fr/fileadmin/Documents/Deliberations/2026/260715_2026-147_TRVE.pdf
- Prix Tempo : https://selectra.info/energie/actualites/marche/nouveaux-prix-electricite-tarif-bleu-1er-aout-2026 et https://www.kelwatt.fr/actu/tarif-edf-reglemente-1er-aout-2026
- API Open DPE : https://open-dpe.fr/API-prix-electricite/
- Hausse de février 2027 : https://selectra.info/energie/actualites/marche/electricite-hausse-fevrier-2027-deja-programmee-cre
