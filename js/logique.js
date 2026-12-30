// Fonctions pures, partagées par les écrans et les tests.
export const CATEGORIES = ['Potager', 'Verger', 'Ornement', 'Pelouse et extérieurs'];
export const STATUTS = ['En place', 'À planter', 'Retirée'];
export const EXPOSITIONS = ['Soleil', 'Mi-ombre', 'Ombre'];
export const ARROSAGES = ['Faible', 'Moyen', 'Important'];
export const LIBELLES = { nom: 'Nom', variete: 'Variété', categorie: 'Catégorie', zone: 'Zone', statut: 'Statut', quantite: 'Quantité', plantation: 'Plantation', exposition: 'Exposition', arrosage: 'Arrosage', periode: 'Taille ou entretien', notes: 'Notes', position: 'Emplacement', principale: 'Photo principale' };

export const normaliser = (t) => (t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae').trim();
const ordre = new Intl.Collator('fr', { numeric: true });

export function filtrer(plantes, { q = '', categorie = '', zone = '', statut = '' } = {}) {
  const mots = normaliser(q).split(/\s+/).filter(Boolean);
  return plantes.filter(({ donnees: d, supprime }) => {
    if (supprime || (statut ? d.statut !== statut : d.statut === 'Retirée')) return false;
    if ((categorie && d.categorie !== categorie) || (zone && d.zone !== zone)) return false;
    const texte = normaliser(`${d.nom} ${d.variete ?? ''}`);
    return mots.every((m) => texte.includes(m));
  }).sort((a, b) => ordre.compare(a.donnees.nom, b.donnees.nom) || ordre.compare(a.donnees.variete ?? '', b.donnees.variete ?? ''));
}

export function dans(contour, x, y) {
  let d = false;
  contour.forEach(([ax, ay], i) => {
    const [bx, by] = contour[(i + 1) % contour.length];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) d = !d;
  });
  return d;
}
export const zoneDe = (zones, x, y) => zones.find((z) => !z.supprime && z.contour && dans(z.contour, x, y))?.id ?? '';

// Copie du serveur + modifications en attente = ce que la personne voit.
export function vueLocale(serveur, file) {
  const vue = new Map([...serveur].map(([id, p]) => [id, p]));
  for (const op of file) {
    if (!['modifier', 'supprimer', 'restaurer'].includes(op.type)) continue;
    const p = vue.get(op.plante) ?? { id: op.plante, donnees: {}, maj: {}, conflits: {}, supprime: 0 };
    const n = { ...p, donnees: { ...p.donnees }, conflits: { ...p.conflits }, attente: true, par: op.par, le: op.le };
    if (op.type === 'supprimer') n.supprime = 1;
    if (op.type === 'restaurer') n.supprime = 0;
    for (const [k, c] of Object.entries(op.champs ?? {})) { n.donnees[k] = c.v; if (c.resolu) delete n.conflits[k]; }
    vue.set(op.plante, n);
  }
  return vue;
}

export function differences(avant, apres, maj) {
  const champs = {};
  for (const k of Object.keys(apres)) if (JSON.stringify(avant[k] ?? '') !== JSON.stringify(apres[k] ?? '')) champs[k] = { v: apres[k] ?? '', base: maj[k]?.ver ?? 0 };
  return champs;
}

export function csv(plantes, zones) {
  const cols = ['nom', 'variete', 'categorie', 'zone', 'statut', 'quantite', 'plantation', 'exposition', 'arrosage', 'periode', 'notes'];
  const q = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const lignes = plantes.map(({ donnees: d }) => [...cols.map((c) => c === 'zone' ? zones.get(d.zone)?.nom : d[c]), d.position?.x, d.position?.y]);
  return '\ufeff' + [[...cols.map((c) => LIBELLES[c]), 'Position x (m)', 'Position y (m)'], ...lignes].map((l) => l.map(q).join(';')).join('\r\n');
}

const GENRES = [[/oliv/, 'olivier'], [/pomm|poir|coing/, 'pomme'], [/tomat/, 'tomate'], [/courg|concomb|courge/, 'courgette'], [/framb|mur(e|ier)|cassis|groseil|myrtil/, 'framboise'], [/frais/, 'fraise'], [/ros(e|ier)|pivoin|camelia|dahlia/, 'rose'], [/lavand|sauge|iris|glycin/, 'lavande'], [/haie|charm|laurier|thuya|buis|troen/, 'haie'], [/pelous|gazon|prair/, 'herbe']];
export function genre({ nom, categorie }) {
  const n = normaliser(nom);
  return GENRES.find(([r]) => r.test(n))?.[1] ?? { Verger: 'pomme', Ornement: 'lavande', 'Pelouse et extérieurs': 'herbe' }[categorie] ?? 'basilic';
}
