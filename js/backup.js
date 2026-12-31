// Sauvegarde des plans en fichier : écriture, relecture et contrôle du contenu.
// Un fichier peut venir de n'importe où : on ne garde que les champs connus, avec des valeurs plausibles.
import { TYPES, OPEN, uid, area, clean } from './model.js';
import { MATS } from './materials.js';
import { CAT } from './furniture.js';
import { STYLES } from './auto.js';

const APP = 'plan3d', own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
const num = (v, a, b, d) => typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d;
const text = (v, d) => (typeof v === 'string' ? v.trim().slice(0, 60) : '') || d;
const list = (v, max = 5000) => Array.isArray(v) ? v.slice(0, max).filter(q => q && typeof q === 'object') : [];
const color = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const mat = (v, d) => v && own(MATS, v.m) && color(v.c) ? { m: v.m, c: v.c } : d && { ...d };
const mats = (o, ok) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => ok(k)).map(([k, v]) => [k, mat(v)]).filter(q => q[1]));
const ids = () => { const seen = new Set(); return v => { const id = typeof v === 'string' && /^[a-z0-9]{3,16}$/i.test(v) && !seen.has(v) ? v : uid(); seen.add(id); return id; }; };

function cleanPlan(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.levels)) return null;
  const id = ids(), levels = list(p.levels, 20).map((l, i) => {
    const map = new Map(), rooms = [];
    for (const r of list(l.rooms, 500)) {
      const pts = (Array.isArray(r.p) ? r.p : []).slice(0, 200); if (!pts.every(q => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1]) && Math.abs(q[0]) < 1e4 && Math.abs(q[1]) < 1e4)) continue;
      const poly = pts.map(q => [q[0], q[1]]); if (clean(poly).length < 3 || Math.abs(area(poly)) < .1) continue;
      const type = own(TYPES, r.type) ? r.type : null, T = TYPES[type || 'autre'], n = { id: id(r.id), p: poly, type, name: text(r.name, type ? T.n : ''), floor: mat(r.floor, T.f), wall: mat(r.wall, T.w), accent: mats(r.accent, k => /^\d+$/.test(k) && +k < poly.length) };
      map.set(r.id, n); rooms.push(n);
    }
    const openings = list(l.openings).filter(o => own(OPEN, o.type) && map.has(o.room) && Number.isInteger(o.edge) && o.edge >= 0 && o.edge < map.get(o.room).p.length).map(o => {
      const t = OPEN[o.type], n = { id: id(o.id), type: o.type, room: map.get(o.room).id, edge: o.edge, d: num(o.d, 0, 1e4, 0), w: num(o.w, .2, 100, t.w), h: num(o.h, .2, 9, t.h), s: num(o.s, 0, 4, t.s) };
      if (o.fh) n.fh = 1; if (o.fv) n.fv = 1; if (Number.isFinite(o.open)) n.open = num(o.open, 0, 3, 0); if (['laque', 'bois', 'metal'].includes(o.m)) n.m = o.m; if (color(o.c)) n.c = o.c; return n;
    });
    const items = list(l.items).filter(t => own(CAT, t.k) && Number.isFinite(t.x) && Number.isFinite(t.y)).map(t => {
      const c = CAT[t.k], n = { id: id(t.id), k: t.k, x: num(t.x, -1e4, 1e4), y: num(t.y, -1e4, 1e4), rot: num(t.rot, -1e3, 1e3, 0), w: num(t.w, .01, 15, c.s[0]), d: num(t.d, .01, 15, c.s[1]), h: num(t.h, 0, 9, c.s[2]), m: mats(t.m, k => own(c.m, k) || own(c.x || {}, k)) };
      if (Number.isFinite(t.y0)) n.y0 = num(t.y0, 0, 5); return n;
    });
    return { id: id(l.id), name: text(l.name, i ? 'Étage ' + i : 'Rez-de-chaussée'), h: num(l.h, 2, 6, 2.5), rooms, openings, items };
  });
  if (!levels.length) return null;
  const out = { v: p.v >= 2 ? 2 : 1, id: id(p.id), name: text(p.name, 'Plan importé'), t: num(p.t, 0, Date.now(), Date.now()), ext: num(p.ext, .05, 1, .2), int: num(p.int, .03, .5, .1), facade: mat(p.facade, { m: 'peinture', c: '#efece5' }), levels };
  if (own(STYLES, p.style)) out.style = p.style;
  if (typeof p.of === 'string' && /^[a-z0-9]{3,16}$/i.test(p.of)) out.of = p.of; // plan d'origine d'une variante
  const prix = Object.entries(p.prix && typeof p.prix === 'object' ? p.prix : {}).filter(([k, v]) => /^[a-z]+(\.[a-z0-9]+)?$/i.test(k) && Number.isFinite(v) && v > 0 && v < 1e7); if (prix.length) out.prix = Object.fromEntries(prix.slice(0, 300)); return out;
}

const strip = ({ dirty, example, ...p }) => p;
export const pack = plans => new Blob([JSON.stringify({ app: APP, v: 1, date: new Date().toISOString(), plans: plans.map(strip) })], { type: 'application/json' });
// renvoie les plans valides du fichier ; tableau vide si ce n'est pas une sauvegarde
export function unpack(str) { let j; try { j = JSON.parse(str); } catch { return []; } return list(j?.app === APP ? j.plans : [j], 500).map(cleanPlan).filter(Boolean); }
// ajoute les plans lus à ceux déjà présents, sans jamais en remplacer un ; renvoie [plan à ouvrir, nombre d'ajouts]
export function merge(store, plans) {
  const same = (a, b) => { const f = p => JSON.stringify({ ...cleanPlan(p), t: 0 }); return f(a) === f(b); };
  let first = null, n = 0; for (const p of plans) { const old = store[p.id]; if (old && same(old, p)) { first ||= old; continue; } if (old) { p.id = uid(); p.name = p.name.slice(0, 50) + ' (importé)'; } store[p.id] = p; first = n ? first : p; n++; } return [first, n];
}
export const fileName = (s, ext) => `${s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40) || 'plan'}.${ext}`;
