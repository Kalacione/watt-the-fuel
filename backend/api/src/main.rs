//! api : tâche nocturne QualiCharge + base IRVE → bornes.json (V1), routes V2 prévues.
//!
//! Usage : `api` (serveur + planificateur) ou `api generer` (une génération, puis sortie).

mod bornes;
mod db;
mod tarif;

use axum::{http::StatusCode, routing::{get, post}, Json, Router};
use chrono::{Duration as Duree, Timelike, Utc};
use serde_json::{json, Value};
use std::{env, path::PathBuf, time::Duration};

const URL_TARIFS: &str = "https://www.data.gouv.fr/api/1/datasets/r/95b787a1-3c50-4bad-a51c-fa90ccc6661c";
const URL_STATIQUE: &str = "https://www.data.gouv.fr/api/1/datasets/r/8bb0a6e2-1016-42ba-aaee-f72f55c82e9f";
/// Base nationale IRVE consolidée et dédoublonnée (transport.data.gouv.fr) : sert à préciser les positions.
const URL_IRVE: &str = "https://transport.data.gouv.fr/resources/84013/download";

struct Config {
    dossier_data: PathBuf,
    base: String,
    url_tarifs: String,
    url_statique: String,
    url_irve: String,
    heure_utc: u32,
    port: u16,
}

fn config() -> Config {
    let v = |k: &str, d: &str| env::var(k).unwrap_or_else(|_| d.to_string());
    Config {
        dossier_data: v("DOSSIER_DATA", "/data").into(),
        base: v("BASE", "/db/api.sqlite"),
        url_tarifs: v("URL_TARIFS", URL_TARIFS),
        url_statique: v("URL_STATIQUE", URL_STATIQUE),
        url_irve: v("URL_IRVE", URL_IRVE),
        heure_utc: v("HEURE_UTC", "2").parse().unwrap_or(2),
        port: v("PORT", "8080").parse().unwrap_or(8080),
    }
}

fn log(msg: &str) {
    eprintln!("{} {msg}", Utc::now().format("%Y-%m-%dT%H:%M:%SZ"));
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let cfg = config();
    db::ouvrir(&cfg.base)?;
    if env::args().nth(1).as_deref() == Some("generer") {
        return generer(&cfg).await;
    }
    tokio::spawn(planificateur(config()));

    let app = Router::new()
        .route("/api/sante", get(sante))
        // V2 : prévues, pas implémentées (voir docs/serveur/serveur-v1-v2.md).
        .route("/api/session", post(non_implemente))
        .route("/api/prix", post(non_implemente))
        .route("/api/carburant/{dept}", get(non_implemente));
    let ecoute = tokio::net::TcpListener::bind(("0.0.0.0", cfg.port)).await?;
    log(&format!("écoute sur :{}", cfg.port));
    axum::serve(ecoute, app).await?;
    Ok(())
}

/// Génère au démarrage si bornes.json manque, puis chaque jour à HEURE_UTC:00.
async fn planificateur(cfg: Config) {
    if !cfg.dossier_data.join("bornes.json").exists() {
        let _ = generer(&cfg).await;
    }
    loop {
        let now = Utc::now();
        let mut cible = now.with_hour(cfg.heure_utc).and_then(|t| t.with_minute(0)).and_then(|t| t.with_second(0)).unwrap_or(now);
        if cible <= now {
            cible += Duree::days(1);
        }
        log(&format!("prochaine génération : {}", cible.format("%Y-%m-%dT%H:%MZ")));
        tokio::time::sleep((cible - now).to_std().unwrap_or(Duration::from_secs(3600))).await;
        let _ = generer(&cfg).await;
    }
}

