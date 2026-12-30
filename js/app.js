import { h, bouton } from './dom.js';
import { etat, charger, surChangement, synchroniser, connecter, deconnecter, ajouter, photosDe, image, zone as appelZone, enregistrerMeta } from './sync.js';
import { CATEGORIES, STATUTS, EXPOSITIONS, ARROSAGES, LIBELLES, filtrer, dans, zoneDe, differences, csv } from './logique.js';
import { vignette } from './vignette.js';
import { creerCarte } from './carte.js';
import { preparer } from './images.js';

const app = document.getElementById('app');
const filtres = { q: '', categorie: '', zone: '', statut: '' };
let brouillon = null, carte = null, choix = { sel: null, pose: null }, filtresOuverts = false, majPrete = null, minuteur;
const large = matchMedia('(min-width: 900px)');

const route = () => { const [vue = 'plantes', id] = decodeURIComponent(location.hash.slice(2)).split('/'); return { vue: vue || 'plantes', id }; };
const aller = (r) => { if (location.hash === '#/' + r) rendre(); else location.hash = '#/' + r; };
const zones = () => [...etat.zones.values()].filter((z) => !z.supprime).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
const nomZone = (id) => etat.zones.get(id)?.nom ?? '';
const personne = (id) => id === etat.moi?.id ? 'vous' : etat.personnes[id] ?? 'l\'import initial';
const jour = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const plantes = () => filtrer([...etat.plantes.values()], filtres);
const affichage = (k, v) => k === 'zone' ? nomZone(v) || 'Zone supprimée' : k === 'position' ? (v ? 'Placée sur la carte' : 'Non placée') : k === 'principale' ? (v ? 'Une photo' : 'Aucune') : v || 'Vide';

function dire(texte) {
  const m = document.getElementById('message');
  if (!m) return;
  m.textContent = texte; m.hidden = false;
  clearTimeout(minuteur); minuteur = setTimeout(() => { m.hidden = true; }, 5000);
}
async function essayer(action, ok) {
  try { await action(); if (ok) dire(ok); return true; } catch (e) { dire(e.message || 'Une erreur est survenue.'); return false; }
}

// Images : une adresse locale par photo, réutilisée tant que la page est ouverte.
const adresses = new Map();
function photo(id, taille, alt, classe) {
  const i = h('img', { alt, class: classe }), cle = `${id}/${taille}`;
  const poser = (u) => { i.src = u; };
  if (adresses.has(cle)) poser(adresses.get(cle));
  else image(id, taille).then((b) => { if (!adresses.has(cle)) adresses.set(cle, URL.createObjectURL(b)); poser(adresses.get(cle)); }).catch(() => { i.alt = 'Photo disponible avec du réseau'; i.classList.add('absente'); });
  return i;
}

function pastilles(titre, options, valeur, choisir) {
  const groupe = h('div', { class: 'pastilles', role: 'group', 'aria-label': titre });
  for (const [v, t] of options) groupe.append(h('button', { type: 'button', 'aria-pressed': String(v === valeur), onclick: (e) => {
    const r = choisir(v);
    for (const b of groupe.children) b.setAttribute('aria-pressed', String(b === e.currentTarget && r !== ''));
  } }, t));
  return groupe;
}

