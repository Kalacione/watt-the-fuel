// app.js — colle l'interface aux modules. Aucune logique de calcul ici.

import { CARBURANTS, charger, sauver, exporter, importer, prixMaison } from './reglages.js';
import { positionGps, positionCodePostal } from './geo.js';
import { prixLocal } from './carburants.js';
import { chargerOfficielles, fusionner, autour, aReverifier, nouvelleSaisie, cleSaisie } from './bornes.js';
import { vueVerdict, fr } from './verdict.js';
import { comparer, saison as saisonDuJour } from './calcul.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const dateCourte = (iso) => { if (!iso) return '?'; const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }); };
const heure = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

const etat = {
  r: charger(),
  tarifs: { date_effet: '2026-08-01', options: [{ id: 'base', nom: 'Bleu Base', prix: 0.2001 }] },
  officielles: { bornes: [] },
  carbu: null,          // résultat de prixLocal()
  carbuErreur: null,
  choix: null,          // { prix, source, id }
  tri: 'distance', filtre: 'tout',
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
    const p = await positionGps();
    r().position = p; enregistrer();
  } catch {
    if (!r().position) etat.carbuErreur = 'Position inconnue : active la géolocalisation ou saisis ton code postal dans Réglages.';
  }
}

async function majCarbu() {
  etat.carbu = null; etat.carbuErreur = null;
  if (!r().position) { await localiser(); }
  if (!r().position) return toutAfficher();
  try {
    etat.carbu = await prixLocal(vehicule().carburant, r().position, r().rayon);
    if (etat.carbu.prix == null) etat.carbuErreur = `Aucune station avec un prix récent dans ${r().rayon} km : élargis le rayon.`;
  } catch {
    etat.carbuErreur = 'Prix carburant indisponible (réseau ou API).';
  }
  toutAfficher();
}

// ---------- Écran Verdict ----------

function afficherVerdict() {
  const { v, pc, pm, nomCarbu } = contexte();
  const s = r().saison === 'auto' ? saisonDuJour() : r().saison;
  $('#saison-chip').textContent = `${s === 'hiver' ? 'Hiver' : 'Été'} · ${fr(r().ce[s], 0)} kWh`;

  const memeCarbu = (c) => r().vehicules.filter((x) => x.carburant === c).length > 1;
  $('#vehicules').innerHTML = r().vehicules.map((x, i) =>
    `<button type="button" role="radio" data-i="${i}" aria-checked="${i === r().actif}">${esc(memeCarbu(x.carburant) ? x.nom : CARBURANTS[x.carburant])} · ${fr(x.ct, 1).replace(',0', '')} L</button>`).join('');

  $('#rayon').value = r().rayon;
  $('#rayon-val').textContent = `${r().rayon} km`;
  $('#carbu-nom').textContent = nomCarbu;
  $('#cout-maison').textContent = `${fr(r().ce[s] * pm.prix)} €`;

  // Alertes (position, API)
  const alerte = $('#alerte');
  const msg = etat.carbuErreur && !pc ? `${etat.carbuErreur} Saisis un prix de secours dans Réglages.` : etat.carbuErreur;
  alerte.hidden = !msg; alerte.textContent = msg || '';

  if (!pc) {
    $('#seuil').textContent = '–'; $('#seuil-detail').textContent = `Prix du ${nomCarbu} inconnu`;
    $('#cout-carbu').textContent = '–'; $('#carte-verdict').hidden = true;
    afficherBornesProches(null);
    return;
  }

  const vue = vueVerdict({ ce: r().ce, ct: v.ct, pt: pc.prix, prixBorne: etat.choix?.prix, prixMaison: pm.prix,
    saison: r().saison, gainMin: r().gainMin, nomCarbu });
  $('#seuil').textContent = fr(vue.seuilVert);
  const c = etat.carbu;
  const origine = !pc.auto ? 'prix saisi' :
    `médiane de ${c.nb} station${c.nb > 1 ? 's' : ''} à ${r().rayon} km, ${c.horsLigne ? 'hors ligne, lu le ' + dateCourte(c.lu_le) + ' à ' : 'lu à '}${heure(c.lu_le)}`;
  $('#seuil-detail').textContent = `${Math.round(r().gainMin * 100)} % moins cher que le ${nomCarbu} (${fr(pc.prix, 3)} €/L, ${origine})`;
  $('#cout-carbu').textContent = `${fr(vue.coutCarbu)} €`;

  afficherBornesProches(vue);
  const el = $('#carte-verdict'), vd = vue.verdict;
  el.hidden = !vd;
  if (!vd) return;
  el.className = `verdict ${vd.code}`;
  const j = vd.jauge;
  el.innerHTML = `
    <span class="tag"><span class="ico" aria-hidden="true">${vd.icone}</span>${vd.tag}</span>
    <span class="titre">${esc(vd.titre)}</span>
    <span class="detail">${esc(vd.detail)}</span>
    ${j ? `<div class="ligne"><span class="petit">Cette borne vs ta maison</span><span class="mult">×${fr(j.mult)}</span></div>
    <div class="jauge" role="img" aria-label="La borne coûte ${fr(j.mult)} fois le prix maison">
      <i class="z1" style="width:${j.wVert}%"></i><i class="z2" style="width:${j.wOrange}%"></i><i class="z3"></i>
      <span class="curseur" style="left:${j.curseur}%"></span></div>
    <div class="ligne petit"><span>×1 maison</span><span>vert sous ×${fr(j.multVert, 1)} · ${esc(nomCarbu)} ×${fr(j.multEq, 1)}</span><span>×5</span></div>` : ''}
    <span class="petit">30 kWh : ${fr(vd.cout30)} € ici, ${fr(vd.cout30Maison)} € à la maison (${esc(pm.libelle)}) · ${esc(etat.choix.source)}</span>
    ${etat.choix.id == null && etat.choix.source === 'saisi à l’instant' ? '<button type="button" class="lien" id="memoriser">Mémoriser ce prix pour cette borne</button>' : ''}`;
}

