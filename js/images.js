// Réduit la photo sur l'appareil. Redessiner l'image retire aussi ses métadonnées, dont la position GPS.
async function reduire(source, cote, qualite) {
  const k = Math.min(1, cote / Math.max(source.width, source.height));
  const c = document.createElement('canvas');
  c.width = Math.round(source.width * k); c.height = Math.round(source.height * k);
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(source, 0, 0, c.width, c.height);
  return new Promise((ok, ko) => c.toBlob((b) => b ? ok(b) : ko(new Error('Image illisible')), 'image/jpeg', qualite));
}
export async function preparer(fichier) {
  const url = URL.createObjectURL(fichier);
  try {
    const i = new Image();
    i.src = url;
    await i.decode();
    const source = { width: i.naturalWidth, height: i.naturalHeight };
    const dessin = Object.assign(i, source);
    let grande = await reduire(dessin, 1600, 0.8);
    if (grande.size > 900000) grande = await reduire(dessin, 1400, 0.65);
    if (grande.size > 1400000) grande = await reduire(dessin, 1000, 0.6);
    return { petite: await reduire(dessin, 320, 0.75), grande };
  } finally { URL.revokeObjectURL(url); }
}
