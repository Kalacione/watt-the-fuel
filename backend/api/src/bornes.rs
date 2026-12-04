//! Jointure tarifs QualiCharge × fichiers statiques → bornes.json (une entrée par station tarifée).
//! Fichiers statiques : QualiCharge, puis la base IRVE consolidée, qui complète les coordonnées
//! manquantes et remplace celles d'une station quand les siennes sont plus précises.
//! Sans réseau ni disque : testable avec des CSV en mémoire.

use crate::tarif::{resumer, Resume};
use chrono::{DateTime, FixedOffset, NaiveDate, Utc};
use serde::Serialize;
use serde_json::Value;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::io::Read;

pub const SOURCE: &str = "QualiCharge (data.gouv.fr), Licence Ouverte 2.0";

#[derive(Serialize, Debug, PartialEq)]
pub struct Borne {
    pub id: String,
    pub nom: String,
    pub operateur: String,
    pub lat: f64,
    pub lon: f64,
    pub puissance_kw: f64,
    pub nb_pdc: u32,
    pub prix_kwh: f64,
    pub prix_kwh_min: f64,
    pub frais_en_plus: bool,
    pub ttc: bool,
    pub tarif_du: String,
}

#[derive(Serialize)]
pub struct Fichier<'a> {
    pub version: u32,
    pub genere_le: String,
    pub source: &'a str,
    pub nb: usize,
    pub bornes: &'a [Borne],
}

/// Chiffres de couverture, imprimés et gardés en base à chaque génération.
#[derive(Serialize, Debug, Default)]
pub struct Rapport {
    pub tarifs_lus: usize,
    pub tarifs_valides: usize,
    pub tarifs_sans_prix_kwh: usize,
    pub tarifs_ttc_declares: usize,
    pub tarifs_ht_convertis: usize,
    pub pdc_tarifes: usize,
    pub pdc_statique: usize,
    pub pdc_statique_50kw_et_plus: usize,
    pub pdc_tarifes_trouves: usize,
    pub pdc_tarifes_50kw_et_plus: usize,
    pub stations: usize,
    pub positions_precisees: usize,
    pub erreur_complement: Option<String>,
}

struct Tarif {
    resume: Resume,
    debut: Option<DateTime<FixedOffset>>,
}

struct Pdc {
    station: String,
    nom: String,
    operateur: String,
    lon: f64,
    lat: f64,
    puissance: f64,
}

/// Position la plus précise vue pour une station : (décimales, lon, lat).
type Positions = HashMap<String, (usize, f64, f64)>;

/// `statiques` : lus dans l'ordre, en flux ; un point de charge déjà retenu est ignoré ensuite.
/// Le premier est obligatoire ; une erreur de lecture sur les suivants garde ce qui a été lu.
pub fn generer<R: Read>(tarifs_csv: impl Read, statiques: Vec<R>, maintenant: DateTime<Utc>) -> anyhow::Result<(Vec<Borne>, Rapport)> {
    let mut rapport = Rapport::default();
    let par_pdc = lire_tarifs(tarifs_csv, maintenant, &mut rapport)?;
    rapport.pdc_tarifes = par_pdc.len();

    // Agrégation par station (BTreeMap : sortie stable).
    let mut stations: BTreeMap<String, Borne> = BTreeMap::new();
    let mut retenus: HashSet<String> = HashSet::new();
    let mut positions: Positions = HashMap::new();
    for (i, statique_csv) in statiques.into_iter().enumerate() {
        let lu = lire_statique(statique_csv, i == 0, &par_pdc, &mut retenus, &mut positions, &mut stations, &mut rapport);
        match lu {
            Err(e) if i > 0 => rapport.erreur_complement = Some(format!("{e:#}")),
            r => r?,
        }
    }

    for b in stations.values_mut() {
        if let Some(&(_, lon, lat)) = positions.get(&b.id) {
            if (lon, lat) != (b.lon, b.lat) {
                (b.lon, b.lat) = (lon, lat);
                rapport.positions_precisees += 1;
            }
        }
    }
    let bornes: Vec<Borne> = stations.into_values().collect();
    rapport.stations = bornes.len();
    Ok((bornes, rapport))
}

