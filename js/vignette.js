import { s } from './dom.js';
import { genre } from './logique.js';
import { DESSINS } from './dessins.js';
export function vignette(donnees) {
  const [fond, ...t] = DESSINS[genre(donnees)];
  const traces = [];
  for (let i = 0; i < t.length; i += 2) traces.push(s('path', { d: t[i], fill: t[i + 1] }));
  return s('svg', { viewBox: '0 0 100 100', class: 'dessin', 'aria-hidden': 'true', style: { background: fond } }, traces);
}