/// Télécharge, joint, écrit bornes.json (écriture atomique) et note le résultat en base.
async fn generer(cfg: &Config) -> anyhow::Result<()> {
    let debut = Utc::now();
    let resultat = async {
        let client = reqwest::Client::builder().timeout(Duration::from_secs(300)).build()?;
        let tarifs = client.get(&cfg.url_tarifs).send().await?.error_for_status()?.bytes().await?;
        // Les statiques (~50 et ~110 Mo) sont lus en flux, jamais gardés entiers en mémoire.
        let statique = client.get(&cfg.url_statique).send().await?.error_for_status()?;
        // Positions : son échec n'empêche pas la génération (QualiCharge seul, comme avant).
        let irve = match client.get(&cfg.url_irve).send().await.and_then(|r| r.error_for_status()) {
            Ok(r) => Some(r),
            Err(e) => { log(&format!("base IRVE ignorée : {e:#}")); None }
        };
        log(&format!("téléchargé : tarifs {} o, statiques en flux", tarifs.len()));
        let h = tokio::runtime::Handle::current();
        let (liste, rapport) = tokio::task::spawn_blocking(move || {
            let mut statiques = vec![Flux::new(statique, h.clone())];
            statiques.extend(irve.map(|r| Flux::new(r, h)));
            bornes::generer(&tarifs[..], statiques, Utc::now())
        }).await??;
        if liste.is_empty() {
            anyhow::bail!("0 borne : fichier source vide ou format changé, ancien bornes.json gardé");
        }
        let fichier = bornes::Fichier { version: 1, genere_le: debut.format("%Y-%m-%dT%H:%M:%SZ").to_string(), source: bornes::SOURCE, nb: liste.len(), bornes: &liste };
        std::fs::create_dir_all(&cfg.dossier_data)?;
        let tmp = cfg.dossier_data.join("bornes.json.tmp");
        std::fs::write(&tmp, serde_json::to_vec(&fichier)?)?;
        std::fs::rename(&tmp, cfg.dossier_data.join("bornes.json"))?;
        Ok::<_, anyhow::Error>(serde_json::to_string_pretty(&rapport)?)
    }
    .await;

    let base = db::ouvrir(&cfg.base)?;
    let le = debut.to_rfc3339();
    match &resultat {
        Ok(rapport) => {
            log(&format!("bornes.json généré\n{rapport}"));
            db::noter(&base, &le, "ok", rapport)?;
        }
        Err(e) => {
            log(&format!("ERREUR génération : {e:#}"));
            db::noter(&base, &le, "erreur", &format!("{e:#}"))?;
        }
    }
    resultat.map(|_| ())
}

/// Corps HTTP lu morceau par morceau comme un `Read` (à utiliser hors du runtime, dans `spawn_blocking`).
struct Flux {
    rep: reqwest::Response,
    h: tokio::runtime::Handle,
    morceau: Vec<u8>,
    pos: usize,
}

impl Flux {
    fn new(rep: reqwest::Response, h: tokio::runtime::Handle) -> Self {
        Flux { rep, h, morceau: Vec::new(), pos: 0 }
    }
}

impl std::io::Read for Flux {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        while self.pos == self.morceau.len() {
            match self.h.block_on(self.rep.chunk()).map_err(std::io::Error::other)? {
                Some(m) => (self.morceau, self.pos) = (m.to_vec(), 0),
                None => return Ok(0),
            }
        }
        let n = buf.len().min(self.morceau.len() - self.pos);
        buf[..n].copy_from_slice(&self.morceau[self.pos..self.pos + n]);
        self.pos += n;
        Ok(n)
    }
}

async fn sante() -> Json<Value> {
    let derniere = db::ouvrir(&config().base).ok().and_then(|c| db::derniere(&c));
    Json(match derniere {
        Some((le, statut, detail)) => json!({ "ok": true, "derniere_generation": { "le": le, "statut": statut,
            "detail": serde_json::from_str::<Value>(&detail).unwrap_or(Value::String(detail)) } }),
        None => json!({ "ok": true, "derniere_generation": null }),
    })
}

async fn non_implemente() -> (StatusCode, Json<Value>) {
    (StatusCode::NOT_IMPLEMENTED, Json(json!({ "erreur": "V2, pas encore disponible" })))
}
