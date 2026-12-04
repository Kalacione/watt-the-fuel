// app.js — colle l'interface aux modules. Aucune logique de calcul ici.

import { CARBURANTS, charger, sauver, exporter, importer, prixMaison } from './reglages.js';
import { positionGps, positionCodePostal, nomCommune, distanceKm } from './geo.js';
import { prixLocal } from './carburants.js';
import { chargerOfficielles, fusionner, autour, aReverifier, nouvelleSaisie, cleSaisie } from './bornes.js';
import { vueVerdict, fr } from './verdict.js';
import { saison as saisonDuJour } from './calcul.js';
import { dessinerCarte, redimensionner, montrer, lienItineraire } from './carte.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const dateCourte = (iso) => { if (!iso) return '?'; const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }); };
const heure = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

const etat = {
  r: charger(),
  tarifs: { date_effet: '2026-08-01', options: [{ id: 'base', nom: 'Bleu Base', prix: 0.2001 }] },
  officielles: { bornes: [] },
  carbus: {},           // résultat de prixLocal() par carburant
  carbu: null,          // celui de la voiture active
  carbuErreur: null,
  choix: null,          // { prix, source } : prix tapé pour une borne absente
  ouverte: null,        // id de la borne dépliée sur Verdict
  focus: null,          // id de la borne à montrer sur la carte
  tri: 'distance', filtre: 'bornes', // Autour : 'bornes' | 'tout' | 'essence'
};
const r = () => etat.r;
const enregistrer = () => sauver(etat.r);
const vehicule = () => r().vehicules[r().actif];

// ---------- Données ----------

function prixCarbu() {
  const c = vehicule().carburant;
  if (etat.carbu?.prix != null) return { prix: etat.carbu.prix, auto: true };
  const m = r().prixCarbuManuel[c];
  return m > 0 ? { prix: m, auto: false } : null;
}

function bornesAutour(tri = 'distance') {
  if (!r().position) return [];
  return autour(fusionner(etat.officielles.bornes, r().mesPrix), r().position, r().rayon, tri);
}

function contexte() {
  const v = vehicule(), pc = prixCarbu(), pm = prixMaison(r(), etat.tarifs);
  return { v, pc, pm, nomCarbu: CARBURANTS[v.carburant] || v.carburant };
}

async function localiser() {
  try {
    // Code postal saisi : il prime sur le GPS (imprécis sur PC, localisé par l'IP).
    if (r().cp) { if (!r().position || r().position.source === 'gps') r().position = await positionCodePostal(r().cp); }
    else {
      const p = await positionGps();
      const avant = r().position;
      p.nom = avant?.source === 'gps' && distanceKm(avant, p) < 1 ? avant.nom : await nomCommune(p);
      r().position = p;
    }
    enregistrer(); afficherPosition();
  } catch {
    if (!r().position) etat.carbuErreur = 'Position inconnue : active la géolocalisation ou saisis ton code postal dans Réglages.';
  }
}

async function majCarbu() {
  etat.carbus = {};
  if (!r().position) { await localiser(); }
  if (r().position) {
    // Un appel par carburant des voitures déclarées (cache 1 h), pour afficher chaque prix local.
    const carbus = [...new Set(r().vehicules.map((v) => v.carburant))];
    const res = await Promise.allSettled(carbus.map((c) => prixLocal(c, r().position, r().rayon)));
    carbus.forEach((c, i) => { if (res[i].status === 'fulfilled') etat.carbus[c] = res[i].value; });
  }
  choisirVehicule(r().actif);
}

/** Change la voiture de référence active, sans rappeler l'API. */
function choisirVehicule(i) {
  r().actif = i; enregistrer();
  etat.carbu = etat.carbus[vehicule().carburant] || null;
  etat.carbuErreur = !r().position ? etat.carbuErreur
    : !etat.carbu ? 'Prix carburant indisponible (réseau ou API).'
    : etat.carbu.prix == null ? `Aucune station avec un prix récent dans ${r().rayon} km : élargis le rayon.` : null;
  toutAfficher();
}

// ---------- Écran Verdict ----------

