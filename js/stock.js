// Stockage local (IndexedDB) : tout ce qui permet de travailler sans réseau.
const MAGASINS = { plantes: { keyPath: 'id' }, zones: { keyPath: 'id' }, photos: { keyPath: 'id' }, file: { keyPath: 'n', autoIncrement: true }, images: undefined, meta: undefined };
let base;
const promesse = (r) => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });

function ouvrir() {
  return base ??= new Promise((ok, ko) => {
    const r = indexedDB.open('jardin', 1);
    r.onupgradeneeded = () => { for (const [n, o] of Object.entries(MAGASINS)) r.result.createObjectStore(n, o); };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
    r.onerror = () => ko(r.error);
  });
}
export const tout = async (m) => promesse((await ouvrir()).transaction(m).objectStore(m).getAll());
export const lire = async (m, cle) => promesse((await ouvrir()).transaction(m).objectStore(m).get(cle));
export const cles = async (m) => promesse((await ouvrir()).transaction(m).objectStore(m).getAllKeys());
// Une seule transaction : soit tout est écrit, soit rien.
export async function ecrire(magasins, action) {
  const t = (await ouvrir()).transaction(magasins, 'readwrite', { durability: 'strict' });
  const fin = new Promise((ok, ko) => { t.oncomplete = ok; t.onabort = () => ko(t.error ?? new Error('Écriture annulée')); });
  action(...magasins.map((m) => t.objectStore(m)));
  return fin;
}
export const vider = () => ecrire(Object.keys(MAGASINS), (...m) => m.forEach((x) => x.clear()));
