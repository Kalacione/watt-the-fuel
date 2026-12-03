//! SQLite. V1 : journal des générations. Tables V2 créées d'avance (vides).

use rusqlite::{params, Connection};

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS generation (
  id INTEGER PRIMARY KEY,
  le TEXT NOT NULL,
  statut TEXT NOT NULL,          -- ok | erreur
  detail TEXT NOT NULL           -- rapport JSON ou message d'erreur
);
-- V2 (remontée des prix), voir docs/serveur/serveur-v1-v2.md
CREATE TABLE IF NOT EXISTS envoi (station TEXT, carburant TEXT, prix REAL, maj TEXT, jeton TEXT, ip24 TEXT, recu_le TEXT);
CREATE TABLE IF NOT EXISTS prix_publie (station TEXT, carburant TEXT, prix REAL, maj TEXT, dept TEXT, confirme_le TEXT, PRIMARY KEY (station, carburant));
CREATE TABLE IF NOT EXISTS banni (jeton TEXT PRIMARY KEY, jusqu_a TEXT);
CREATE TABLE IF NOT EXISTS compteur (cle TEXT, jour TEXT, nb INTEGER, PRIMARY KEY (cle, jour));
";

pub fn ouvrir(chemin: &str) -> rusqlite::Result<Connection> {
    let c = Connection::open(chemin)?;
    c.execute_batch(SCHEMA)?;
    Ok(c)
}

pub fn noter(c: &Connection, le: &str, statut: &str, detail: &str) -> rusqlite::Result<()> {
    c.execute("INSERT INTO generation (le, statut, detail) VALUES (?1, ?2, ?3)", params![le, statut, detail])?;
    Ok(())
}

/// Dernière génération : (le, statut, detail).
pub fn derniere(c: &Connection) -> Option<(String, String, String)> {
    c.query_row("SELECT le, statut, detail FROM generation ORDER BY id DESC LIMIT 1", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).ok()
}