function afficherVerdict() {
  const { v, pc, pm, nomCarbu } = contexte();
  const s = r().saison === 'auto' ? saisonDuJour() : r().saison;
  $('#saison-chip').textContent = `${s === 'hiver' ? 'Hiver' : 'Été'} · ${fr(r().ce[s], 0)} kWh`;

  // Badge pour passer à la voiture suivante (SP95 ↔ gazole…)
  const n = r().vehicules.length, suivante = r().vehicules[(r().actif + 1) % n];
  const nomV = (x) => (r().vehicules.filter((y) => y.carburant === x.carburant).length > 1 ? x.nom : CARBURANTS[x.carburant]);
  const badge = $('#autre-carbu');
  badge.hidden = n < 2;
  badge.textContent = `⇄ ${nomV(suivante)}`;
  badge.setAttribute('aria-label', `Comparer avec ${nomV(suivante)}`);

  $('#rayon').value = r().rayon;
  $('#rayon-val').textContent = `${r().rayon} km`;
  $('#carbu-nom').textContent = nomV(v);
  $('#cout-maison').textContent = `${fr(r().ce[s] * pm.prix)} €`;
  $('#info-maison').textContent = `${pm.libelle.replace(/ au .*/, '')} · ${fr(pm.prix, 4)} €/kWh`;
  $('#info-carbu').textContent = pc ? `${fr(pc.prix, 3)} €/L · ${fr(v.ct, 1).replace(',0', '')} L/100 km` : '';

  // Alertes (position, API)
  const alerte = $('#alerte');
  const msg = etat.carbuErreur && !pc ? `${etat.carbuErreur} Saisis un prix de secours dans Réglages.` : etat.carbuErreur;
  alerte.hidden = !msg; alerte.textContent = msg || '';

  if (!pc) {
    $('#seuil').textContent = '–'; $('#seuil-detail').textContent = `Prix du ${nomCarbu} inconnu`;
    $('#cout-carbu').textContent = '–'; $('#carte-verdict').hidden = true;
    afficherBornesProches();
    return;
  }

  const vue = vueVerdict({ ce: r().ce, ct: v.ct, pt: pc.prix, prixBorne: etat.choix?.prix, prixMaison: pm.prix,
    saison: r().saison, gainMin: r().gainMin, nomCarbu });
  $('#seuil').textContent = fr(vue.seuilVert);
  const c = etat.carbu;
  const origine = !pc.auto ? 'prix saisi'
    : `${c.nb} station${c.nb > 1 ? 's' : ''}, ${c.horsLigne ? 'hors ligne, ' + dateCourte(c.lu_le) + ' ' : ''}${heure(c.lu_le)}`;
  $('#seuil-detail').textContent = `${Math.round(r().gainMin * 100)} % moins cher que le ${nomCarbu} · ${origine}`;
  $('#cout-carbu').textContent = `${fr(vue.coutCarbu)} €`;

  afficherBornesProches();
  const el = $('#carte-verdict'), vd = vue.verdict && { ...vue.verdict, coutCarbu: vue.coutCarbu, coutMaison: vue.coutMaison };
  el.hidden = !vd;
  if (!vd) return;
  el.className = `verdict ${vd.code}`;
  el.innerHTML = htmlVerdict(vd, etat.choix.source) +
    '<button type="button" class="lien" id="memoriser">Mémoriser ce prix pour cette borne</button>';
}

const LIBELLE = { rentable: 'Rentable', marginal: 'Limite', pas_rentable: 'Pas rentable' };

/** Verdict d'une borne au prix donné (null si prix carburant ou borne inconnu). */
function verdictBorne(prix) {
  const { v, pc, pm, nomCarbu } = contexte();
  if (!pc || !(prix > 0)) return null;
  const vue = vueVerdict({ ce: r().ce, ct: v.ct, pt: pc.prix, prixBorne: prix, prixMaison: pm.prix,
    saison: r().saison, gainMin: r().gainMin, nomCarbu });
  return { ...vue.verdict, coutCarbu: vue.coutCarbu, coutMaison: vue.coutMaison };
}

/** Détail d'un verdict : titre, texte, coûts aux 100 km, jauge ×N maison. */
function htmlVerdict(vd, source) {
  const { nomCarbu, pm } = contexte(), j = vd.jauge;
  return `
    <span class="tag"><span class="ico" aria-hidden="true">${vd.icone}</span>${vd.tag}</span>
    <span class="titre">${esc(vd.titre)}</span>
    <span class="detail">${esc(vd.detail)}</span>
    <div class="cout-ici"><b>${fr(vd.coutBorne)} €</b> les 100 km ici <span class="etiq">· ${esc(source)}</span></div>
    ${j ? `<div class="ligne"><span class="petit">Prix de cette borne comparé à ta maison</span><span class="mult">×${fr(j.mult)}</span></div>
    <div class="jauge" role="img" aria-label="La borne coûte ${fr(j.mult)} fois le prix maison">
      <i class="z1" style="width:${j.wVert}%"></i><i class="z2" style="width:${j.wOrange}%"></i><i class="z3"></i>
      <span class="curseur" style="left:${j.curseur}%"></span></div>
    <span class="petit">Rentable sous ${fr(j.multVert * pm.prix)} €/kWh (×${fr(j.multVert, 1)} le prix maison). Au-dessus de ${fr(j.multEq * pm.prix)} €/kWh (×${fr(j.multEq, 1)}), le ${esc(nomCarbu)} revient moins cher.</span>` : ''}`;
}