fn lire_statique(
    csv_in: impl Read, premier: bool, par_pdc: &HashMap<String, Tarif>, retenus: &mut HashSet<String>,
    positions: &mut Positions, stations: &mut BTreeMap<String, Borne>, rapport: &mut Rapport,
) -> anyhow::Result<()> {
    let mut rdr = csv::ReaderBuilder::new().flexible(true).from_reader(csv_in);
    let h = rdr.headers()?.clone();
    let col = |nom: &str| h.iter().position(|c| c.trim() == nom).ok_or_else(|| anyhow::anyhow!("colonne absente : {nom}"));
    let (c_pdc, c_sta, c_nom, c_op, c_xy, c_p) = (
        col("id_pdc_itinerance")?, col("id_station_itinerance")?, col("nom_station")?,
        col("nom_operateur")?, col("coordonneesXY")?, col("puissance_nominale")?,
    );

    for ligne in rdr.records() {
        let l = match ligne {
            Ok(l) => l,
            Err(e) if e.is_io_error() => return Err(e.into()), // téléchargement coupé
            Err(_) => continue,                                 // ligne mal formée
        };
        let champ = |i: usize| l.get(i).unwrap_or("").trim();
        let (id_pdc, station) = (champ(c_pdc), champ(c_sta));
        let puissance: f64 = champ(c_p).parse().unwrap_or(0.0);
        if premier {
            rapport.pdc_statique += 1;
            if puissance >= 50.0 {
                rapport.pdc_statique_50kw_et_plus += 1;
            }
        }
        let xy = champ(c_xy);
        let Some((lon, lat)) = coordonnees(xy) else { continue };
        // Toutes les lignes votent pour la position de leur station, tarifées ou non.
        let dec = decimales(xy);
        if positions.get(station).is_none_or(|p| dec > p.0) {
            positions.insert(station.to_string(), (dec, lon, lat));
        }
        let Some(t) = par_pdc.get(id_pdc) else { continue };
        if !retenus.insert(id_pdc.to_string()) {
            continue;
        }
        rapport.pdc_tarifes_trouves += 1;
        if puissance >= 50.0 {
            rapport.pdc_tarifes_50kw_et_plus += 1;
        }
        let pdc = Pdc { station: station.to_string(), nom: champ(c_nom).to_string(), operateur: champ(c_op).to_string(), lon, lat, puissance };
        fusionner(stations, pdc, t);
    }
    Ok(())
}

fn lire_tarifs(csv_in: impl Read, maintenant: DateTime<Utc>, rapport: &mut Rapport) -> anyhow::Result<HashMap<String, Tarif>> {
    let mut rdr = csv::Reader::from_reader(csv_in);
    let h = rdr.headers()?.clone();
    let col = |nom: &str| h.iter().position(|c| c == nom).ok_or_else(|| anyhow::anyhow!("colonne absente : {nom}"));
    let (c_raw, c_start, c_end, c_ids) = (col("raw")?, col("start")?, col("end")?, col("id_pdc_itinerance")?);

    let mut par_pdc: HashMap<String, Tarif> = HashMap::new();
    for ligne in rdr.records() {
        let l = ligne?;
        rapport.tarifs_lus += 1;
        let debut = date(&l[c_start]);
        let fin = date(&l[c_end]);
        if debut.is_some_and(|d| d > maintenant) || fin.is_some_and(|f| f <= maintenant) {
            continue;
        }
        rapport.tarifs_valides += 1;
        let raw: Value = serde_json::from_str(&l[c_raw]).unwrap_or(Value::Null);
        let Some(resume) = resumer(&raw) else {
            rapport.tarifs_sans_prix_kwh += 1;
            continue;
        };
        if resume.ttc { rapport.tarifs_ttc_declares += 1 } else { rapport.tarifs_ht_convertis += 1 }
        let ids: Vec<String> = serde_json::from_str(&l[c_ids]).unwrap_or_default();
        for id in ids {
            // Plusieurs tarifs pour un point : le plus récent gagne.
            let garder = par_pdc.get(&id).is_none_or(|t| debut > t.debut);
            if garder {
                par_pdc.insert(id, Tarif { resume: resume.clone(), debut });
            }
        }
    }
    Ok(par_pdc)
}

