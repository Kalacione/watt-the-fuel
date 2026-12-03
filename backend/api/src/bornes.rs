//! Jointure tarifs QualiCharge × fichier statique → bornes.json (une entrée par station).
//! Sans réseau ni disque : testable avec des CSV en mémoire.

use crate::tarif::{resumer, Resume};
use chrono::{DateTime, FixedOffset, NaiveDate, Utc};
use serde::Serialize;
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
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

pub fn generer(tarifs_csv: impl Read, statique_csv: impl Read, maintenant: DateTime<Utc>) -> anyhow::Result<(Vec<Borne>, Rapport)> {
    let mut rapport = Rapport::default();
    let par_pdc = lire_tarifs(tarifs_csv, maintenant, &mut rapport)?;
    rapport.pdc_tarifes = par_pdc.len();

    // Agrégation par station (BTreeMap : sortie stable).
    let mut stations: BTreeMap<String, Borne> = BTreeMap::new();
    let mut rdr = csv::Reader::from_reader(statique_csv);
    let h = rdr.headers()?.clone();
    let col = |nom: &str| h.iter().position(|c| c == nom).ok_or_else(|| anyhow::anyhow!("colonne absente : {nom}"));
    let (c_pdc, c_sta, c_nom, c_op, c_xy, c_p) = (
        col("id_pdc_itinerance")?, col("id_station_itinerance")?, col("nom_station")?,
        col("nom_operateur")?, col("coordonneesXY")?, col("puissance_nominale")?,
    );

    for ligne in rdr.records() {
        let l = ligne?;
        let puissance: f64 = l[c_p].trim().parse().unwrap_or(0.0);
        rapport.pdc_statique += 1;
        if puissance >= 50.0 {
            rapport.pdc_statique_50kw_et_plus += 1;
        }
        let Some(t) = par_pdc.get(&l[c_pdc]) else { continue };
        let Some((lon, lat)) = coordonnees(&l[c_xy]) else { continue };
        rapport.pdc_tarifes_trouves += 1;
        if puissance >= 50.0 {
            rapport.pdc_tarifes_50kw_et_plus += 1;
        }
        let pdc = Pdc { station: l[c_sta].to_string(), nom: l[c_nom].to_string(), operateur: l[c_op].to_string(), lon, lat, puissance };
        fusionner(&mut stations, pdc, t);
    }

    let bornes: Vec<Borne> = stations.into_values().collect();
    rapport.stations = bornes.len();
    Ok((bornes, rapport))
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

/// `coordonneesXY` = "[lon, lat]".
fn coordonnees(s: &str) -> Option<(f64, f64)> {
    let v: Vec<f64> = serde_json::from_str(s.trim()).ok()?;
    (v.len() == 2).then(|| (v[0], v[1]))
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
        let (b, r) = generer(TARIFS.as_bytes(), STATIQUE.as_bytes(), maintenant()).unwrap();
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

    #[test]
    fn dates_formats() {
        assert!(date("2026-11-06T00:00:00+01:00").is_some());
        assert!(date("2026-11-06 00:00:00+01").is_some());
        assert!(date("2026-11-06 00:00:00.123+01:00").is_some());
        assert!(date("2026-11-06").is_some());
        assert!(date("").is_none());
    }
}