// ---- Connexion
function ecranConnexion() {
  const erreur = h('p', { class: 'erreur', role: 'alert' });
  const code = h('input', { id: 'code', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', required: true, placeholder: 'xxxxx-xxxxx-xxxxx-xxxxx' });
  const b = h('button', { class: 'principal' }, 'Ouvrir le jardin');
  return h('form', { class: 'connexion', onsubmit: async (e) => {
    e.preventDefault(); b.disabled = true; b.textContent = 'Ouverture…'; erreur.textContent = '';
    try { await connecter(code.value.trim()); monter(); }
    catch (x) { erreur.textContent = x.message; b.disabled = false; b.textContent = 'Ouvrir le jardin'; }
  } }, vignette({ nom: 'olivier' }), h('h1', {}, 'Notre jardin'),
  etat.moi && etat.file.length > 0 && h('p', {}, `${etat.file.length} élément(s) de ${etat.moi.nom} attendent d'être envoyés. Ils partiront dès que son code sera accepté.`),
  h('label', {}, 'Votre code d\'accès', code), erreur, b, h('p', { class: 'discret' }, 'Le code n\'est demandé qu\'une fois sur cet appareil. Cette étape demande du réseau.'));
}

// ---- Structure
function monter() {
  carte = null;
  if (!etat.moi || !etat.session) { app.replaceChildren(ecranConnexion()); return; }
  const onglet = (r, t) => h('a', { href: '#/' + r, 'data-r': r }, t);
  const recherche = h('input', { id: 'recherche', type: 'search', placeholder: 'Nom ou variété', 'aria-label': 'Chercher une plante', value: filtres.q, oninput: (e) => { filtres.q = e.target.value; lignes(); majCarte(); } });
  app.replaceChildren(
    h('header', { class: 'entete' }, h('h1', {}, h('a', { href: '#/plantes' }, 'Notre jardin')), h('button', { type: 'button', id: 'reseau', onclick: () => { synchroniser().then(() => dire(etat.enLigne ? 'À jour.' : 'Pas de réseau pour le moment.')); } })),
    h('div', { id: 'avis' }),
    h('p', { id: 'message', role: 'status', hidden: true }),
    h('div', { class: 'corps' },
      h('section', { id: 'liste', 'aria-label': 'Plantes' }, recherche, h('div', { id: 'filtres' }), h('div', { id: 'lignes' })),
      h('main', { id: 'volet' })),
    h('nav', { class: 'barre', 'aria-label': 'Navigation' }, onglet('plantes', 'Plantes'), onglet('carte', 'Carte'), onglet('plus', 'Plus'), h('button', { type: 'button', class: 'ajout', onclick: () => {
      if (route().vue === 'carte') { choix = { sel: null, pose: {} }; majCarte(); } else nouvelle();
    } }, 'Ajouter')));
  rendre();
}
function majEtat() {
  const b = document.getElementById('reseau');
  if (!b) return;
  const n = etat.file.length;
  b.textContent = (etat.enLigne ? n ? 'Envoi' : 'En ligne' : 'Hors ligne') + (n ? ` (${n})` : '');
  b.title = n ? `${n} changement(s) en attente d'envoi` : 'Synchroniser maintenant';
  b.classList.toggle('hors', !etat.enLigne);
  document.getElementById('avis').replaceChildren(
    ...(majPrete ? [h('div', { class: 'avis' }, h('p', {}, 'Une nouvelle version de l\'application est prête.'), bouton('Mettre à jour', () => { if (brouillon && !confirm('La fiche en cours de saisie sera perdue. Continuer ?')) return; majPrete.postMessage('installer'); }))] : []),
    ...(etat.souci ? [h('div', { class: 'avis' }, h('p', {}, `La feuille Google signale un problème : ${etat.souci} Vos changements restent sur cet appareil.`))] : []),
    ...etat.avis.map((a) => {
      const p = etat.plantes.get(a.plante), nom = p?.donnees.nom ?? 'une plante';
      const fermer = () => { etat.avis = etat.avis.filter((x) => x !== a); enregistrerMeta(); majEtat(); };
      return a.type === 'supprimee'
        ? h('div', { class: 'avis' }, h('p', {}, `« ${nom} » a été supprimée pendant que vous la modifiiez. Vos changements sont conservés.`), h('div', { class: 'actions' }, bouton('Restaurer la fiche', () => { fermer(); ajouter({ type: 'restaurer', plante: a.plante }).then(() => aller('plante/' + a.plante)); }), bouton('Laisser supprimée', fermer)))
        : h('div', { class: 'avis' }, h('p', {}, `Un changement sur « ${nom} » n'a pas été accepté : ${a.message}.`, a.champs && ' Valeurs saisies : ' + Object.entries(a.champs).map(([k, c]) => `${LIBELLES[k]} : ${affichage(k, c.v)}`).join(', ')), bouton('Fermer', fermer));
    }));
}

// ---- Liste
function lesFiltres() {
  const changer = (k) => (v) => { filtres[k] = v; lignes(); majCarte(); };
  const n = (filtres.zone ? 1 : 0) + (filtres.statut ? 1 : 0);
  document.getElementById('filtres').replaceChildren(
    pastilles('Catégorie', [['', 'Toutes'], ...CATEGORIES.map((c) => [c, c])], filtres.categorie, (v) => { changer('categorie')(v); }),
    h('div', { class: 'rang' }, h('span', { id: 'compte', class: 'discret' }), bouton(filtresOuverts ? 'Masquer' : 'Zone et statut' + (n ? ` (${n})` : ''), () => { filtresOuverts = !filtresOuverts; lesFiltres(); lignes(); }, 'lien', { 'aria-expanded': String(filtresOuverts) })),
    ...(filtresOuverts ? [h('div', { class: 'cadre' }, h('strong', {}, 'Zone'), pastilles('Zone', [['', 'Toutes'], ...zones().map((z) => [z.id, z.nom])], filtres.zone, (v) => { changer('zone')(v); }), h('strong', {}, 'Statut'), pastilles('Statut', [['', 'Toutes sauf retirées'], ...STATUTS.map((s) => [s, s])], filtres.statut, (v) => { changer('statut')(v); }))] : []));
}
const statut = (s) => h('span', { class: 'statut s' + STATUTS.indexOf(s) }, s);
function lignes() {
  const l = plantes(), r = route(), actif = r.vue === 'carte' ? choix.sel : r.id;
  document.getElementById('compte').textContent = l.length + (l.length > 1 ? ' plantes' : ' plante');
  document.getElementById('lignes').replaceChildren(...l.map((p) => {
    const d = p.donnees, [une] = photosDe(p.id);
    return h('button', { type: 'button', class: 'ligne', 'aria-current': p.id === actif ? 'true' : null, onclick: () => {
      if (route().vue === 'carte' && large.matches) { choix = { sel: p.id, pose: null }; if (d.position) carte.centrer(d.position.x, d.position.y, 40); majCarte(); lignes(); } else aller('plante/' + p.id);
    } }, h('span', { class: 'image' }, une ? photo(une.id, 'petite', '') : vignette(d)),
    h('span', { class: 'texte' }, h('strong', {}, d.nom), d.variete && h('span', {}, d.variete), h('span', { class: 'discret' }, nomZone(d.zone))),
    h('span', { class: 'marqueurs' }, statut(d.statut), p.attente && h('span', { class: 'attente-envoi' }, 'À envoyer'), Object.keys(p.conflits).length > 0 && h('span', { class: 'averifier' }, 'À vérifier')));
  }), ...(l.length ? [] : [h('div', { class: 'vide' }, h('p', {}, 'Aucune plante ne correspond.'), bouton('Effacer les filtres', () => { Object.assign(filtres, { q: '', categorie: '', zone: '', statut: '' }); document.getElementById('recherche').value = ''; lesFiltres(); lignes(); majCarte(); }))]));
}

// ---- Fiche
const modifier = (p, champs, message) => ajouter({ type: 'modifier', plante: p.id, champs }).then(() => dire(message));
const champ = (p, k, v, plus) => ({ [k]: { v, base: p.maj[k]?.ver ?? 0, ...plus } });
async function ajouterPhotos(p, fichiers) {
  for (const f of fichiers) await essayer(async () => {
    let b;
    try { b = await preparer(f); } catch { throw new Error('Cette image n\'a pas pu être lue.'); }
    await ajouter({ type: 'photo', plante: p, ...b });
  }, 'Photo ajoutée.');
}
const choisirPhotos = (texte, action, classe) => h('label', { class: 'bouton ' + (classe ?? '') }, texte, h('input', { type: 'file', accept: 'image/*', multiple: true, onchange: (e) => { const f = [...e.target.files]; e.target.value = ''; action(f); } }));

function fiche(id) {
  const p = etat.plantes.get(id);
  if (!p || p.supprime) return [h('h2', {}, 'Fiche introuvable'), h('p', {}, 'Elle a peut-être été supprimée.'), bouton('Voir la liste', () => aller('plantes'))];
  const d = p.donnees, photos = photosDe(id), titre = [d.nom, d.variete].filter(Boolean).join(' ');
  const cadre = h('div', { class: 'grande' });
  const montrer = (f, i) => cadre.replaceChildren(f ? photo(f.id, 'grande', `Photo de ${titre}`) : vignette(d), choisirPhotos('Ajouter une photo', (l) => ajouterPhotos(id, l)),
    ...(f ? [h('div', { class: 'gestion' }, i > 0 && bouton('Mettre en premier', () => modifier(p, champ(p, 'principale', f.id), 'Photo principale changée.')), bouton('Supprimer la photo', () => { if (confirm('Supprimer cette photo ? Elle ne pourra pas être récupérée.')) ajouter({ type: 'supprimer-photo', plante: id, photo: f.id }).then(() => dire('Photo supprimée.')); }))] : []));
  montrer(photos[0], 0);
  const ligne = (k) => h('div', {}, h('dt', {}, LIBELLES[k]), h('dd', { class: d[k] ? '' : 'discret' }, d[k] ? k === 'zone' ? affichage(k, d[k]) : d[k] : 'Non renseigné'));
  return [
    h('a', { class: 'retour', href: '#/plantes' }, 'Retour à la liste'), cadre,
    photos.length > 1 && h('div', { class: 'bande' }, photos.map((f, i) => h('button', { type: 'button', 'aria-label': `Photo ${i + 1} sur ${photos.length}`, onclick: () => montrer(f, i) }, photo(f.id, 'petite', '')))),
    h('div', { class: 'rang haut' }, h('div', {}, h('h2', {}, d.nom), h('p', { class: 'sous-titre' }, d.variete || d.categorie)), statut(d.statut)),
    Object.entries(p.conflits).map(([k, autres]) => h('section', { class: 'conflit' }, h('strong', {}, `${autres.length + 1} valeurs pour « ${LIBELLES[k]} »`), h('p', {}, 'Vous avez modifié ce champ chacun de votre côté. Laquelle garder ?'),
      h('div', { class: 'actions' }, [{ v: d[k], par: p.maj[k]?.par }, ...autres].map((c) => bouton(`${k === 'position' ? 'L\'emplacement choisi' : k === 'principale' ? 'La photo choisie' : affichage(k, c.v)} (${personne(c.par)})`, () => modifier(p, champ(p, k, c.v, { resolu: true }), 'Choix enregistré.')))))),
    h('dl', {}, ['categorie', 'zone', 'quantite', 'plantation', 'exposition', 'arrosage', 'periode'].map(ligne)),
    h('h3', {}, 'Notes'), h('p', { class: 'notes' }, d.notes || 'Aucune note.'),
    h('p', { class: 'discret' }, `Dernière modification par ${personne(p.par)}, le ${jour(p.le)}`),
    h('div', { class: 'actions' },
      bouton('Modifier', () => aller('modifier/' + id), 'principal'),
      bouton(d.position ? 'Voir sur la carte' : 'Placer sur la carte', () => { choix = d.position ? { sel: id, pose: null } : { sel: null, pose: { id } }; aller('carte'); if (d.position) carte.centrer(d.position.x, d.position.y); }),
      bouton('Dupliquer', () => { const { variete, position, principale, ...reste } = d; nouvelle(reste); }),
      bouton(d.statut === 'Retirée' ? 'Remettre en place' : 'Marquer comme retirée', () => modifier(p, champ(p, 'statut', d.statut === 'Retirée' ? 'En place' : 'Retirée'), d.statut === 'Retirée' ? 'Plante remise en place.' : 'Plante retirée. Retrouvez-la avec le filtre Retirée.')),
      etat.enLigne ? bouton('Supprimer', () => { if (confirm(`Supprimer la fiche « ${titre} » ?`)) ajouter({ type: 'supprimer', plante: id }).then(() => { aller('plantes'); dire('Fiche supprimée.'); }); }, 'danger') : h('span', { class: 'discret' }, 'La suppression demande du réseau.')),
  ];
}

// ---- Formulaire
function nouvelle(d = {}) { brouillon = { id: null, avant: {}, maj: {}, d: { statut: 'En place', ...d }, photos: [] }; aller('nouvelle'); }
function formulaire(id) {
  if (id) {
    const p = etat.plantes.get(id);
    if (!p || p.supprime) return fiche(id);
    if (brouillon?.id !== id) brouillon = { id, avant: { ...p.donnees }, maj: p.maj, d: { ...p.donnees }, photos: [] };
  } else if (!brouillon || brouillon.id) brouillon = { id: null, avant: {}, maj: {}, d: { statut: 'En place' }, photos: [] };
  const { d } = brouillon, erreur = h('p', { class: 'erreur', role: 'alert' }), n = h('span', { class: 'discret' });
  const texte = (k, ph, max = 120) => h('label', {}, LIBELLES[k] + (k === 'nom' ? ' (obligatoire)' : ''), h('input', { id: 'c-' + k, maxlength: max, placeholder: ph, value: d[k] ?? '', autocomplete: 'off', oninput: (e) => { d[k] = e.target.value; } }));
  const choisir = (k, options, oblige) => h('fieldset', {}, h('legend', {}, LIBELLES[k] + (oblige ? ' (obligatoire)' : '')), pastilles(LIBELLES[k], options, d[k] ?? '', (v) => { d[k] = !oblige && d[k] === v ? '' : v; return d[k]; }));
  const paires = (l) => l.map((x) => [x, x]);
  const compter = () => { n.textContent = brouillon.photos.length ? `${brouillon.photos.length} photo(s) à ajouter` : ''; };
  compter();
  return [h('form', { class: 'formulaire', novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    for (const k of ['nom', 'variete', 'quantite', 'plantation', 'periode', 'notes']) if (d[k]) d[k] = d[k].trim();
    const manque = ['nom', 'categorie', 'zone', 'statut'].filter((k) => !d[k]);
    if (manque.length) { erreur.textContent = 'Il manque : ' + manque.map((k) => LIBELLES[k].toLowerCase()).join(', ') + '.'; return; }
    const b = brouillon, plante = b.id ?? crypto.randomUUID(), champs = differences(b.avant, d, b.maj);
    const bouton = e.submitter; if (bouton) bouton.disabled = true;
    const ok = await essayer(() => ajouter(...(Object.keys(champs).length ? [{ type: 'modifier', plante, creation: !b.id, champs }] : []), ...b.photos.map((x) => ({ type: 'photo', plante, ...x }))));
    if (!ok) { if (bouton) bouton.disabled = false; return; }
    brouillon = null; aller('plante/' + plante);
    dire(etat.enLigne ? 'Fiche enregistrée.' : 'Gardée sur cet appareil. Envoi au retour du réseau.');
  } }, h('h2', {}, id ? 'Modifier la fiche' : 'Nouvelle plante'),
  h('div', { class: 'deux' }, texte('nom', 'Tomate'), texte('variete', 'Cœur de bœuf')),
  choisir('categorie', paires(CATEGORIES), true), choisir('zone', zones().map((z) => [z.id, z.nom]), true),
  !id && h('p', { class: 'discret' }, d.position ? 'Emplacement choisi sur la carte.' : 'Vous pourrez la placer sur la carte depuis sa fiche.'),
  choisir('statut', paires(STATUTS), true),
  h('div', { class: 'deux' }, texte('quantite', '4 pieds'), texte('plantation', 'Mai 2026, ou 2019'), texte('periode', 'Février à mars')),
  choisir('exposition', paires(EXPOSITIONS)), choisir('arrosage', paires(ARROSAGES)),
  h('label', {}, 'Notes', h('textarea', { id: 'c-notes', rows: 4, maxlength: 5000, value: d.notes ?? '', oninput: (e) => { d.notes = e.target.value; } })),
  h('div', { class: 'actions' }, choisirPhotos('Ajouter des photos', async (l) => { const b = brouillon; for (const f of l) await essayer(async () => { let x; try { x = await preparer(f); } catch { throw new Error('Cette image n\'a pas pu être lue.'); } b.photos.push(x); }); compter(); }), n),
  erreur, h('div', { class: 'actions' }, h('button', { class: 'principal' }, 'Enregistrer'), bouton('Annuler', () => { brouillon = null; aller(id ? 'plante/' + id : 'plantes'); })))];
}

// ---- Carte
function vueCarte() {
  if (!etat.terrain) return [h('p', {}, 'Le plan sera disponible après une première synchronisation avec du réseau.')];
  carte ??= creerCarte(etat.terrain, {
    surPlante: (id) => { choix = { sel: id, pose: null }; majCarte(); lignes(); },
    surLieu: (x, y) => {
      if (!dans(etat.terrain.parcelle, x, y)) return dire('Cet endroit est hors de votre terrain.');
      choix = { sel: null, pose: { id: choix.pose?.id, x, y } }; majCarte(); lignes();
    },
  });
  return [h('div', { class: 'vue-carte' }, carte.el, h('section', { id: 'info-carte', class: 'cadre', 'aria-live': 'polite' }))];
}
function majCarte() {
  const info = document.getElementById('info-carte');
  if (!info || !carte) return;
  const { sel, pose } = choix, p = etat.plantes.get(sel), bouge = etat.plantes.get(pose?.id), pose2 = pose?.x != null;
  carte.maj({ plantes: plantes(), sel, pose: pose2 ? pose : null });
  const contenu = (t, texte, ...b) => info.replaceChildren(h('div', {}, h('h2', {}, t), h('p', {}, texte)), h('div', { class: 'actions' }, b));
  if (pose) {
    const z = pose2 ? zoneDe(zones(), pose.x, pose.y) : '', annuler = bouton('Annuler', () => { choix = { sel: bouge?.id ?? null, pose: null }; majCarte(); });
    const ou = pose2 ? (z ? `Zone : ${nomZone(z)}. ` : 'Hors des zones. ') + 'Touchez ailleurs pour ajuster.' : 'Touchez son emplacement sur le plan.';
    contenu(bouge ? 'Placer : ' + bouge.donnees.nom : 'Nouvelle plante', ou, pose2 && bouton(bouge ? 'Enregistrer' : 'Remplir la fiche', () => {
      const position = { x: Math.round(pose.x * 100) / 100, y: Math.round(pose.y * 100) / 100 };
      if (!bouge) { choix = { sel: null, pose: null }; return nouvelle({ position, zone: z }); }
      choix = { sel: bouge.id, pose: null };
      modifier(bouge, { ...champ(bouge, 'position', position), ...(z && z !== bouge.donnees.zone ? champ(bouge, 'zone', z) : {}) }, 'Emplacement enregistré.').then(majCarte);
    }, 'principal'), annuler);
  } else if (p && !p.supprime) {
    const d = p.donnees;
    contenu(d.nom, [d.variete, nomZone(d.zone)].filter(Boolean).join(', ') + (d.position ? '' : '. Pas encore placée.'), bouton('Voir la fiche', () => aller('plante/' + p.id), 'principal'), bouton(d.position ? 'Déplacer' : 'Placer', () => { choix = { sel: null, pose: { id: p.id } }; majCarte(); }));
  } else contenu('Où est quoi ?', 'Touchez une plante pour la voir, ou un endroit libre pour en ajouter une.');
}

// ---- Zones, export, compte
async function exporter(e) {
  const b = e.currentTarget; b.disabled = true;
  await essayer(async () => {
    const { zip } = await import('./zip.js');
    const toutes = [...etat.plantes.values()].filter((p) => !p.supprime), fichiers = [];
    const liste = toutes.flatMap((p) => photosDe(p.id));
    for (const [i, f] of liste.entries()) { b.textContent = `Photo ${i + 1} sur ${liste.length}…`; fichiers.push([`photos/${f.plante}/${f.id}.jpg`, new Uint8Array(await (await image(f.id, 'grande')).arrayBuffer())]); }
    const donnees = { date: new Date().toISOString(), personnes: etat.personnes, zones: zones(), plantes: toutes, photos: liste.map(({ id, plante, par, le }) => ({ id, plante, par, le, fichier: `photos/${plante}/${id}.jpg` })) };
    fichiers.unshift(['jardin.json', JSON.stringify(donnees, null, 1)], ['plantes.csv', csv(toutes, etat.zones)], ...(etat.terrain ? [['plan.svg', etat.terrain.plan]] : []));
    const url = URL.createObjectURL(zip(fichiers)), t = new Date();
    const a = h('a', { href: url, download: `jardin-${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}.zip` });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  }, 'Export prêt.');
  b.disabled = false; b.textContent = 'Télécharger l\'export';
}
function plus() {
  const nom = h('input', { id: 'nouvelle-zone', maxlength: 60, placeholder: 'Potager' });
  const compte = (z) => [...etat.plantes.values()].filter((p) => !p.supprime && p.donnees.zone === z.id).length;
  return [h('h2', {}, 'Zones du jardin'), h('ul', { class: 'zones' }, zones().map((z) => {
    const n = compte(z);
    return h('li', {}, h('div', {}, h('strong', {}, z.nom), h('span', { class: 'discret' }, n ? `${n} fiche${n > 1 ? 's' : ''}` : 'Aucune fiche')), etat.enLigne && h('div', { class: 'actions' }, bouton('Renommer', () => { const v = prompt('Nouveau nom de la zone', z.nom)?.trim(); if (v && v !== z.nom) essayer(() => appelZone('renommer', z.id, v), 'Zone renommée.'); }, 'lien'), !n && bouton('Supprimer', () => { if (confirm(`Supprimer la zone « ${z.nom} » ?`)) essayer(() => appelZone('supprimer', z.id), 'Zone supprimée.'); }, 'danger')));
  })), h('p', { class: 'discret' }, 'Une zone utilisée par une fiche ne peut pas être supprimée.'),
  etat.enLigne ? h('form', { class: 'ajout-zone', onsubmit: (e) => { e.preventDefault(); const v = nom.value.trim(); if (v) essayer(() => appelZone('ajouter', null, v), 'Zone ajoutée.'); } }, h('label', {}, 'Nouvelle zone', nom), h('button', { class: 'principal' }, 'Ajouter la zone')) : h('p', {}, 'La gestion des zones demande du réseau.'),
  h('h2', {}, 'Sauvegarde'), h('p', {}, 'Un fichier ZIP avec toutes les fiches (tableur et données complètes), le plan et les photos.'), h('div', { class: 'actions' }, bouton('Télécharger l\'export', exporter)),
  h('h2', {}, 'Compte'), h('p', {}, `Vous êtes ${etat.moi.nom}. Se déconnecter efface les données et le code d'accès de cet appareil, pas celles du jardin.`),
  h('div', { class: 'actions' }, bouton('Se déconnecter', () => {
    if (etat.file.length ? confirm(`${etat.file.length} modification(s) pas encore envoyée(s) seront perdues. Se déconnecter quand même ?`) : confirm('Se déconnecter de cet appareil ?')) essayer(async () => { await deconnecter(); location.hash = '#/plantes'; monter(); });
  }, 'danger'))];
}

// ---- Affichage
function rendre(donneesSeules) {
  if (!document.getElementById('volet')) return monter();
  if (!etat.moi || !etat.session) return monter();
  const { vue, id } = route(), volet = document.getElementById('volet');
  document.body.dataset.vue = vue === 'plantes' ? 'liste' : vue;
  for (const a of document.querySelectorAll('.barre a')) a.toggleAttribute('aria-current', a.dataset.r === vue);
  majEtat(); lesFiltres(); lignes();
  // Une synchronisation ne doit effacer ni une saisie en cours ni la position sur la carte.
  if (donneesSeules && (vue === 'nouvelle' || vue === 'modifier' || (vue === 'plus' && document.activeElement?.id === 'nouvelle-zone' && document.activeElement.value))) return;
  if (vue === 'carte') { if (!donneesSeules || !document.getElementById('info-carte')) volet.replaceChildren(...vueCarte()); majCarte(); return; }
  const premiere = plantes()[0]?.id;
  const contenu = vue === 'plante' ? fiche(id) : vue === 'nouvelle' ? formulaire() : vue === 'modifier' ? formulaire(id) : vue === 'plus' ? plus() : premiere ? fiche(premiere) : [];
  volet.replaceChildren(h('div', { class: 'page' }, contenu));
  if (!donneesSeules) { volet.scrollTop = 0; scrollTo(0, 0); }
}

addEventListener('hashchange', () => { const { vue } = route(); if (vue !== 'nouvelle' && vue !== 'modifier') brouillon = null; if (vue !== 'carte') choix = { sel: null, pose: null }; rendre(); });
let prevu = false;
surChangement(() => { if (prevu) return; prevu = true; queueMicrotask(() => { prevu = false; rendre(true); }); });
addEventListener('online', () => synchroniser());
addEventListener('offline', () => { etat.enLigne = false; rendre(true); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) synchroniser(); });
setInterval(() => { if (!document.hidden) synchroniser(); }, 60000);
addEventListener('beforeunload', (e) => { if (brouillon && JSON.stringify(brouillon.d) !== JSON.stringify(brouillon.avant) && brouillon.d.nom) e.preventDefault(); });

if ('serviceWorker' in navigator) {
  const avait = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((r) => {
    const guetter = (sw) => { if (!sw) return; const voir = () => { if (sw.state === 'installed' && navigator.serviceWorker.controller) { majPrete = sw; majEtat(); } }; sw.addEventListener('statechange', voir); voir(); };
    guetter(r.waiting); r.addEventListener('updatefound', () => guetter(r.installing));
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (avait) { brouillon = null; location.reload(); } });
}

await charger();
monter();
synchroniser();