const sourceBorne = (b) => (b.origine === 'officiel' ? `officiel, tarif du ${dateCourte(b.date)}` : `saisi par toi le ${dateCourte(b.date)}`);
const MAX_LISTE = 20;

function afficherBornesProches() {
  majTri();
  const ul = $('#bornes-proches');
  if (!r().position) { ul.innerHTML = '<li class="vide">Position inconnue.</li>'; $('#nb-bornes').textContent = ''; return; }
  const toutes = bornesAutour(etat.tri).filter((b) => b.prix > 0);
  $('#nb-bornes').textContent = toutes.length ? `(${toutes.length})` : '';
  ul.innerHTML = toutes.length ? toutes.slice(0, MAX_LISTE).map((b) => {
    const vd = verdictBorne(b.prix), ouverte = etat.ouverte === b.id;
    return `<li class="borne ${ouverte ? 'ouverte' : ''}" id="borne-${esc(b.id)}">
      <button type="button" class="borne-tete" data-id="${esc(b.id)}" aria-expanded="${ouverte}">
        <div><span class="nom">${esc(b.nom)}</span>
          <span class="petit">${fr(b.distance, 1)} km · ${b.origine === 'officiel' ? 'officiel' : 'saisi'}${b.frais_en_plus ? ' · + frais' : ''}${aReverifier(b.date) ? ' · à revérifier' : ''}</span></div>
        <span class="pastille ${vd?.code || ''}"><b class="badge ${vd?.code || ''}">${fr(b.prix)} €</b><span>${vd ? LIBELLE[vd.code] : ''}</span></span>
      </button>
      ${ouverte && vd ? `<div class="verdict ${vd.code}">${htmlVerdict(vd, sourceBorne(b))}
        <div class="deux"><a class="bouton-sec" href="#autour" data-carte="${esc(b.id)}">Voir sur la carte</a>
        <a class="bouton" href="${lienItineraire(b)}" target="_blank" rel="noopener">Y aller</a></div></div>` : ''}
    </li>`;
  }).join('') + (toutes.length > MAX_LISTE ? `<li class="vide">+ ${toutes.length - MAX_LISTE} autres : réduis le rayon ou passe par Autour.</li>` : '')
    : '<li class="vide">Aucune borne avec un prix connu dans ce rayon.</li>';
}

/** Ouvre une borne sur l'écran Verdict (depuis la liste, la carte ou Autour). */
function ouvrirBorne(id, aller = false) {
  etat.ouverte = etat.ouverte === id && !aller ? null : id;
  afficherBornesProches();
  if (aller) { location.hash = '#verdict'; }
  requestAnimationFrame(() => document.getElementById(`borne-${id}`)?.scrollIntoView({ block: 'nearest' }));
}

function majTri() {
  for (const b of document.querySelectorAll('.tri button')) b.setAttribute('aria-checked', b.dataset.tri === etat.tri);
}

// ---------- Écran Autour ----------

/** Coût aux 100 km en gros, à droite d'une ligne de la liste Autour. */
const coutDroite = (c100, code) => (c100 == null ? '<span class="badge">prix ?</span>'
  : `<span class="cout-droite ${code}"><b>${fr(c100)} €</b><span>/100 km</span></span>`);

/** Heure seule si c'est aujourd'hui, sinon la date. */
const majCourte = (iso) => (new Date(iso).toDateString() === new Date().toDateString() ? heure(iso) : dateCourte(iso));

