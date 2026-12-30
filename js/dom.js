// Construction du DOM sans innerHTML : les textes saisis restent du texte.
const SVG = 'http://www.w3.org/2000/svg';
function creer(el, props, enfants) {
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...enfants.flat(9).filter((e) => e != null && e !== false));
  return el;
}
export const h = (nom, props, ...enfants) => creer(document.createElement(nom), props, enfants);
export const s = (nom, props, ...enfants) => creer(document.createElementNS(SVG, nom), props, enfants);
export const bouton = (texte, onclick, classe = '', props = {}) => h('button', { type: 'button', class: classe, onclick, ...props }, texte);
