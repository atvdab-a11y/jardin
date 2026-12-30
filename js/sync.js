import { tout, lire, cles, ecrire, vider } from './stock.js';
import { vueLocale } from './logique.js';
import { API } from './config.js';

export const etat = { moi: null, code: '', base: '', souci: '', personnes: {}, rev: 0, terrain: null, avis: [], serveur: new Map(), plantes: new Map(), zones: new Map(), photos: new Map(), file: [], enLigne: navigator.onLine, session: true };
let prevenir = () => {};
export const surChangement = (f) => { prevenir = f; };
const canal = 'BroadcastChannel' in self ? new BroadcastChannel('jardin') : null;
if (canal) canal.onmessage = () => charger().then(() => prevenir());

export async function charger() {
  const [plantes, zones, photos, file, meta] = await Promise.all([tout('plantes'), tout('zones'), tout('photos'), tout('file'), lire('meta', 'etat')]);
  const carte = (l) => new Map(l.map((x) => [x.id, x]));
  Object.assign(etat, { moi: null, code: '', base: '', personnes: {}, rev: 0, terrain: null, avis: [] }, meta, { serveur: carte(plantes), zones: carte(zones), photos: carte(photos), file });
  recalculer();
}
function recalculer() { etat.plantes = vueLocale(etat.serveur, etat.file); }
const meta = () => ({ moi: etat.moi, code: etat.code, base: etat.base, personnes: etat.personnes, rev: etat.rev, terrain: etat.terrain, avis: etat.avis });
export const enregistrerMeta = () => ecrire(['meta'], (m) => m.put(meta(), 'etat'));

class Reponse extends Error { constructor(statut, message) { super(message); this.statut = statut; } }
// Une seule adresse, un corps en texte simple : c'est ce que le script Google accepte depuis un autre site.
export async function appel(action, donnees = {}, duree = 45000) {
  if (!API) throw new Reponse('panne', 'L\'application n\'est pas encore reliée à la feuille Google.');
  let r;
  try {
    r = await fetch(API, { method: 'POST', credentials: 'omit', cache: 'no-store', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ code: etat.code, action, ...donnees }), signal: AbortSignal.timeout(duree) });
  } catch { enLigne(false); throw new Reponse('reseau', 'Pas de réseau, ou Google ne répond pas.'); }
  const d = await r.json().catch(() => null);
  if (!d || typeof d !== 'object') { enLigne(false); throw new Reponse('reseau', 'Google ne répond pas correctement. Réessayez dans un moment.'); }
  const souci = d.type === 'panne' ? d.erreur : '';
  if (souci !== etat.souci) { etat.souci = souci; prevenir(); }
  enLigne(true);
  if (d.type === 'code' && action !== 'entrer') { etat.session = false; prevenir(); }
  if (d.erreur) throw new Reponse(d.type, d.erreur);
  return d;
}
function enLigne(v) { if (etat.enLigne !== v) { etat.enLigne = v; prevenir(); } }

export async function connecter(code) {
  const { moi } = await appel('entrer', { code });
  if (etat.moi && etat.moi.id !== moi.id && etat.file.length) throw new Error(`Des modifications de ${etat.moi.nom} attendent sur cet appareil. Il faut d'abord les envoyer avec son code d'accès.`);
  Object.assign(etat, { moi, code, session: true });
  await enregistrerMeta();
  navigator.storage?.persist?.();
  await synchroniser();
}
export async function deconnecter() {
  await vider();
  canal?.postMessage(1);
  await charger();
  etat.session = true;
  prevenir();
}

// Chaque action est d'abord écrite sur l'appareil, puis envoyée.
export async function ajouter(...ops) {
  const pretes = ops.map((o) => ({ id: crypto.randomUUID(), par: etat.moi.id, le: Date.now(), ...o }));
  await ecrire(['file', 'images'], (file, images) => {
    for (const { petite, grande, ...o } of pretes) {
      file.add(o);
      if (o.type === 'photo') { images.put(petite, o.id + '/petite'); images.put(grande, o.id + '/grande'); }
    }
  });
  etat.file = await tout('file');
  recalculer();
  canal?.postMessage(1);
  synchroniser();
}
export const photosDe = (plante) => {
  const otees = new Set(etat.file.filter((o) => o.type === 'supprimer-photo').map((o) => o.photo));
  const attente = etat.file.filter((o) => o.type === 'photo' && !etat.photos.has(o.id));
  const l = [...etat.photos.values(), ...attente].filter((p) => p.plante === plante && !p.supprime && !otees.has(p.id)).sort((a, b) => a.le - b.le);
  const premiere = etat.plantes.get(plante)?.donnees.principale;
  return l.sort((a, b) => (b.id === premiere) - (a.id === premiere));
};

