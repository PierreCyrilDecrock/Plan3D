// Quantités calculées depuis le plan (sols, murs, plafonds, plinthes, ouvertures, façade, meubles) et budget selon les prix saisis.
import { derive, dist, OPEN } from './model.js';
import { MATS } from './materials.js';
import { CAT } from './furniture.js';

const LOSS = 1.1, PAINT = ['peinture', 'enduit', 'rayures', 'beton'], NOPLINTH = ['sdb', 'garage'];
const perim = p => p.reduce((s, a, i) => s + dist(a, p[(i + 1) % p.length]), 0);

export function quantities(plan) {
  const m = new Map(), add = (k, g, n, q, u, x = {}) => { if (!(q > 0)) return; const o = m.get(k) || { k, g, n, q: 0, u, ...x }; o.q += q; m.set(k, o); };
  for (const lv of plan.levels) {
    const D = derive(plan, lv), hole = o => o.w * Math.max(0, Math.min(o.o.h, lv.h - (o.o.s || 0)));
    const wall = (w, a) => add('mur.' + w.m, 'Murs', MATS[w.m].n, PAINT.includes(w.m) ? a : a * LOSS, 'm²', { paint: w.m === 'peinture' });
    for (const I of D.rooms) {
      const r = I.room; add('sol.' + r.floor.m, 'Sols', MATS[r.floor.m].n, I.area * LOSS, 'm²'); if (I.out) continue;
      add('plafond', 'Plafonds', 'Peinture', I.area, 'm²', { paint: true }); let pl = 0; const by = new Map();
      I.inner.forEach((a, i) => { const s = I.segs[i], L = dist(a, I.inner[(i + 1) % I.inner.length]), w = r.accent?.[I.edge[i]] || r.wall, os = D.opens.filter(o => o.seg === s); by.set(w, (by.get(w) || 0) + L * lv.h - os.reduce((t, o) => t + hole(o), 0)); pl += L - os.filter(o => OPEN[o.o.type].door).reduce((t, o) => t + o.w, 0); });
      for (const J of I.inside) if (!J.out) { const os = D.opens.filter(o => J.segs.includes(o.seg)); by.set(r.wall, (by.get(r.wall) || 0) + perim(J.outer) * lv.h - os.reduce((t, o) => t + hole(o), 0)); pl += perim(J.outer) - os.filter(o => OPEN[o.o.type].door).reduce((t, o) => t + o.w, 0); } // pièce posée au milieu d'une autre
      for (const [w, a] of by) wall(w, a); if (!NOPLINTH.includes(r.type)) add('plinthe', 'Plinthes', 'Plinthes', pl * LOSS, 'm');
    }
    for (const o of D.opens) if (!['gap', 'passage'].includes(o.o.type) && o.seg.kind !== 'rail') add('ouverture.' + o.o.type, 'Portes et fenêtres', OPEN[o.o.type].n, 1, '');
    const f = plan.facade; add('facade.' + f.m, 'Façade', MATS[f.m].n, D.shell.reduce((s, p) => s + perim(p[0].slice(0, -1)), 0) * lv.h - D.opens.filter(o => o.seg.kind === 'ext').reduce((t, o) => t + hole(o), 0), 'm²');
    for (const t of lv.items) add('meuble.' + t.k, CAT[t.k].stair ? 'Escaliers' : 'Meubles', CAT[t.k].n, 1, '');
  }
  const G = ['Sols', 'Murs', 'Plafonds', 'Plinthes', 'Portes et fenêtres', 'Façade', 'Escaliers', 'Meubles']; return [...m.values()].sort((a, b) => G.indexOf(a.g) - G.indexOf(b.g) || b.q - a.q);
}
export const budget = (plan, L = quantities(plan)) => L.reduce((s, l) => s + l.q * (plan.prix?.[l.k] || 0), 0);
export const litres = l => l.paint ? Math.ceil(l.q * 2 / 10) : 0; // 2 couches, 10 m² par litre
const nf = (v, d) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const qty = l => l.u ? `${nf(l.q, 1)} ${l.u}` : String(l.q), euro = v => nf(v, v % 1 && v < 100 ? 2 : 0) + ' €';
export const NOTE = 'Estimation : 10 % de chutes compris pour les sols, les plinthes et les revêtements muraux autres que la peinture. Plinthes hors salles de bain et garage. Peinture en 2 couches, 10 m² par litre.';
