//! Fichiers statiques (QualiCharge, puis base IRVE consolidée) × tarifs QualiCharge → bornes.json.
//! Une entrée par station, avec ou sans prix connu.
//! Sans réseau ni disque : testable avec des CSV en mémoire.

use crate::tarif::{resumer, Resume};
use chrono::{DateTime, FixedOffset, NaiveDate, Utc};
use serde::Serialize;
use serde_json::Value;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::io::Read;

pub const SOURCE: &str = "QualiCharge et base nationale IRVE (data.gouv.fr, transport.data.gouv.fr), Licence Ouverte 2.0";

#[derive(Serialize, Debug, PartialEq)]
pub struct Borne {
    pub id: String,
    pub nom: String,
    pub operateur: String,
    pub lat: f64,
    pub lon: f64,
    pub puissance_kw: f64,
    pub nb_pdc: u32,
    /// Prix absents (champs omis) quand aucun tarif n'est publié pour la station.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub prix_kwh: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub prix_kwh_min: Option<f64>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub frais_en_plus: bool,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub ttc: bool,
    #[serde(skip_serializing_if = "String::is_empty")]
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
    pub pdc_doublons: usize, // déjà vu dans un fichier précédent, ou sans identifiant
    pub pdc_sans_coordonnees: usize,
    pub stations: usize,
    pub stations_avec_prix: usize,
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

/// `statiques` : lus dans l'ordre, un point de charge déjà vu (même `id_pdc_itinerance`) est ignoré.
pub fn generer<R: Read>(tarifs_csv: impl Read, statiques: Vec<R>, maintenant: DateTime<Utc>) -> anyhow::Result<(Vec<Borne>, Rapport)> {
    let mut rapport = Rapport::default();
    let par_pdc = lire_tarifs(tarifs_csv, maintenant, &mut rapport)?;
    rapport.pdc_tarifes = par_pdc.len();

    // Agrégation par station (BTreeMap : sortie stable).
    let mut stations: BTreeMap<String, Borne> = BTreeMap::new();
    let mut vus: HashSet<String> = HashSet::new();
    for statique_csv in statiques {
        lire_statique(statique_csv, &par_pdc, &mut vus, &mut stations, &mut rapport)?;
    }

    let bornes: Vec<Borne> = stations.into_values().collect();
    rapport.stations = bornes.len();
    rapport.stations_avec_prix = bornes.iter().filter(|b| b.prix_kwh.is_some()).count();
    Ok((bornes, rapport))
}

fn lire_statique(
    csv_in: impl Read, par_pdc: &HashMap<String, Tarif>, vus: &mut HashSet<String>,
    stations: &mut BTreeMap<String, Borne>, rapport: &mut Rapport,
) -> anyhow::Result<()> {
    let mut rdr = csv::ReaderBuilder::new().flexible(true).from_reader(csv_in);
    let h = rdr.headers()?.clone();
    let col = |nom: &str| h.iter().position(|c| c.trim() == nom).ok_or_else(|| anyhow::anyhow!("colonne absente : {nom}"));
    let (c_pdc, c_sta, c_nom, c_op, c_xy, c_p) = (
        col("id_pdc_itinerance")?, col("id_station_itinerance")?, col("nom_station")?,
        col("nom_operateur")?, col("coordonneesXY")?, col("puissance_nominale")?,
    );

    for ligne in rdr.records() {
        let Ok(l) = ligne else { continue };
        let champ = |i: usize| l.get(i).unwrap_or("").trim();
        let id_pdc = champ(c_pdc);
        if id_pdc.is_empty() || !vus.insert(id_pdc.to_string()) {
            rapport.pdc_doublons += 1;
            continue;
        }
        let puissance: f64 = champ(c_p).parse().unwrap_or(0.0);
        rapport.pdc_statique += 1;
        if puissance >= 50.0 {
            rapport.pdc_statique_50kw_et_plus += 1;
        }
        let Some((lon, lat)) = coordonnees(champ(c_xy)) else {
            rapport.pdc_sans_coordonnees += 1;
            continue;
        };
        let t = par_pdc.get(id_pdc);
        if t.is_some() {
            rapport.pdc_tarifes_trouves += 1;
            if puissance >= 50.0 {
                rapport.pdc_tarifes_50kw_et_plus += 1;
            }
        }
        let station = match champ(c_sta) { "" => id_pdc, s => s }.to_string();
        let pdc = Pdc { station, nom: champ(c_nom).to_string(), operateur: champ(c_op).to_string(), lon, lat, puissance };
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

fn fusionner(stations: &mut BTreeMap<String, Borne>, p: Pdc, t: Option<&Tarif>) {
    let b = stations.entry(p.station.clone()).or_insert_with(|| Borne {
        id: p.station, nom: p.nom, operateur: p.operateur, lat: p.lat, lon: p.lon,
        puissance_kw: 0.0, nb_pdc: 0, prix_kwh: None, prix_kwh_min: None,
        frais_en_plus: false, ttc: false, tarif_du: String::new(),
    });
    b.nb_pdc += 1;
    b.puissance_kw = b.puissance_kw.max(p.puissance);
    if let Some(t) = t {
        let r = &t.resume;
        b.ttc = r.ttc && (b.ttc || b.prix_kwh.is_none()); // vrai si tous les tarifs sont déclarés TTC
        b.prix_kwh = Some(b.prix_kwh.map_or(r.prix_max, |x| x.max(r.prix_max)));
        b.prix_kwh_min = Some(b.prix_kwh_min.map_or(r.prix_min, |x| x.min(r.prix_min)));
        b.frais_en_plus |= r.frais_en_plus;
        let tarif_du = t.debut.map(|d| d.date_naive().to_string()).unwrap_or_default();
        if tarif_du > b.tarif_du {
            b.tarif_du = tarif_du;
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

    // Base consolidée : reprend FRA1 (doublon), ajoute une station sans tarif, colonnes en plus et dans le désordre.
    const IRVE: &str = r#"id_pdc_itinerance,coordonneesXY,nom_station,id_station_itinerance,nom_operateur,puissance_nominale,autre
FRA1,"[9.0, 9.0]",Doublon,FRSA,Tesla,150,x
FRE1,"[4.8, 45.7]",Mairie E,FRSE,Ville,22,x
FRE2,"4.8,45.7",Mairie E,FRSE,Ville,7,x
FRF1,"[0, 0]",Coordonnées nulles,FRSF,Ville,22,x
"#;

    fn maintenant() -> DateTime<Utc> {
        "2026-12-03T12:00:00Z".parse().unwrap()
    }

    #[test]
    fn jointure_par_station() {
        let (b, r) = generer(TARIFS.as_bytes(), vec![STATIQUE.as_bytes()], maintenant()).unwrap();
        assert_eq!(b.len(), 3); // FRSD gardée, sans prix
        let a = &b[0];
        assert_eq!((a.id.as_str(), a.nb_pdc, a.puissance_kw), ("FRSA", 2, 250.0));
        assert_eq!((a.prix_kwh_min, a.prix_kwh, a.ttc), (Some(0.22), Some(0.53), true));
        assert_eq!(a.tarif_du, "2026-11-06"); // date dans le fuseau publié
        let s = &b[1];
        assert_eq!((s.prix_kwh, s.ttc, s.frais_en_plus), (Some(0.6), false, true));
        assert_eq!((b[2].id.as_str(), b[2].prix_kwh), ("FRSD", None));
        assert_eq!(r.tarifs_lus, 4);
        assert_eq!(r.tarifs_valides, 3); // le tarif expiré est écarté
        assert_eq!(r.pdc_statique, 5);
        assert_eq!(r.pdc_tarifes_trouves, 3);
        assert_eq!(r.pdc_sans_coordonnees, 1); // FRC1
        assert_eq!((r.stations, r.stations_avec_prix), (3, 2));
    }

    #[test]
    fn base_consolidee_en_complement() {
        let (b, r) = generer(TARIFS.as_bytes(), vec![STATIQUE.as_bytes(), IRVE.as_bytes()], maintenant()).unwrap();
        assert_eq!(r.pdc_doublons, 1);
        assert_eq!(b.iter().find(|x| x.id == "FRSA").unwrap().lat, 48.85); // le premier fichier gagne
        let e = b.iter().find(|x| x.id == "FRSE").unwrap();
        assert_eq!((e.nb_pdc, e.puissance_kw, e.lat, e.prix_kwh), (2, 22.0, 45.7, None));
        assert!(b.iter().all(|x| x.id != "FRSF"));
        assert_eq!((r.stations, r.stations_avec_prix), (4, 2));
    }

    #[test]
    fn json_sans_prix_compact() {
        let (b, _) = generer(TARIFS.as_bytes(), vec![STATIQUE.as_bytes()], maintenant()).unwrap();
        let j = serde_json::to_string(&b[2]).unwrap();
        assert!(!j.contains("prix") && !j.contains("ttc") && !j.contains("tarif_du"), "{j}");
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
