import { s } from './dom.js';
import { genre } from './logique.js';
import { DESSINS } from './dessins.js';
export function vignette(donnees) {
  return s('svg', { viewBox: '0 0 100 100', class: 'dessin', 'aria-hidden': 'true' }, DESSINS[genre(donnees)].map(([d, fond, trait]) =>
    s('path', { d, fill: fond ?? 'none', stroke: trait ? 'currentColor' : 'none', 'stroke-width': trait * 0.72, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })));
}
