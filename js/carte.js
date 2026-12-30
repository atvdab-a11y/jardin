import { h, bouton } from './dom.js';
import { vignette } from './vignette.js';

// Carte en mètres. Le plan est redessiné à chaque zoom (viewBox), il reste donc net de près.
export function creerCarte(terrain, { surPlante, surLieu }) {
  const doc = new DOMParser().parseFromString(terrain.plan, 'image/svg+xml').documentElement;
  const plan = document.importNode(doc, true);
  plan.setAttribute('aria-hidden', 'true');
  const marques = h('div'), regle = h('span', { class: 'regle' });
  const cadre = h('div', { class: 'carte', tabindex: 0, role: 'group', 'aria-label': 'Plan du terrain. Flèches pour se déplacer, plus et moins pour zoomer, Entrée pour choisir le centre.' }, plan, marques, regle);
  const el = h('div', { class: 'bloc-carte' }, cadre, h('div', { class: 'zoom' },
    bouton('−', () => zoomer(1.7), '', { 'aria-label': 'Zoom arrière' }), bouton('+', () => zoomer(1 / 1.7), '', { 'aria-label': 'Zoom avant' }), bouton('Tout voir', () => { vue = null; dessiner(); }, 'large')));
  let vue = null, L = 0, H = 0, contenu = { plantes: [], sel: null, pose: null };

  const max = () => Math.max(terrain.largeur, terrain.hauteur * L / H);
  const borner = (v, a, b) => Math.min(b, Math.max(a, v));
  const ppm = () => L / vue.l;
  const enMetres = (px, py) => [vue.x + (px - L / 2) / ppm(), vue.y + (py - H / 2) / ppm()];
  function zoomer(k, px = L / 2, py = H / 2) {
    const [mx, my] = enMetres(px, py), l = borner(vue.l * k, 4, max());
    k = l / vue.l;
    vue = { l, x: mx + (vue.x - mx) * k, y: my + (vue.y - my) * k };
    dessiner();
  }
  function dessiner() {
    if (!L || !H) return;
    vue ??= { x: terrain.largeur / 2, y: terrain.hauteur / 2, l: max() };
    vue.l = borner(vue.l, 4, max()); vue.x = borner(vue.x, 0, terrain.largeur); vue.y = borner(vue.y, 0, terrain.hauteur);
    const u = terrain.unite, hm = vue.l * H / L;
    plan.setAttribute('viewBox', [(vue.x - vue.l / 2) * u, (vue.y - hm / 2) * u, vue.l * u, hm * u].join(' '));
    cadre.style.setProperty('--marque', borner(ppm() * 6.5, 20, 44) + 'px');
    marques.classList.toggle('noms', ppm() >= 5);
    for (const m of marques.children) m.style.transform = `translate(${(m.mx - vue.x) * ppm() + L / 2}px, ${(m.my - vue.y) * ppm() + H / 2}px)`;
    const pas = [0.5, 1, 2, 5, 10, 20, 50].findLast((p) => p * ppm() <= 110) ?? 0.5;
    regle.style.width = pas * ppm() + 'px'; regle.textContent = String(pas).replace('.', ',') + ' m';
  }
  function placer(e, x, y) { e.mx = x; e.my = y; return e; }
  function maj(c) {
    Object.assign(contenu, c);
    marques.replaceChildren(
      ...terrain.reperes.map((r) => placer(h('span', { class: 'repere' }, r.t), r.x, r.y)),
      ...contenu.plantes.filter((p) => p.donnees.position).map((p) => placer(h('button', { type: 'button', class: 'marque', 'aria-label': [p.donnees.nom, p.donnees.variete].filter(Boolean).join(' '), title: p.donnees.nom, 'aria-pressed': String(p.id === contenu.sel), onclick: () => surPlante(p.id) }, vignette(p.donnees)), p.donnees.position.x, p.donnees.position.y)),
      ...(contenu.pose ? [placer(h('span', { class: 'epingle' }), contenu.pose.x, contenu.pose.y)] : []));
    dessiner();
  }

  const doigts = new Map(); let depart = null, bouge = false;
  const local = (e) => { const r = cadre.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cadre.addEventListener('pointerdown', (e) => { if (e.button) return; if (!doigts.size) { bouge = false; depart = local(e); } doigts.set(e.pointerId, local(e)); });
  cadre.addEventListener('pointermove', (e) => {
    const a = doigts.get(e.pointerId);
    if (!a) return;
    const b = local(e);
    if (!bouge && doigts.size === 1 && Math.hypot(b[0] - depart[0], b[1] - depart[1]) < 8) return;
    if (!cadre.hasPointerCapture(e.pointerId)) cadre.setPointerCapture(e.pointerId);
    bouge = true;
    const autre = [...doigts].find(([id]) => id !== e.pointerId)?.[1];
    doigts.set(e.pointerId, b);
    if (autre) {
      const d = (p) => Math.max(10, Math.hypot(p[0] - autre[0], p[1] - autre[1]));
      vue.x -= (b[0] - a[0]) / 2 / ppm(); vue.y -= (b[1] - a[1]) / 2 / ppm();
      zoomer(d(a) / d(b), (b[0] + autre[0]) / 2, (b[1] + autre[1]) / 2);
    } else { vue.x -= (b[0] - a[0]) / ppm(); vue.y -= (b[1] - a[1]) / ppm(); dessiner(); }
  });
  for (const t of ['pointerup', 'pointercancel']) cadre.addEventListener(t, (e) => doigts.delete(e.pointerId));
  cadre.addEventListener('click', (e) => {
    if (bouge) { e.stopPropagation(); e.preventDefault(); bouge = false; return; }
    if (!e.target.closest('.marque')) surLieu(...enMetres(...local(e)));
  }, true);
  cadre.addEventListener('wheel', (e) => { e.preventDefault(); zoomer(Math.exp(borner(e.deltaY, -120, 120) / 400), ...local(e)); }, { passive: false });
  cadre.addEventListener('keydown', (e) => {
    if (e.target !== cadre) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d) { vue.x += d[0] * vue.l / 8; vue.y += d[1] * vue.l / 8; dessiner(); }
    else if (e.key === '+') zoomer(1 / 1.4);
    else if (e.key === '-') zoomer(1.4);
    else if (e.key === 'Enter') surLieu(vue.x, vue.y);
    else return;
    e.preventDefault();
  });
  new ResizeObserver(() => { L = cadre.clientWidth; H = cadre.clientHeight; dessiner(); }).observe(cadre);
  return { el, maj, centrer(x, y, l = 25) { vue = { x, y, l }; dessiner(); } };
}
