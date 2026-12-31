// Contrôle de l'aménagement : meubles qui se chevauchent, gênent une porte, traversent un mur ou surplombent un escalier.
import { itemPoly, inPoly } from './model.js';
import { CAT, stairPath } from './furniture.js';

const { min, max, abs, hypot, cos, sin } = Math;
const TABLES = ['table', 'tableron', 'bureau', 'ilot', 'tablejardin', 'tableronde', 'kbas'], SEATS = ['chaise', 'chaiserem', 'chaisebur', 'tabouret'], LEAVES = { plante: .55, ficus: .55, arbre: .3 };
// profondeur de recouvrement de deux polygones convexes (0 s'ils sont séparés)
function depth(A, B) { let best = 1e9; for (const P of [A, B]) for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], l = hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) continue; const n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l], pr = Q => { let lo = 1e9, hi = -1e9; for (const q of Q) { const d = q[0] * n[0] + q[1] * n[1]; lo = min(lo, d); hi = max(hi, d); } return [lo, hi]; }, p = pr(A), q = pr(B), o = min(p[1], q[1]) - max(p[0], q[0]); if (o <= 0) return 0; best = min(best, o); } return best; }
const cross = (a, b, c, d) => { const s = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };
const thin = t => !!CAT[t.k].w && t.d <= .16, name = t => CAT[t.k].n.toLowerCase();
const local = (t, x0, z0, x1, z1) => { const c = cos(t.rot), s = sin(t.rot); return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => [t.x + x * c - z * s, t.y + x * s + z * c]); };

// volumes occupés par un meuble : [polygone au sol, bas, haut]
function solids(t, H, up) {
  const c = CAT[t.k], y = c.ceil ? H - t.h : t.y0 || 0, k = LEAVES[t.k];
  if (c.stair) return stairPath(t.k, t.w, t.d, up).steps.map(q => { let p; if (q.k === 'r') { const sd = abs(sin(q.a)) > .5, w = (sd ? q.d : q.w) / 2, d = (sd ? q.w : q.d) / 2; p = local(t, q.x - w, q.z - d, q.x + w, q.z + d); } else { const o = a => { const m = q.o ? 1 : 1 / max(abs(cos(a)), abs(sin(a))); return [q.x + cos(a) * q.r * m, q.z + sin(a) * q.r * m]; }, C = cos(t.rot), S = sin(t.rot); p = [[q.x, q.z], o(q.a0), o((q.a0 + q.a1) / 2), o(q.a1)].map(([x, z]) => [t.x + x * C - z * S, t.y + x * S + z * C]); } return [p, max(0, q.y - .25), q.y + 1.9]; });
  if (t.k === 'angle') { const b = min(.95, t.d), s = (t.w - .4) / 3 + .25; return [[local(t, -t.w / 2, -t.d / 2, t.w / 2, -t.d / 2 + b), y, y + t.h], [local(t, t.w / 2 - s, -t.d / 2, t.w / 2, t.d / 2), y, y + t.h]]; }
  return [[itemPoly(k ? { ...t, w: t.w * k, d: t.d * k } : t), y, y + t.h]];
}
// une chaise rangée sous une table est normale, sauf si elle est en plein milieu
const tucked = (a, b) => { const [s, t] = SEATS.includes(a.k) ? [a, b] : [b, a]; return SEATS.includes(s.k) && TABLES.includes(t.k) && !inPoly(itemPoly(t, -min(.28, min(t.w, t.d) * .3)), s.x, s.y); };

// renvoie une Map : id du meuble -> { t: message, door: gêne une ouverture }
export function conflicts(plan, lv, D) {
  const out = new Map(), idx = plan.levels.indexOf(lv), up = lv.h + .28, put = (t, m, door = false) => { if (!out.has(t.id)) out.set(t.id, { t: m, door }); };
  const L = lv.items.filter(t => !CAT[t.k].flat).map(t => ({ t, c: CAT[t.k], thin: thin(t), s: solids(t, lv.h, up) }));
  const zones = []; for (const o of D.opens) { const k = o.o.type; if (!['porte', 'entree', 'double', 'coulissante', 'passage', 'portefen'].includes(k)) continue; const sv = o.o.fv ? -1 : 1, z = (s, l) => { const a = s * o.t / 2, b = s * (o.t / 2 + l), w = o.w / 2; return [[-w, a], [w, a], [w, b], [-w, b]].map(([x, y]) => [o.x + o.u[0] * x + o.n[0] * y, o.y + o.u[1] * x + o.n[1] * y]); }; const swing = k === 'porte' || k === 'entree' ? o.w * .9 : k === 'double' || k === 'portefen' ? o.w / 2 * .9 : .35; zones.push([z(sv, swing), k], [z(-sv, .35), k]); }
  const below = idx > 0 ? plan.levels[idx - 1].items.filter(t => CAT[t.k].stair).map(t => itemPoly(t)) : [], walls = D.foot.flat();
  for (const { t, c, thin: th, s } of L) {
    if (!c.ceil && !c.stair && !th && (t.y0 || 0) < 2) for (const [z, k] of zones) if (s.some(q => depth(q[0], z) > .08)) { put(t, k === 'portefen' ? 'Bloque une porte-fenêtre' : k === 'passage' ? 'Bloque un passage' : 'Bloque une porte', true); break; }
    if (!c.ceil && !LEAVES[t.k]) { const p = itemPoly(t, -min(.04, t.d / 3)); if (walls.some(r => r.some((a, i) => { const b = r[(i + 1) % r.length]; return p.some((q, j) => cross(a, b, q, p[(j + 1) % 4])); }))) put(t, 'Traverse un mur'); }
    if (!c.ceil && !c.stair && !th && below.some(b => s.some(q => depth(q[0], b) > .1))) put(t, 'Au-dessus du vide de l’escalier');
  }
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (a.thin || b.thin || (a.c.ceil && (b.c.ceil || b.c.stair)) || (b.c.ceil && a.c.stair) || hypot(a.t.x - b.t.x, a.t.y - b.t.y) > (hypot(a.t.w, a.t.d) + hypot(b.t.w, b.t.d)) / 2) continue; if (tucked(a.t, b.t)) continue; if (a.s.some(p => b.s.some(q => min(p[2], q[2]) - max(p[1], q[1]) > .03 && depth(p[0], q[0]) > .05))) { put(a.t, 'Chevauche : ' + name(b.t)); put(b.t, 'Chevauche : ' + name(a.t)); } }
  return out;
}