function afficherAutour() {
  $('#filtre').value = etat.filtre;
  majTri();
  const ul = $('#liste');
  if (!r().position) { ul.innerHTML = '<li class="vide">Position inconnue : active la géolocalisation ou saisis ton code postal dans Réglages.</li>'; return; }

  const { v, nomCarbu } = contexte();
  const s100 = r().saison === 'auto' ? saisonDuJour() : r().saison;
  const items = [], pinsBornes = [], pinsStations = [];
  if (etat.filtre !== 'essence') {
    for (const b of bornesAutour(etat.tri)) {
      const code = verdictBorne(b.prix)?.code || '';
      pinsBornes.push({ ...b, code, label: b.prix > 0 ? fr(b.prix) : '?', html:
        `<b>${esc(b.nom)}</b><br>${b.prix > 0 ? `${fr(r().ce[s100] * b.prix)} € les 100 km (${fr(b.prix)} €/kWh)${code ? ` · ${LIBELLE[code]}` : ''}` : 'prix inconnu'}<br>
        ${b.prix > 0 ? `<button type="button" class="lien" data-voir="${esc(b.id)}">Voir le verdict</button>` : ''}
        <a href="${lienItineraire(b)}" target="_blank" rel="noopener">Y aller</a>` });
      const vieux = b.prix > 0 && aReverifier(b.date), c100 = b.prix > 0 ? r().ce[s100] * b.prix : null;
      items.push({ d: b.distance, p: c100 ?? Infinity, html:
        `<li data-id="${esc(b.id)}"><div><span class="nom">${esc(b.nom)}</span>
          <span class="petit une-ligne"><b class="dist">${fr(b.distance, 1)} km</b> · Borne · ${b.prix > 0 ? `${fr(b.prix)} €/kWh` : 'prix inconnu'}${b.origine === 'saisi' ? ' · saisi' : ''}${b.frais_en_plus ? ' · + frais' : ''}${vieux ? ' · à revérifier' : ''}</span></div>
          <span class="ligne">${coutDroite(c100, code)}
          ${b.origine === 'saisi' ? `<button type="button" class="suppr" data-suppr="${esc(b.id)}" aria-label="Supprimer ce prix">✕</button>` : ''}</span></li>` });
    }
  }
  if (etat.filtre !== 'bornes' && etat.carbu?.stations) {
    for (const st of etat.carbu.stations) {
      pinsStations.push({ ...st, id: `st-${st.id}`, label: fr(st.prix, 3), html:
        `<b>${esc(st.nom)}</b><br>${fr(v.ct * st.prix)} € les 100 km (${esc(nomCarbu)} ${fr(st.prix, 3)} €/L)<br><a href="${lienItineraire(st)}" target="_blank" rel="noopener">Y aller</a>` });
      const c100 = v.ct * st.prix;
      items.push({ d: st.distance, p: c100, html:
        `<li data-id="st-${esc(st.id)}"><div><span class="nom">${esc(st.nom)}</span>
          <span class="petit une-ligne"><b class="dist">${fr(st.distance, 1)} km</b> · ${esc(nomCarbu)} · ${fr(st.prix, 3)} €/L · màj ${majCourte(st.maj)}</span></div>
          ${coutDroite(c100, 'station')}</li>` });
    }
  }
  items.sort((a, b) => (etat.tri === 'prix' ? a.p - b.p : a.d - b.d));
  ul.innerHTML = items.length ? items.map((x) => x.html).join('') : `<li class="vide">Rien dans un rayon de ${r().rayon} km.</li>`;
  dessinerCarte($('#carte'), { position: r().position, rayon: r().rayon, bornes: pinsBornes, stations: pinsStations,
    onBorne: (id) => ouvrirBorne(id, true) });
}

// ---------- Écran Réglages ----------