fn fusionner(stations: &mut BTreeMap<String, Borne>, p: Pdc, t: &Tarif) {
    let r = &t.resume;
    let tarif_du = t.debut.map(|d| d.date_naive().to_string()).unwrap_or_default();
    match stations.get_mut(&p.station) {
        Some(b) => {
            b.nb_pdc += 1;
            b.puissance_kw = b.puissance_kw.max(p.puissance);
            b.prix_kwh = b.prix_kwh.max(r.prix_max);
            b.prix_kwh_min = b.prix_kwh_min.min(r.prix_min);
            b.frais_en_plus |= r.frais_en_plus;
            b.ttc &= r.ttc;
            if tarif_du > b.tarif_du {
                b.tarif_du = tarif_du;
            }
        }
        None => {
            stations.insert(p.station.clone(), Borne {
                id: p.station, nom: p.nom, operateur: p.operateur, lat: p.lat, lon: p.lon,
                puissance_kw: p.puissance, nb_pdc: 1, prix_kwh: r.prix_max, prix_kwh_min: r.prix_min,
                frais_en_plus: r.frais_en_plus, ttc: r.ttc, tarif_du,
            });
        }
    }
}

/// `coordonneesXY` = "[lon, lat]" (crochets facultatifs). Rejette (0, 0) et les valeurs hors bornes.
fn coordonnees(s: &str) -> Option<(f64, f64)> {
    let mut v = s.trim().trim_start_matches('[').trim_end_matches(']').split(',').map(|x| x.trim().parse::<f64>());
    let (lon, lat) = (v.next()?.ok()?, v.next()?.ok()?);
    let valide = v.next().is_none() && lon.abs() <= 180.0 && lat.abs() <= 90.0 && (lon, lat) != (0.0, 0.0);
    valide.then_some((lon, lat))
}

/// Précision d'une position : décimales de la moins précise des deux valeurs (2 ≈ 1 km, 5 ≈ 1 m).
fn decimales(s: &str) -> usize {
    s.trim_matches(|c| c == '[' || c == ']' || c == ' ')
        .split(',')
        .map(|x| x.trim().split_once('.').map_or(0, |(_, d)| d.trim_end_matches('0').len()))
        .min()
        .unwrap_or(0)
}

/// Accepte ISO 8601 (« T » ou espace, fuseau « +01:00 » ou « +01 »), ou une date seule.
fn date(s: &str) -> Option<DateTime<FixedOffset>> {
    let s = s.trim();
    if s.is_empty() {
        return None;
    }
    if let Ok(d) = DateTime::parse_from_rfc3339(&s.replace(' ', "T")) {
        return Some(d);
    }
    for f in ["%Y-%m-%d %H:%M:%S%.f%#z", "%Y-%m-%dT%H:%M:%S%.f%#z"] {
        if let Ok(d) = DateTime::parse_from_str(s, f) {
            return Some(d);
        }
    }
    let jour = NaiveDate::parse_from_str(s.get(..10)?, "%Y-%m-%d").ok()?;
    Some(jour.and_hms_opt(0, 0, 0)?.and_utc().fixed_offset())
}

#[cfg(test)]
mod tests {
    use super::*;

    const TARIFS: &str = r#"raw,start,end,id_pdc_itinerance
"{""tax_included"":""YES"",""elements"":[{""price_components"":[{""type"":""ENERGY"",""price"":0.22}]},{""price_components"":[{""type"":""ENERGY"",""price"":0.53}]}]}",2026-11-06T00:00:00+01:00,,"[""FRA1"",""FRA2""]"
"{""elements"":[{""price_components"":[{""vat"":20,""type"":""ENERGY"",""price"":0.5},{""type"":""FLAT"",""price"":1}]}]}",2026-01-01 00:00:00+01,,"[""FRB1""]"
"{""elements"":[{""price_components"":[{""type"":""ENERGY"",""price"":9}]}]}",2025-01-01T00:00:00Z,2025-06-01T00:00:00Z,"[""FRB1""]"
"{""elements"":[{""price_components"":[{""type"":""ENERGY"",""price"":0.3}]}]}",2026-02-01T00:00:00Z,,"[""FRC1""]"
"#;

    const STATIQUE: &str = r#"nom_operateur,id_station_itinerance,nom_station,coordonneesXY,id_pdc_itinerance,puissance_nominale
Tesla,FRSA,Aire A,"[2.35, 48.85]",FRA1,150
Tesla,FRSA,Aire A,"[2.35, 48.85]",FRA2,250
Autre,FRSB,Parking B,"[1.0, 47.0]",FRB1,22
Autre,FRSC,Sans coord,,FRC1,50
Autre,FRSD,Sans tarif,"[1.0, 47.0]",FRD1,50
"#;

    fn maintenant() -> DateTime<Utc> {
        "2026-12-03T12:00:00Z".parse().unwrap()
    }

