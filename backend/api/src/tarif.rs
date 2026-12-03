//! Module pur : résume un tarif OCPI (colonne `raw` de QualiCharge) en prix TTC au kWh.

use serde_json::Value;

/// TVA appliquée quand un prix HT n'indique pas son taux.
const TVA_DEFAUT: f64 = 20.0;

#[derive(Debug, Clone, PartialEq)]
pub struct Resume {
    /// Prix ENERGY TTC le plus haut (€/kWh).
    pub prix_max: f64,
    /// Prix ENERGY TTC le plus bas (€/kWh).
    pub prix_min: f64,
    /// Présence d'un composant non ENERGY à prix > 0 (forfait, temps, stationnement…).
    pub frais_en_plus: bool,
    /// true si l'opérateur déclare des prix TTC (`tax_included: YES`).
    pub ttc: bool,
}

/// Renvoie None si le tarif n'a aucun prix ENERGY > 0.
/// OCPI 2.2 (pas de `tax_included`) : `price` est HT, `vat` donne le taux.
pub fn resumer(raw: &Value) -> Option<Resume> {
    let ttc = raw["tax_included"].as_str() == Some("YES");
    let mut prix: Vec<f64> = Vec::new();
    let mut frais_en_plus = false;

    for element in raw["elements"].as_array()? {
        for c in element["price_components"].as_array().into_iter().flatten() {
            let p = c["price"].as_f64().unwrap_or(0.0);
            if p <= 0.0 {
                continue;
            }
            if c["type"].as_str() == Some("ENERGY") {
                let p = if ttc { p } else { p * (1.0 + c["vat"].as_f64().unwrap_or(TVA_DEFAUT) / 100.0) };
                prix.push(arrondi(p));
            } else {
                frais_en_plus = true;
            }
        }
    }

    let prix_max = prix.iter().cloned().fold(f64::MIN, f64::max);
    let prix_min = prix.iter().cloned().fold(f64::MAX, f64::min);
    (!prix.is_empty()).then_some(Resume { prix_max, prix_min, frais_en_plus, ttc })
}

fn arrondi(x: f64) -> f64 {
    (x * 10_000.0).round() / 10_000.0
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn ht_ocpi22_converti_en_ttc() {
        // Cas réel BMP : 0,491667 HT = 0,59 TTC
        let r = resumer(&json!({"elements":[{"price_components":[{"vat":20,"type":"ENERGY","price":0.491667}]}]})).unwrap();
        assert_eq!(r.prix_max, 0.59);
        assert!(!r.ttc && !r.frais_en_plus);
    }

    #[test]
    fn ht_sans_vat_prend_20_pourcent() {
        let r = resumer(&json!({"tax_included":"NO","elements":[{"price_components":[{"type":"ENERGY","price":0.5}]}]})).unwrap();
        assert_eq!(r.prix_max, 0.6);
    }

    #[test]
    fn ttc_declare_et_plages_horaires() {
        // Forme réelle Tesla : prix par plage + congestion
        let raw = json!({"tax_included":"YES","elements":[
            {"price_components":[{"type":"CONGESTION_TIME","price":0.0}]},
            {"price_components":[{"type":"CONGESTION_TIME","price":30.0}]},
            {"restrictions":{"start_time":"00:00:00","end_time":"08:00:00"},"price_components":[{"type":"ENERGY","price":0.22}]},
            {"restrictions":{"start_time":"08:00:00","end_time":"21:00:00"},"price_components":[{"type":"ENERGY","price":0.53}]},
            {"price_components":[{"type":"ENERGY","price":0.47}]}]});
        let r = resumer(&raw).unwrap();
        assert_eq!((r.prix_min, r.prix_max), (0.22, 0.53));
        assert!(r.ttc && r.frais_en_plus);
    }

    #[test]
    fn sans_prix_energy_ignore() {
        assert!(resumer(&json!({"elements":[{"price_components":[{"type":"FLAT","price":5.0}]}]})).is_none());
        assert!(resumer(&json!({"elements":[{"price_components":[{"type":"ENERGY","price":0.0}]}]})).is_none());
        assert!(resumer(&json!({})).is_none());
    }
}