function afficherBornesProches(vue) {
  const proches = bornesAutour('distance').filter((b) => b.prix > 0).slice(0, 2);
  $('#bornes-proches').innerHTML = proches.length ? proches.map((b) =>
    `<button type="button" data-id="${esc(b.id)}" aria-pressed="${etat.choix?.id === b.id}">
      <b>${esc(b.nom)}</b>
      <span class="petit"><strong>${fr(b.prix)} €</strong> · ${fr(b.distance, 1)} km · ${b.origine === 'officiel' ? 'officiel' : 'saisi'}${b.frais_en_plus ? ' · + frais' : ''}</span></button>`).join('')
    : `<span class="petit">${r().position ? 'Aucune borne connue dans ce rayon.' : 'Position inconnue.'}</span>`;
}

function choisirBorne(id) {
  const b = bornesAutour().find((x) => x.id === id);
  if (!b) return;
  etat.choix = { prix: b.prix, id: b.id, source: b.origine === 'officiel' ? `officiel, tarif du ${dateCourte(b.date)}` : `saisi le ${dateCourte(b.date)}` };
  $('#prix-borne').value = b.prix;
  afficherVerdict();
}

// ---------- Écran Autour ----------

function afficherAutour() {
  for (const b of document.querySelectorAll('#filtre button')) b.setAttribute('aria-checked', b.dataset.filtre === etat.filtre);
  for (const b of document.querySelectorAll('#tri button')) b.setAttribute('aria-checked', b.dataset.tri === etat.tri);
  const ul = $('#liste');
  if (!r().position) { ul.innerHTML = '<li class="vide">Position inconnue : active la géolocalisation ou saisis ton code postal dans Réglages.</li>'; return; }

  const { v, pc, pm, nomCarbu } = contexte();
  const s = r().saison === 'auto' ? saisonDuJour() : r().saison;
  const items = [];
  if (etat.filtre !== 'essence') {
    for (const b of bornesAutour(etat.tri)) {
      let code = '';
      if (b.prix > 0 && pc) code = comparer({ ce: r().ce, ct: { ete: v.ct, hiver: v.ct }, pt: pc.prix, prixBorne: b.prix, saison: s, gainMin: r().gainMin }).verdict;
      const vieux = aReverifier(b.date);
      items.push({ d: b.distance, p: b.prix ?? Infinity, html:
        `<li data-id="${esc(b.id)}" class="${vieux ? 'vieux' : ''}"><div><span class="nom">${esc(b.nom)}</span>
          <span class="petit">${fr(b.distance, 1)} km · ${b.origine === 'officiel' ? 'officiel, tarif' : 'saisi par toi'} du ${dateCourte(b.date)}${vieux ? ' · à revérifier' : ''}${b.frais_en_plus ? ' · + frais' : ''}${b.prix_kwh_min < b.prix_kwh ? ` · dès ${fr(b.prix_kwh_min)} € en heures creuses` : ''}${b.puissance_kw ? ` · ${b.puissance_kw} kW` : ''}</span></div>
          <span class="ligne">${b.prix > 0 ? `<span class="badge ${code}">${fr(b.prix)} · ×${fr(b.prix / pm.prix)}</span>` : '<span class="badge">prix ?</span>'}
          ${b.origine === 'saisi' ? `<button type="button" class="suppr" data-suppr="${esc(b.id)}" aria-label="Supprimer ce prix">✕</button>` : ''}</span></li>` });
    }
  }
  if (etat.filtre !== 'bornes' && etat.carbu?.stations) {
    for (const st of etat.carbu.stations) {
      items.push({ d: st.distance, p: st.prix + 1000, html: // +1000 : stations après les bornes en tri par prix
        `<li><div><span class="nom">${esc(st.nom)}</span><span class="petit">${fr(st.distance, 1)} km · prix officiel · màj ${dateCourte(st.maj)} ${heure(st.maj)}</span></div>
          <span class="badge">${esc(nomCarbu)} ${fr(st.prix, 3)}</span></li>` });
    }
  }
  items.sort((a, b) => (etat.tri === 'prix' ? a.p - b.p : a.d - b.d));
  ul.innerHTML = items.length ? items.map((x) => x.html).join('') : `<li class="vide">Rien dans un rayon de ${r().rayon} km.</li>`;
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
  $('#position-info').textContent = x.position ? `Position : ${x.position.source === 'gps' ? 'GPS' : x.position.source}` : 'Position inconnue';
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

function toutAfficher() { afficherVerdict(); afficherAutour(); afficherReglages(); afficherSources(); }

// ---------- Navigation ----------

function route() {
  const id = (location.hash || '#verdict').slice(1);
  for (const v of document.querySelectorAll('.vue')) v.hidden = v.id !== id;
  for (const a of document.querySelectorAll('.nav a')) {
    if (a.hash === `#${id}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
}

// ---------- Événements ----------

function brancher() {
  window.addEventListener('hashchange', route);

  $('#vehicules').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    r().actif = Number(b.dataset.i); enregistrer(); majCarbu();
  });
  $('#rayon').addEventListener('input', (e) => { $('#rayon-val').textContent = `${e.target.value} km`; });
  $('#rayon').addEventListener('change', (e) => { r().rayon = Number(e.target.value); enregistrer(); majCarbu(); });
  $('#bornes-proches').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) choisirBorne(b.dataset.id); });
  $('#prix-borne').addEventListener('input', (e) => {
    const p = parseFloat(String(e.target.value).replace(',', '.'));
    etat.choix = p > 0 ? { prix: p, id: null, source: 'saisi à l’instant' } : null;
    afficherVerdict();
  });
  $('#carte-verdict').addEventListener('click', (e) => {
    if (e.target.id !== 'memoriser') return;
    location.hash = '#autour';
    const f = $('#form-saisie'); f.prix.value = etat.choix.prix; f.nom.focus();
  });

  // Autour
  $('#filtre').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { etat.filtre = b.dataset.filtre; afficherAutour(); } });
  $('#tri').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { etat.tri = b.dataset.tri; afficherAutour(); } });
  $('#liste').addEventListener('click', (e) => {
    const s = e.target.closest('[data-suppr]');
    if (s) { r().mesPrix = r().mesPrix.filter((m) => cleSaisie(m) !== s.dataset.suppr); enregistrer(); toutAfficher(); return; }
    const li = e.target.closest('li[data-id]');
    if (li) { choisirBorne(li.dataset.id); location.hash = '#verdict'; }
  });
  $('#form-saisie').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target, prix = parseFloat(String(f.prix.value).replace(',', '.'));
    if (!r().position) { alerteSaisie('Position inconnue : impossible de placer la borne.'); return; }
    const n = nouvelleSaisie({ nom: f.nom.value.trim(), prix, position: r().position });
    r().mesPrix.push(n); enregistrer(); f.reset();
    etat.choix = { prix, id: null, source: 'saisi à l’instant' };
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
    try { r().position = await positionCodePostal(f.cp.value.trim()); enregistrer(); majCarbu(); }
    catch (err) { $('#position-info').textContent = err.message; }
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