    #[test]
    fn jointure_par_station() {
        let (b, r) = generer(TARIFS.as_bytes(), vec![STATIQUE.as_bytes()], maintenant()).unwrap();
        assert_eq!(b.len(), 2);
        let a = &b[0];
        assert_eq!((a.id.as_str(), a.nb_pdc, a.puissance_kw), ("FRSA", 2, 250.0));
        assert_eq!((a.prix_kwh_min, a.prix_kwh, a.ttc), (0.22, 0.53, true));
        assert_eq!(a.tarif_du, "2026-11-06"); // date dans le fuseau publié
        let s = &b[1];
        assert_eq!((s.prix_kwh, s.ttc, s.frais_en_plus), (0.6, false, true));
        assert_eq!(r.tarifs_lus, 4);
        assert_eq!(r.tarifs_valides, 3); // le tarif expiré est écarté
        assert_eq!(r.pdc_statique, 5);
        assert_eq!(r.pdc_tarifes_trouves, 3); // FRC1 sans coordonnées
    }

    // Base consolidée : position plus fine pour FRSA, coordonnées pour FRC1, station non tarifée ignorée.
    const IRVE: &str = r#"id_pdc_itinerance,coordonneesXY,nom_station,id_station_itinerance,nom_operateur,puissance_nominale,autre
FRA1,"[2.351234, 48.856789]",Aire A,FRSA,Tesla,150,x
FRB1,"[2, 46]",Parking B,FRSB,Autre,22,x
FRC1,"[3.5, 46.5]",Avec coord,FRSC,Autre,50,x
FRE1,"[4.8, 45.7]",Sans tarif,FRSE,Ville,22,x
"#;

    #[test]
    fn base_consolidee_precise_les_positions() {
        let (b, r) = generer(TARIFS.as_bytes(), vec![STATIQUE.as_bytes(), IRVE.as_bytes()], maintenant()).unwrap();
        assert_eq!(b.len(), 3); // FRSC gagne des coordonnées, FRSE reste absente (pas de prix)
        assert_eq!((b[0].lon, b[0].lat, b[0].nb_pdc), (2.351234, 48.856789, 2)); // plus précis, pas compté deux fois
        assert_eq!((b[1].lon, b[1].lat), (1.0, 47.0)); // même précision : la première source garde la main
        assert_eq!((b[2].id.as_str(), b[2].lon), ("FRSC", 3.5));
        assert_eq!((r.positions_precisees, r.pdc_statique), (1, 5));
    }

    /// Simule un téléchargement coupé : rend `contenu`, puis une erreur d'entrée-sortie.
    struct Coupe<'a>(&'a [u8]);
    impl Read for Coupe<'_> {
        fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
            if self.0.is_empty() {
                return Err(std::io::Error::other("coupure"));
            }
            let n = self.0.read(buf)?;
            Ok(n)
        }
    }

    #[test]
    fn complement_coupe_garde_le_reste() {
        let statiques: Vec<Box<dyn Read>> = vec![Box::new(STATIQUE.as_bytes()), Box::new(Coupe(IRVE.as_bytes()))];
        let (b, r) = generer(TARIFS.as_bytes(), statiques, maintenant()).unwrap();
        assert_eq!(b.len(), 3);
        assert!(r.erreur_complement.is_some());
        let statiques: Vec<Box<dyn Read>> = vec![Box::new(Coupe(STATIQUE.as_bytes()))];
        assert!(generer(TARIFS.as_bytes(), statiques, maintenant()).is_err()); // QualiCharge coupé : échec
    }

    #[test]
    fn coordonnees_et_decimales() {
        assert_eq!(coordonnees("[2.35, 48.85]"), Some((2.35, 48.85)));
        assert_eq!(coordonnees("2.35,48.85"), Some((2.35, 48.85)));
        assert_eq!(coordonnees("[0, 0]"), None);
        assert_eq!(coordonnees("[2.35]"), None);
        assert_eq!(decimales("[2.351234, 48.85]"), 2);
        assert_eq!(decimales("[2.3500, 48.8]"), 1);
        assert_eq!(decimales("[2, 48]"), 0);
    }

    #[test]
    fn dates_formats() {
        assert!(date("2026-11-06T00:00:00+01:00").is_some());
        assert!(date("2026-11-06 00:00:00+01").is_some());
        assert!(date("2026-11-06 00:00:00.123+01:00").is_some());
        assert!(date("2026-11-06").is_some());
        assert!(date("").is_none());
    }
}
