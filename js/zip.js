// Archive ZIP sans compression (les photos sont déjà compressées).
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = (o) => { let c = -1; for (const b of o) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
export function zip(fichiers) {
  const corps = [], index = []; let position = 0, tailleIndex = 0;
  for (const [nom, contenu] of fichiers) {
    const n = new TextEncoder().encode(nom), o = typeof contenu === 'string' ? new TextEncoder().encode(contenu) : contenu;
    const e = new DataView(new ArrayBuffer(26));
    [[0, 20], [2, 0x800], [4, 0], [6, 0], [8, 0x21]].forEach(([p, v]) => e.setUint16(p, v, true));
    e.setUint32(10, crc(o), true); e.setUint32(14, o.length, true); e.setUint32(18, o.length, true); e.setUint16(22, n.length, true);
    corps.push(new Uint8Array([80, 75, 3, 4]), e, n, o);
    const f = new DataView(new ArrayBuffer(16)); f.setUint32(12, position, true);
    index.push(new Uint8Array([80, 75, 1, 2, 20, 0]), e, new Uint8Array(f.buffer, 2), n);
    position += 30 + n.length + o.length; tailleIndex += 46 + n.length;
  }
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, fichiers.length, true); fin.setUint16(10, fichiers.length, true);
  fin.setUint32(12, tailleIndex, true); fin.setUint32(16, position, true);
  return new Blob([...corps, ...index, fin], { type: 'application/zip' });
}