let enCours = null, encore = false;
export function synchroniser() {
  if (!etat.moi || !etat.session) return Promise.resolve();
  if (enCours) { encore = true; return enCours; }
  const tour = async () => { do { encore = false; await envoyer(); } while (encore); };
  enCours = (navigator.locks ? navigator.locks.request('jardin-sync', tour) : tour())
    .then(() => telecharger()).catch((e) => { if (!(e instanceof Reponse)) console.error(e); })
    .finally(() => { enCours = null; prevenir(); });
  return enCours;
}
const enTexte = (blob) => new Promise((ok, ko) => { const l = new FileReader(); l.onload = () => ok(l.result.slice(l.result.indexOf(',') + 1)); l.onerror = () => ko(l.error); l.readAsDataURL(blob); });
async function chercherPlan() { if (!etat.terrain) { etat.terrain = await appel('terrain'); await enregistrerMeta(); } }
async function envoyer() {
  etat.file = await tout('file');
  await chercherPlan();
  for (;;) {
    const tete = etat.file[0];
    if (tete?.type === 'photo') {
      const [petite, grande] = await Promise.all(['petite', 'grande'].map(async (t) => enTexte(await lire('images', `${tete.id}/${t}`))));
      try { await appel('photo', { id: tete.id, plante: tete.plante, petite, grande }, 120000); }
      catch (e) {
        if (e.statut !== 'refus') throw e;
        etat.avis.push({ type: 'refus', plante: tete.plante, message: 'Photo refusée : ' + e.message });
      }
      await retirer([tete.n]);
      continue;
    }
    const lot = [];
    for (const o of etat.file) { if (o.type === 'photo' || lot.length === 20) break; lot.push(o); }
    await integrer(await appel('sync', { base: etat.base, depuis: etat.rev, ops: lot }), lot);
    if (!etat.file.length) return chercherPlan();
  }
}
async function retirer(ns) {
  await ecrire(['file', 'meta'], (file, m) => { ns.forEach((n) => file.delete(n)); m.put(meta(), 'etat'); });
  etat.file = await tout('file');
  recalculer();
}
async function integrer(r, lot) {
  Object.assign(etat, { moi: r.moi, personnes: r.personnes, rev: r.rev, base: r.base });
  // Feuille réinstallée ou restaurée : la copie de l'appareil est remplacée en entier. Les changements en attente restent.
  if (r.complet) { etat.terrain = null; etat.serveur.clear(); etat.zones.clear(); etat.photos.clear(); }
  r.resultats.forEach((x, i) => {
    const plante = lot[i].plante;
    if (x.resultat === 'supprimee' && !etat.avis.some((a) => a.type === 'supprimee' && a.plante === plante)) etat.avis.push({ type: 'supprimee', plante });
    if (x.resultat === 'refus') etat.avis.push({ type: 'refus', plante, message: x.message, champs: lot[i].champs });
  });
  await ecrire(['plantes', 'zones', 'photos', 'file', 'images', 'meta'], (p, z, f, file, images, m) => {
    if (r.complet) { p.clear(); z.clear(); f.clear(); }
    r.plantes.forEach((x) => p.put(x));
    r.zones.forEach((x) => z.put(x));
    r.photos.forEach((x) => { f.put(x); if (x.supprime) { images.delete(x.id + '/petite'); images.delete(x.id + '/grande'); } });
    lot.forEach((o) => file.delete(o.n));
    m.put(meta(), 'etat');
  });
  r.plantes.forEach((x) => etat.serveur.set(x.id, x));
  r.zones.forEach((x) => etat.zones.set(x.id, x));
  r.photos.forEach((x) => etat.photos.set(x.id, x));
  etat.file = await tout('file');
  recalculer();
  if (r.plantes.length || r.zones.length || r.photos.length || lot.length) canal?.postMessage(1);
}

// Garde sur l'appareil toutes les vignettes et la photo principale de chaque plante.
async function telecharger() {
  const presentes = new Set(await cles('images')), manque = [];
  for (const id of etat.plantes.keys()) photosDe(id).forEach((p, i) => { for (const t of i ? ['petite'] : ['petite', 'grande']) if (!presentes.has(`${p.id}/${t}`) && !absentes.has(`${p.id}/${t}`)) manque.push([p.id, t]); });
  if (manque.length) { await Promise.allSettled(manque.map((m) => image(...m))); prevenir(); }
}
// Les demandes proches sont groupées : chaque aller-retour avec Google est lent.
const LOTS = { petite: 12, grande: 3 }, attentes = new Map(), absentes = new Set();
let livraison = null;
export async function image(id, taille) {
  const cle = `${id}/${taille}`, locale = await lire('images', cle);
  if (locale) return locale;
  if (!attentes.has(cle)) { const a = { id, taille }; a.promesse = new Promise((ok, ko) => Object.assign(a, { ok, ko })); attentes.set(cle, a); }
  relancer();
  return attentes.get(cle).promesse;
}
function relancer() {
  livraison ??= new Promise((r) => setTimeout(r, 40)).then(livrer).finally(() => { livraison = null; if (attentes.size) relancer(); });
}
async function livrer() {
  while (attentes.size) {
    const { taille } = attentes.values().next().value, lot = [...attentes.values()].filter((a) => a.taille === taille).slice(0, LOTS[taille]);
    let images;
    try { ({ images } = await appel('images', { taille, ids: lot.map((a) => a.id) }, 90000)); }
    catch (e) { for (const a of attentes.values()) a.ko(e); attentes.clear(); return; }
    for (const a of lot) {
      const cle = `${a.id}/${taille}`;
      if (images[a.id]) {
        const b = new Blob([Uint8Array.from(atob(images[a.id]), (c) => c.charCodeAt(0))], { type: 'image/jpeg' });
        await ecrire(['images'], (m) => m.put(b, cle));
        a.ok(b);
      } else { absentes.add(cle); a.ko(new Error('Photo introuvable')); }
      attentes.delete(cle);
    }
  }
}
export async function zone(geste, id, nom) {
  await appel('zone', { geste, id: id ?? crypto.randomUUID(), nom });
  await synchroniser();
}