function afficherReglages() {
  const f = $('#form-reglages'), x = r();
  f.ce_ete.value = x.ce.ete; f.ce_hiver.value = x.ce.hiver; f.saison.value = x.saison;
  f.gainMin.value = Math.round(x.gainMin * 100); f.gainMinVal.value = Math.round(x.gainMin * 100);
  f.tarif.innerHTML = etat.tarifs.options.map((o) => `<option value="${o.id}">${esc(o.nom)} · ${fr(o.prix, 4)} €</option>`).join('') + '<option value="perso">Mon offre…</option>';
  f.tarif.value = x.tarif; f.prixPerso.value = x.prixPerso ?? '';
  $('#champ-perso').hidden = x.tarif !== 'perso';
  $('#tarif-info').textContent = `Tarif Bleu au ${dateCourte(etat.tarifs.date_effet)}/${etat.tarifs.date_effet?.slice(0, 4)} (CRE), mis à jour en février et en août.`;
  f.prixCarbuManuel.value = x.prixCarbuManuel[vehicule().carburant] ?? '';
  f.prixCarbuManuel.closest('label').firstChild.textContent = `${CARBURANTS[vehicule().carburant]}, si l'API ne répond pas `;
  f.cp.value = x.cp;
  $('#position-info').textContent = x.position ? `Position : ${x.position.source === 'gps' ? `GPS${x.position.nom ? `, ${x.position.nom}` : ''}` : x.position.source}` : 'Position inconnue';
  $('#nb-prix').textContent = x.mesPrix.length;
  $('#liste-vehicules').innerHTML = x.vehicules.map((v, i) => `
    <div class="vehicule" data-i="${i}">
      <input name="nom" type="text" value="${esc(v.nom)}" aria-label="Nom de la voiture" maxlength="30">
      ${x.vehicules.length > 1 ? `<button type="button" class="suppr" data-suppr-vehicule="${i}" aria-label="Supprimer">✕</button>` : '<span></span>'}
      <span class="ligne"><select name="carburant" aria-label="Carburant">${Object.entries(CARBURANTS).map(([k, n]) => `<option value="${k}" ${k === v.carburant ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <input name="ct" type="number" step="0.1" min="2" max="25" value="${v.ct}" aria-label="Consommation"> L/100 km</span>
    </div>`).join('');
}

function afficherSources() {
  const c = etat.carbu, b = etat.officielles.genere_le, t = etat.tarifs.date_effet;
  $('#src-carbu').textContent = c?.lu_le ? `lu le ${dateCourte(c.lu_le)} à ${heure(c.lu_le)}` : 'en direct';
  $('#src-bornes').textContent = b ? `${dateCourte(b)}/${b.slice(0, 4)}` : 'fichier indisponible';
  $('#src-cre').textContent = t ? `${dateCourte(t)}/${t.slice(0, 4)}` : '?';
}

/** Ville en haut à droite du bandeau ; un clic mène aux réglages. */
function afficherPosition() {
  const p = r().position;
  $('#position-chip').textContent = p ? `📍 ${p.nom || (p.source === 'gps' ? 'GPS' : p.source)}` : '📍 Position ?';
}

function toutAfficher() { afficherPosition(); afficherVerdict(); afficherAutour(); afficherReglages(); afficherSources(); }

// ---------- Navigation ----------

function route() {
  const id = (location.hash || '#verdict').slice(1);
  for (const v of document.querySelectorAll('.vue')) v.hidden = v.id !== id;
  for (const a of document.querySelectorAll('.nav a')) {
    if (a.hash === `#${id}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
  if (id === 'autour') {
    redimensionner(); afficherAutour();
    if (etat.focus) { montrer(etat.focus); etat.focus = null; }
  }
}

// ---------- Événements ----------

function brancher() {
  window.addEventListener('hashchange', route);

  $('#autre-carbu').addEventListener('click', () => choisirVehicule((r().actif + 1) % r().vehicules.length));
  $('#rayon').addEventListener('input', (e) => { $('#rayon-val').textContent = `${e.target.value} km`; });
  $('#rayon').addEventListener('change', (e) => { r().rayon = Number(e.target.value); enregistrer(); majCarbu(); });
  $('#bornes-proches').addEventListener('click', (e) => {
    const c = e.target.closest('[data-carte]');
    if (c) { etat.focus = c.dataset.carte; return; } // le lien mène à #autour
    const b = e.target.closest('.borne-tete'); if (b) ouvrirBorne(b.dataset.id);
  });
  for (const g of document.querySelectorAll('.tri')) g.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (b) { etat.tri = b.dataset.tri; afficherBornesProches(); afficherAutour(); }
  });
  $('#prix-borne').addEventListener('input', (e) => {
    const p = parseFloat(String(e.target.value).replace(',', '.'));
    etat.choix = p > 0 ? { prix: p, source: 'saisi à l’instant' } : null;
    afficherVerdict();
  });
  $('#carte-verdict').addEventListener('click', (e) => {
    if (e.target.id !== 'memoriser') return;
    location.hash = '#autour';
    $('#ajout').open = true; const f = $('#form-saisie'); f.prix.value = etat.choix.prix; f.nom.focus();
  });

  // Autour
  $('#filtre').addEventListener('change', (e) => { etat.filtre = e.target.value; afficherAutour(); });
  $('#liste').addEventListener('click', (e) => {
    const s = e.target.closest('[data-suppr]');
    if (s) { r().mesPrix = r().mesPrix.filter((m) => cleSaisie(m) !== s.dataset.suppr); enregistrer(); toutAfficher(); return; }
    // Autour = la carte : un clic centre la carte sur la ligne et ouvre sa bulle.
    const li = e.target.closest('li[data-id]');
    if (li) { $('#carte').scrollIntoView({ behavior: 'smooth', block: 'start' }); montrer(li.dataset.id); }
  });
  $('#form-saisie').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target, prix = parseFloat(String(f.prix.value).replace(',', '.'));
    if (!r().position) { alerteSaisie('Position inconnue : impossible de placer la borne.'); return; }
    const n = nouvelleSaisie({ nom: f.nom.value.trim(), prix, position: r().position });
    r().mesPrix.push(n); enregistrer(); f.reset(); $('#ajout').open = false;
    etat.choix = null; $('#prix-borne').value = '';
    etat.ouverte = cleSaisie(n);
    toutAfficher();
  });

  // Réglages
  const f = $('#form-reglages');
  f.addEventListener('input', (e) => {
    const x = r(), t = e.target, num = (v) => parseFloat(String(v).replace(',', '.'));
    const veh = t.closest('.vehicule');
    if (veh) {
      const v = x.vehicules[Number(veh.dataset.i)];
      if (t.name === 'nom') v.nom = t.value;
      if (t.name === 'ct' && num(t.value) > 0) v.ct = num(t.value);
      if (t.name === 'carburant') { v.carburant = t.value; enregistrer(); majCarbu(); return; }
      enregistrer(); afficherVerdict(); return;
    }
    if (t.name === 'ce_ete' && num(t.value) > 0) x.ce.ete = num(t.value);
    if (t.name === 'ce_hiver' && num(t.value) > 0) x.ce.hiver = num(t.value);
    if (t.name === 'saison') x.saison = t.value;
    if (t.name === 'gainMin') { x.gainMin = Number(t.value) / 100; f.gainMinVal.value = t.value; }
    if (t.name === 'tarif') { x.tarif = t.value; $('#champ-perso').hidden = t.value !== 'perso'; }
    if (t.name === 'prixPerso') x.prixPerso = num(t.value) > 0 ? num(t.value) : null;
    if (t.name === 'prixCarbuManuel') {
      const c = vehicule().carburant;
      if (num(t.value) > 0) x.prixCarbuManuel[c] = num(t.value); else delete x.prixCarbuManuel[c];
    }
    if (t.name === 'cp') return;
    enregistrer(); afficherVerdict(); afficherAutour();
  });
  $('#liste-vehicules').addEventListener('click', (e) => {
    const b = e.target.closest('[data-suppr-vehicule]'); if (!b) return;
    r().vehicules.splice(Number(b.dataset.supprVehicule), 1); r().actif = 0; enregistrer(); majCarbu();
  });
  $('#ajout-vehicule').addEventListener('click', () => {
    r().vehicules.push({ nom: `Voiture ${r().vehicules.length + 1}`, carburant: 'e10', ct: 7 }); enregistrer(); afficherReglages(); afficherVerdict();
  });
  $('#btn-cp').addEventListener('click', async () => {
    const cp = f.cp.value.trim();
    try {
      // Champ vidé : retour au GPS.
      if (cp) r().position = await positionCodePostal(cp); else r().position = null;
      r().cp = cp; enregistrer(); await majCarbu(); afficherReglages();
    } catch (err) { $('#position-info').textContent = err.message; }
  });

  $('#exporter').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exporter(r())], { type: 'application/json' }));
    a.download = `recharge-ou-plein-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); URL.revokeObjectURL(a.href);
  });
  $('#importer').addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try { etat.r = importer(await file.text()); enregistrer(); majCarbu(); }
    catch { $('#nb-prix').textContent = 'fichier invalide, 0'; }
    e.target.value = '';
  });
}

function alerteSaisie(msg) { const a = $('#alerte'); a.hidden = false; a.textContent = msg; location.hash = '#verdict'; }

// ---------- Démarrage ----------

async function demarrer() {
  brancher(); route();
  const [tarifs, officielles] = await Promise.all([
    fetch('data/tarifs-domicile.json').then((x) => x.json()).catch(() => null),
    chargerOfficielles(),
  ]);
  if (tarifs) etat.tarifs = tarifs;
  etat.officielles = officielles;
  toutAfficher();
  await localiser();
  await majCarbu();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

demarrer();
