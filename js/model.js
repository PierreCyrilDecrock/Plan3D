// Modèle de données du plan + géométrie dérivée (murs, contours, ouvertures).
// Unités : mètres. Les pièces sont des polygones tracés à l'axe des murs ; x vers la droite, y vers le bas.
const PC = window.polygonClipping;
export const uid = () => Math.random().toString(36).slice(2, 9);
const r3 = v => Math.round(v * 1000) / 1000;

const F = (m, c) => ({ m, c });
// Types de pièces : nom, sol et murs par défaut
export const TYPES = {
  salon:   { n: 'Salon', f: F('chevron', '#c9a477'), w: F('peinture', '#f1ede4') },
  sejour:  { n: 'Séjour', f: F('chevron', '#c9a477'), w: F('peinture', '#f1ede4') },
  cuisine: { n: 'Cuisine', f: F('carrelage', '#d9d5cc'), w: F('peinture', '#eef0ea') },
  sam:     { n: 'Salle à manger', f: F('parquet', '#c9a477'), w: F('peinture', '#efe9dc') },
  chambre: { n: 'Chambre', f: F('parquet', '#cfae86'), w: F('peinture', '#e6e4de') },
  enfant:  { n: 'Chambre enfant', f: F('parquet', '#d8bd98'), w: F('peinture', '#dfe6e2') },
  sdb:     { n: 'Salle de bain', f: F('carrelage', '#c4c1ba'), w: F('faience', '#eef1ef') },
  wc:      { n: 'WC', f: F('carrelage', '#c4c1ba'), w: F('peinture', '#cfd8d2') },
  entree:  { n: 'Entrée', f: F('carrelage', '#cdc7bb'), w: F('peinture', '#f1ede4') },
  couloir: { n: 'Couloir', f: F('parquet', '#c9a477'), w: F('peinture', '#f3f0e9') },
  bureau:  { n: 'Bureau', f: F('parquet', '#b98f63'), w: F('peinture', '#d5dad3') },
  dressing:{ n: 'Dressing', f: F('parquet', '#cfae86'), w: F('peinture', '#ece7de') },
  buanderie:{ n: 'Buanderie', f: F('carrelage', '#d6d4cf'), w: F('peinture', '#f4f4f1') },
  cellier: { n: 'Cellier', f: F('carrelage', '#cdc7bb'), w: F('peinture', '#f4f4f1') },
  garage:  { n: 'Garage', f: F('beton', '#a9a8a4'), w: F('peinture', '#e9e8e4') },
  terrasse:{ n: 'Terrasse', f: F('deck', '#a97f58'), w: F('peinture', '#ffffff'), out: 1 },
  balcon:  { n: 'Balcon', f: F('pierre', '#c9c4b8'), w: F('peinture', '#ffffff'), out: 1 },
  jardin:  { n: 'Jardin', f: F('gazon', '#6f8f4a'), w: F('peinture', '#ffffff'), out: 1 },
  autre:   { n: 'Pièce', f: F('parquet', '#cfae86'), w: F('peinture', '#f1efe9') },
};
export const isOut = r => !!TYPES[r.type]?.out;

export const OPEN = {
  porte:     { n: 'Porte', w: .83, h: 2.04, s: 0, door: 1 },
  double:    { n: 'Double porte', w: 1.46, h: 2.04, s: 0, door: 1 },
  coulissante:{ n: 'Coulissante', w: .83, h: 2.04, s: 0, door: 1 },
  entree:    { n: "Porte d'entrée", w: .9, h: 2.15, s: 0, door: 1 },
  passage:   { n: 'Passage libre', w: 1.0, h: 2.15, s: 0, door: 1 },
  fenetre:   { n: 'Fenêtre', w: 1.2, h: 1.25, s: .9 },
  fenetre1:  { n: 'Petite fenêtre', w: .6, h: .75, s: 1.3 },
  baie:      { n: 'Baie vitrée', w: 2.4, h: 2.15, s: 0, door: 1 },
  portefen:  { n: 'Porte-fenêtre', w: 1.4, h: 2.15, s: 0, door: 1 },
  garage:    { n: 'Porte de garage', w: 2.4, h: 2.1, s: 0, door: 1 },
  gap:       { n: 'Mur supprimé', w: 1, h: 9, s: 0, door: 1 },
};

export const newLevel = (name, h = 2.5) => ({ id: uid(), name, h, rooms: [], openings: [], items: [] });
export const newPlan = (name = 'Mon plan') => ({ v: 2, id: uid(), name, t: Date.now(), ext: .2, int: .1, facade: F('peinture', '#efece5'), levels: [newLevel('Rez-de-chaussée')] });

/* ---------- géométrie de base ---------- */
export const area = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
export const inPoly = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy; const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; const q = [a[0] + dx * t, a[1] + dy * t]; return { d: dist(p, q), t, q }; };
export const center = p => { // point intérieur le plus éloigné des bords (étiquette)
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  let best = [(x0 + x1) / 2, (y0 + y1) / 2], bd = -1; const N = 12;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const q = [x0 + (x1 - x0) * i / N, y0 + (y1 - y0) * j / N]; if (!inPoly(p, ...q)) continue; let d = 1e9; for (let k = 0; k < p.length; k++) d = Math.min(d, segDist(q, p[k], p[(k + 1) % p.length]).d); d -= .02 * dist(q, [(x0 + x1) / 2, (y0 + y1) / 2]); if (d > bd) { bd = d; best = q; } }
  return best;
};
export const bbox = pts => { const b = [1e9, 1e9, -1e9, -1e9]; for (const [x, y] of pts) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } return b; };
export function clean(p) { // arrondit, retire doublons et points alignés, oriente
  p = p.map(q => [r3(q[0]), r3(q[1])]);
  for (let again = true; again && p.length > 2;) { again = false;
    for (let i = 0; i < p.length; i++) { const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length];
      const cr = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
      if (dist(a, b) < .01 || cr < .004 * Math.max(dist(a, c), .1)) { p.splice(i, 1); again = true; break; } } }
  return area(p) < 0 ? p.reverse() : p;
}
function offset(pts, offs) { // décale vers l'extérieur (offs > 0) avec raccords d'onglet
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n], q = pts[i], r = pts[(i + 1) % n], o0 = offs[(i + n - 1) % n], o1 = offs[i];
    const l0 = dist(p, q) || 1, l1 = dist(q, r) || 1, n0 = [(q[1] - p[1]) / l0, -(q[0] - p[0]) / l0], n1 = [(r[1] - q[1]) / l1, -(r[0] - q[0]) / l1];
    const cr = n0[0] * n1[1] - n0[1] * n1[0];
    if (Math.abs(cr) < .05) { out.push([q[0] + n0[0] * o0, q[1] + n0[1] * o0]); if (Math.abs(o0 - o1) > 1e-4) out.push([q[0] + n1[0] * o1, q[1] + n1[1] * o1]); }
    else out.push([q[0] + (o0 * n1[1] - o1 * n0[1]) / cr, q[1] + (o1 * n0[0] - o0 * n1[0]) / cr]);
  }
  return out;
}
const R = p => p.map(q => [r3(q[0]), r3(q[1])]);
const mp = p => [[R(p)]];
const safe = (f, d) => { try { return f(); } catch (e) { console.warn('clip', e.message); return d; } };
export const union = a => a.length ? safe(() => PC.union(...a), a.flat()) : [];
export const diff = (a, b) => a.length && b.length ? safe(() => PC.difference(a, ...b), a) : a;
export const inter = (a, b) => a.length && b.length ? safe(() => PC.intersection(a, b), []) : [];
export const mpArea = m => m.reduce((s, p) => s + p.reduce((t, r, i) => t + (i ? -1 : 1) * Math.abs(area(r)), 0), 0);
const contains = (big, small) => small.every((p, i) => { const q = small[(i + 1) % small.length]; return inPoly(big, p[0], p[1]) && inPoly(big, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); });

/* ---------- géométrie dérivée d'un niveau ---------- */
export function derive(plan, lv) {
  const rooms = lv.rooms, segs = new Map(), E = .02;
  const all = rooms.flatMap(r => r.p);
  const info = rooms.map(room => {
    const pts = [], edge = [];
    room.p.forEach((a, i) => {
      const b = room.p[(i + 1) % room.p.length], L = dist(a, b), cut = [];
      for (const v of all) { const s = segDist(v, a, b); if (s.d < E && s.t * L > E && s.t * L < L - E && !cut.some(c => Math.abs(c - s.t) * L < E)) cut.push(s.t); }
      for (const t of [0, ...cut.sort((x, y) => x - y)]) { pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); edge.push(i); }
    });
    return { room, pts, edge, out: isOut(room), segs: [] };
  });
  const near = []; // regroupe les sommets quasi confondus
  const kp = q => { let i = near.findIndex(v => dist(v, q) < E); if (i < 0) i = near.push(q) - 1; return i; };
  for (const I of info) I.pts.forEach((a, i) => {
    const b = I.pts[(i + 1) % I.pts.length], ka = kp(a), kb = kp(b), k = ka < kb ? ka + '|' + kb : kb + '|' + ka;
    let s = segs.get(k); if (!s) segs.set(k, s = { k, a, b, L: dist(a, b), dir: [(b[0] - a[0]), (b[1] - a[1])], hosts: [] });
    s.hosts.push({ I, room: I.room, edge: I.edge[i], i }); I.segs.push(s);
  });
  for (const s of segs.values()) {
    s.dir = [s.dir[0] / s.L, s.dir[1] / s.L]; const inn = s.hosts.filter(h => !h.I.out);
    s.kind = inn.length === 0 ? 'rail' : inn.length > 1 ? 'int' : 'ext'; s.t = s.kind === 'ext' ? plan.ext : s.kind === 'int' ? plan.int : 0;
    if (s.kind === 'ext') s.n = [s.dir[1], -s.dir[0]]; // normale vers l'extérieur (pièce orientée positivement)
    if (s.kind === 'ext' && inn[0].I.pts[inn[0].i] !== s.a) s.n = [-s.n[0], -s.n[1]];
  }
  const hi = plan.int / 2, ho = plan.ext - hi; // demi-cloison côté pièce ; le reste du mur extérieur part vers l'extérieur
  for (const s of segs.values()) { const h = s.kind === 'ext' ? (plan.ext - plan.int) / 2 : 0, n = s.n || [0, 0]; s.sh = h; s.ca = [s.a[0] + n[0] * h, s.a[1] + n[1] * h]; s.cb = [s.b[0] + n[0] * h, s.b[1] + n[1] * h]; }
  const indoor = info.filter(I => !I.out);
  for (const I of info) { I.outer = offset(I.pts, I.segs.map(s => s.kind === 'ext' ? ho : s.kind === 'int' ? hi : 0)); I.inner = offset(I.pts, I.segs.map(s => I.out ? s.kind === 'ext' ? -ho : 0 : -hi)); I.net = I.out ? offset(I.pts, I.pts.map(() => -hi)) : I.inner; }
  for (const I of info) { I.inside = info.filter(J => J !== I && Math.abs(area(J.room.p)) < Math.abs(area(I.room.p)) && contains(I.room.p, J.room.p));
    I.innerMP = diff(mp(I.inner), I.inside.map(J => mp(J.outer))); I.floorMP = diff(mp(I.room.p), I.inside.map(J => mp(J.room.p))); I.area = mpArea(I.out ? mp(I.net) : I.innerMP); }
  // ouvertures -> position réelle sur un tronçon de mur
  const opens = [];
  for (const o of lv.openings) {
    const I = info.find(J => J.room.id === o.room); if (!I || o.edge >= I.room.p.length) continue;
    const a = I.room.p[o.edge], b = I.room.p[(o.edge + 1) % I.room.p.length], L = dist(a, b); let best;
    for (let i = 0; i < I.pts.length; i++) if (I.edge[i] === o.edge) { const s0 = dist(a, I.pts[i]), s1 = s0 + I.segs[i].L; const d = o.d < s0 ? s0 - o.d : o.d > s1 ? o.d - s1 : 0; if (!best || d < best.d) best = { d, s0, s1, seg: I.segs[i] }; }
    const m = o.type === 'gap' ? .05 : best.seg.t / 2 + .06, W = Math.min(o.w, best.seg.L - 2 * m); if (W < .2) continue;
    const c = Math.max(best.s0 + m + W / 2, Math.min(best.s1 - m - W / 2, o.d)), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const g = best.seg, gx = g.sh ? g.n[0] * g.sh : 0, gy = g.sh ? g.n[1] * g.sh : 0;
    opens.push({ o, w: W, d: c, u, n: [-u[1], u[0]], x: a[0] + u[0] * c + gx, y: a[1] + u[1] * c + gy, s0: best.s0, s1: best.s1, t: best.seg.t || .06, seg: best.seg, ang: Math.atan2(u[1], u[0]) });
  }
  const shell = union(indoor.map(I => mp(I.outer)));
  let foot = diff(shell, indoor.map(I => I.innerMP));
  const gaps = opens.filter(q => q.o.type === 'gap').map(q => { const g = q.t / 2 + .02, w = q.w / 2 + (q.w > q.seg.L - .13 ? 0 : 0); const c = (s, z) => [q.x + q.u[0] * s + q.n[0] * z, q.y + q.u[1] * s + q.n[1] * z]; return mp([c(-w, -g), c(w, -g), c(w, g), c(-w, g)]); });
  foot = diff(foot, gaps);
  return { rooms: info, segs: [...segs.values()], shell, foot, opens, box: rooms.length ? bbox(all) : null };
}

/* ---------- opérations ---------- */
const nearestEdge = (lv, x, y, max = .3) => { let b; for (const r of lv.rooms) r.p.forEach((a, i) => { const s = segDist([x, y], a, r.p[(i + 1) % r.p.length]); if (s.d < max && (!b || s.d < b.dist - .001)) b = { room: r.id, edge: i, d: dist(a, s.q), dist: s.d }; }); return b; };
export const hostAt = nearestEdge;
// exécute fn en gardant les ouvertures à leur position absolue
export function keepOpenings(plan, lv, fn) {
  const pos = derive(plan, lv).opens.map(q => [q.o, q.x, q.y]); fn();
  lv.openings = pos.map(([o, x, y]) => { const h = nearestEdge(lv, x, y); return h && { ...o, room: h.room, edge: h.edge, d: r3(h.d) }; }).filter(Boolean);
}
export function autoName(lv, type, self) {
  const n = TYPES[type].n, k = lv.rooms.filter(r => r !== self && r.type === type).length;
  return k && !['salon', 'cuisine', 'entree'].includes(type) ? `${n} ${k + 1}` : n;
}
export function setType(lv, room, type) { room.type = type; room.name = autoName(lv, type, room); room.floor = { ...TYPES[type].f }; room.wall = { ...TYPES[type].w }; room.accent = {}; }
export function addRoom(plan, lv, pts) {
  const p = clean(pts); if (p.length < 3 || area(p) < .4) return null;
  const room = { id: uid(), p, type: null, name: '', floor: { ...TYPES.autre.f }, wall: { ...TYPES.autre.w }, accent: {} };
  const cover = lv.rooms.reduce((t, r) => t + overlap(p, r.p), 0);
  if (cover > .02 && cover < area(p) * .85) { const d = diff(mp(p), lv.rooms.map(r => mp(r.p))).map(q => clean(q[0].slice(0, -1))).filter(q => q.length > 2).sort((x, y) => area(y) - area(x)); if (!d.length || area(d[0]) < .4) return null; room.p = d[0]; lv.rooms.push(room); return room; }
  keepOpenings(plan, lv, () => {
    const extra = [], self = mp(p);
    for (const r of lv.rooms) { const A = area(r.p), d = diff(mp(r.p), [self]), a = mpArea(d); if (a > A - .02 || !d.length || a < .3 || d.some(q => q.length > 1)) continue;
      const parts = d.map(q => clean(q[0].slice(0, -1))).filter(q => q.length > 2 && area(q) > .3).sort((x, y) => area(y) - area(x));
      if (!parts.length) continue; r.p = parts[0]; r.accent = {}; for (const q of parts.slice(1)) extra.push({ ...structuredClone(r), id: uid(), p: q, name: r.type ? r.name + ' bis' : '' }); }
    lv.rooms.push(...extra, room);
  });
  return room;
}
export function removeRoom(plan, lv, id) { keepOpenings(plan, lv, () => { lv.rooms = lv.rooms.filter(r => r.id !== id); }); }
// tous les sommets de la ligne de mur continue passant par a-b
export function wallLine(lv, a, b) {
  const L = dist(a, b), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], S = q => (q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1], D = q => Math.abs((q[0] - a[0]) * u[1] - (q[1] - a[1]) * u[0]);
  const es = []; for (const r of lv.rooms) r.p.forEach((p, i) => { const j = (i + 1) % r.p.length, q = r.p[j]; if (D(p) < .02 && D(q) < .02) es.push([Math.min(S(p), S(q)), Math.max(S(p), S(q)), [r, i], [r, j]]); });
  let lo = 0, hi = L; const out = new Map(); for (let ch = true; ch;) { ch = false; for (const e of es) if (!e.u && e[0] < hi - .02 && e[1] > lo + .02) { e.u = ch = true; lo = Math.min(lo, e[0]); hi = Math.max(hi, e[1]); for (const v of [e[2], e[3]]) out.set(v[0].id + ':' + v[1], v); } }
  return { verts: [...out.values()], n: [-u[1], u[0]] };
}
export function moveVerts(lv, verts, dx, dy, base) { // base: positions d'origine ; refuse si une pièce s'écrase
  const old = verts.map(([r, i]) => r.p[i]);
  const A = new Map(verts.map(([r]) => [r, area(r.p)]));
  verts.forEach(([r, i], k) => r.p[i] = [r3(base[k][0] + dx), r3(base[k][1] + dy)]);
  for (const r of A.keys()) if (area(r.p) < .5 || r.p.some((p, i) => dist(p, r.p[(i + 1) % r.p.length]) < .25)) { verts.forEach(([q, i], k) => q.p[i] = old[k]); return false; }
  return true;
}
/* ---------- mesures : une pièce ne change de taille que si on la modifie, ses voisines se décalent ---------- */
export const edgeLen = (I, edge, half = .05) => { const r = I.room.p, n = r.length, a = r[edge], b = r[(edge + 1) % n], p = r[(edge + n - 1) % n], q = r[(edge + 2) % n], conv = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])); return dist(a, b) - (conv(p, a, b) + conv(a, b, q)) * half; };
export const isRect = r => r.p.length === 4 && r.p.every((a, i) => { const b = r.p[(i + 1) % 4]; return Math.abs(a[0] - b[0]) < .005 || Math.abs(a[1] - b[1]) < .005; });
// arêtes repérées par côté pour une pièce rectangulaire : h (haut), d (droite), b (bas), g (gauche)
export const sideEdge = (r, side) => { const c = bbox(r.p), m = { h: q => Math.abs(q[1] - c[1]), b: q => Math.abs(q[1] - c[3]), g: q => Math.abs(q[0] - c[0]), d: q => Math.abs(q[0] - c[2]) }[side]; return r.p.findIndex((a, i) => m(a) < .01 && m(r.p[(i + 1) % r.p.length]) < .01); };
const bx = (a, b, e = .015) => a[0] < b[2] - e && b[0] < a[2] - e && a[1] < b[3] - e && b[1] < a[3] - e;
export function overlap(p, q) { if (!bx(bbox(p), bbox(q))) return 0; return mpArea(inter(mp(p), mp(q))); }
const touching = (P, Q, v) => P.some((a, i) => { const b = P[(i + 1) % P.length], L = dist(a, b), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; if (v && u[1] * v[0] - u[0] * v[1] <= .3 * Math.hypot(...v)) return false; const S = q => (q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1], Dd = q => Math.abs((q[0] - a[0]) * u[1] - (q[1] - a[1]) * u[0]); return Q.some((c, j) => { const d = Q[(j + 1) % Q.length]; return Dd(c) < .03 && Dd(d) < .03 && Math.min(L, Math.max(S(c), S(d))) - Math.max(0, Math.min(S(c), S(d))) > .05 && (d[0] - c[0]) * u[0] + (d[1] - c[1]) * u[1] < 0; }); });
export const wallFree = (lv, room, k) => { const n = room.p.length, a = room.p[k], b = room.p[(k + 1) % n]; const only = [a, b, [(a[0] + b[0]) / 2 - (b[1] - a[1]) * .01, (a[1] + b[1]) / 2 + (b[0] - a[0]) * .01]]; return !lv.rooms.some(r => r !== room && touching(only, r.p, [b[1] - a[1], -(b[0] - a[0])])); };
// déplace le mur k de la pièce du vecteur v ; les pièces collées derrière suivent, intactes
export function pushWall(plan, lv, room, k, v) {
  const n = room.p.length, old = lv.rooms.map(r => r.p.map(q => [...q])), Oi = lv.items.map(t => [t.x, t.y]), P0 = room.p.map(q => [...q]), k2 = (k + 1) % n, A = area(P0);
  const own = lv.openings.filter(o => o.room === room.id).map(o => { const a = P0[o.edge], b = P0[(o.edge + 1) % n], L = dist(a, b); return [o, a[0] + (b[0] - a[0]) / L * o.d, a[1] + (b[1] - a[1]) / L * o.d]; });
  const w = [P0[k], P0[k2]], out = [w[1][1] - w[0][1], -(w[1][0] - w[0][0])], set = new Set(), line = [w[0], w[1], [(w[0][0] + w[1][0]) / 2 - out[0] * .01, (w[0][1] + w[1][1]) / 2 - out[1] * .01]];
  for (const i of [k, k2]) room.p[i] = [r3(P0[i][0] + v[0]), r3(P0[i][1] + v[1])];
  const bad = area(room.p) < .3 || area(room.p) * A < 0 || room.p.some((a, i) => { const b = room.p[(i + 1) % n], c = P0[i], d = P0[(i + 1) % n]; return dist(a, b) < .3 || (b[0] - a[0]) * (d[0] - c[0]) + (b[1] - a[1]) * (d[1] - c[1]) <= 0; }); if (bad) { room.p = P0; return false; }
  const dir = out[0] * v[0] + out[1] * v[1] >= 0 ? v : [-v[0], -v[1]], add = r => { if (r !== room && !set.has(r)) { set.add(r); return true; } };
  const inside = lv.rooms.filter(r => r !== room && contains(P0, r.p)); for (const r of lv.rooms) if (r !== room && !inside.includes(r) && touching(line, r.p, out)) add(r);
  const at = new Map(lv.rooms.map((r, i) => [r, old[i]])), pos = r => set.has(r) ? at.get(r).map(q => [q[0] + v[0], q[1] + v[1]]) : r === room ? room.p : at.get(r);
  for (let ch = true, g = 0; ch && g < 60; g++) { ch = false; for (const m of [...set]) for (const r of lv.rooms) if (!set.has(r) && r !== room && !inside.includes(r) && (touching(at.get(m), at.get(r), dir) || overlap(pos(m), at.get(r)) > Math.max(.02, overlap(at.get(m), at.get(r)) + .01)) && add(r)) ch = true; for (const r of lv.rooms) if (r !== room && !set.has(r) && !inside.includes(r) && overlap(room.p, at.get(r)) > Math.max(.02, overlap(P0, at.get(r)) + .01) && add(r)) ch = true; }
  for (const r of set) r.p = pos(r).map(q => [r3(q[0]), r3(q[1])]);
  lv.items.forEach((t, i) => { const [x, y] = Oi[i], m = [...set].find(r => inPoly(at.get(r), x, y)); if (m) { t.x = r3(x + v[0]); t.y = r3(y + v[1]); } else if (inPoly(P0, x, y) && segDist([x, y], w[0], w[1]).d < Math.max(t.w, t.d) / 2 + .15) { t.x = r3(x + v[0]); t.y = r3(y + v[1]); } });
  for (const [o, x, y] of own) { const a = room.p[o.edge], b = room.p[(o.edge + 1) % n], L = dist(a, b); o.d = r3(Math.max(0, Math.min(L, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / L))); }
  return true;
}
// impose la mesure intérieure d'un mur ; c'est le côté libre qui bouge
export function setEdgeLen(plan, lv, room, edge, len) {
  const n = room.p.length, a = room.p[edge], b = room.p[(edge + 1) % n], L = dist(a, b), dl = len - edgeLen({ room }, edge, plan.int / 2), u = [(b[0] - a[0]) / L * dl, (b[1] - a[1]) / L * dl]; if (Math.abs(dl) < .0005) return true;
  const end = (edge + 1) % n, start = (edge + n - 1) % n, fe = wallFree(lv, room, end), fs = wallFree(lv, room, start), pos = u[0] / dl + u[1] / dl > 0; // à égalité, le côté droit ou bas bouge
  const useEnd = fe !== fs ? fe : pos; return useEnd ? pushWall(plan, lv, room, end, u) : pushWall(plan, lv, room, start, [-u[0], -u[1]]);
}
export const SIZES = { salon: [4.5, 4], sejour: [6, 5], cuisine: [3.5, 3], sam: [4, 3.5], chambre: [3.5, 3.2], enfant: [3.2, 3], sdb: [2.6, 2.2], wc: [1, 1.8], entree: [2, 2.5], couloir: [4, 1.2], bureau: [3, 2.8], dressing: [2, 1.8], buanderie: [2.2, 2], cellier: [2.2, 2], garage: [3.2, 5.8], terrasse: [5, 3], balcon: [3.5, 1.4], jardin: [8, 6], autre: [3, 3] };
const rectP = (x, y, w, h) => [[r3(x), r3(y)], [r3(x + w), r3(y)], [r3(x + w), r3(y + h)], [r3(x), r3(y + h)]];
const fits = (lv, p, skip) => !lv.rooms.some(r => r !== skip && overlap(p, r.p) > .02);
// espace vide entre un côté de la pièce et la pièce d'en face
export function gapBeside(lv, room, side) { const b = bbox(room.p), hz = side === 'g' || side === 'd', s = side === 'd' || side === 'b' ? 1 : -1, e = side === 'd' ? b[2] : side === 'g' ? b[0] : side === 'b' ? b[3] : b[1]; let g = 9; for (const r of lv.rooms) { if (r === room) continue; const c = bbox(r.p), ov = hz ? Math.min(b[3], c[3]) - Math.max(b[1], c[1]) : Math.min(b[2], c[2]) - Math.max(b[0], c[0]); if (ov < .3) continue; const d = s > 0 ? (hz ? c[0] : c[1]) - e : e - (hz ? c[2] : c[3]); if (d > -.05 && d < g) g = d; } if (g < .5 || g > 8.9) return null; const p = side === 'd' ? rectP(e, b[1], g, b[3] - b[1]) : side === 'g' ? rectP(e - g, b[1], g, b[3] - b[1]) : side === 'b' ? rectP(b[0], e, b[2] - b[0], g) : rectP(b[0], e - g, b[2] - b[0], g); return fits(lv, p) ? p : null; }
// place une pièce de taille intérieure w x h contre une autre, sans jamais la recouvrir
export function placeRect(plan, lv, w, h, ref, side) {
  const W = w + plan.int, H = h + plan.int; if (!lv.rooms.length) { const i = plan.levels.indexOf(lv), u = i > 0 && plan.levels[i - 1].rooms.filter(r => !isOut(r)); if (u?.length) { const b = bbox(u.flatMap(r => r.p)), q = u.flatMap(r => r.p).filter(p => Math.abs(p[1] - b[1]) < .05).sort((a, c) => a[0] - c[0])[0]; return rectP(q[0], b[1], W, H); } return rectP(0, 0, W, H); }
  const all = bbox(lv.rooms.flatMap(r => r.p)); let best; const xs = [...new Set(lv.rooms.flatMap(r => r.p.map(p => p[0])))], ys = [...new Set(lv.rooms.flatMap(r => r.p.map(p => p[1])))];
  for (const r of ref && side ? [ref] : lv.rooms) { const b = bbox(r.p); for (const s of side ? [side] : ['d', 'b', 'g', 'h']) { const hz = s === 'd' || s === 'g', lo = hz ? b[1] : b[0], hi = hz ? b[3] : b[2], sz = hz ? H : W, al = [lo, hi - sz, ...(hz ? ys : xs).flatMap(v => [v, v - sz])].filter(v => v < hi - .6 && v + sz > lo + .6);
      al.forEach((v, i) => { const p = hz ? rectP(s === 'd' ? b[2] : b[0] - W, v, W, H) : rectP(v, s === 'b' ? b[3] : b[1] - H, W, H); if (!fits(lv, p)) return; const c = bbox(p), grow = (Math.max(all[2], c[2]) - Math.min(all[0], c[0])) * (Math.max(all[3], c[3]) - Math.min(all[1], c[1])), sc = side ? i * .1 + Math.abs(v - lo) * .5 : grow + (r === ref ? -1.5 : 0) + i * .02; if (!best || sc < best.sc) best = { sc, p }; }); } }
  return best ? best.p : ref && side ? placeRect(plan, lv, w, h, ref) : rectP(all[2], all[1], W, H);
}
export function newRoom(plan, lv, p, type) { const room = { id: uid(), p: clean(p), type: null, name: '', floor: { ...TYPES.autre.f }, wall: { ...TYPES.autre.w }, accent: {} }; lv.rooms.push(room); if (type) setType(lv, room, type); return room; }
// après un déplacement : écarte les chevauchements et recolle les petits vides
export function settle(lv, room) {
  const others = lv.rooms.filter(r => r !== room), A = Math.abs(area(room.p)), ov = p => others.reduce((s, r) => s + (contains(r.p, p) ? 0 : overlap(p, r.p)), 0), mv = (dx, dy) => room.p.map(q => [r3(q[0] + dx), r3(q[1] + dy)]); let o0 = ov(room.p); const xs = others.flatMap(r => r.p.map(q => q[0])), ys = others.flatMap(r => r.p.map(q => q[1])), b = bbox(room.p);
  const DX = [0, ...xs.flatMap(x => [x - b[0], x - b[2]])], DY = [0, ...ys.flatMap(y => [y - b[1], y - b[3]])]; let best = null;
  if (o0 > .01) { const lim = Math.hypot(b[2] - b[0], b[3] - b[1]) + 1, c = []; for (const x of DX) for (const y of DY) { const d = Math.hypot(x, y); if (d > 0 && d < lim) c.push([d, x, y]); } c.sort((a, z) => a[0] - z[0]); for (const [, x, y] of c.slice(0, 400)) if (ov(mv(x, y)) < .01) { best = [x, y]; break; } }
  else if (!others.some(r => touching(room.p, r.p))) { const c = []; for (const x of DX) if (Math.abs(x) < .4) for (const y of DY) if (Math.abs(y) < .4 && (x || y)) c.push([Math.hypot(x, y), x, y]); c.sort((a, z) => a[0] - z[0]); for (const [, x, y] of c) { const p = mv(x, y); if (ov(p) < .01 && others.some(r => touching(p, r.p))) { best = [x, y]; break; } } }
  if (best) { room.p = mv(...best); } void A; return best || [0, 0];
}
export function rotateRoom(plan, lv, room) { const b = bbox(room.p), T = ([x, y]) => [r3(b[0] + (b[3] - y)), r3(b[1] + (x - b[0]))], its = lv.items.filter(t => inPoly(room.p, t.x, t.y)); room.p = room.p.map(T); for (const t of its) { [t.x, t.y] = T([t.x, t.y]); t.rot = r3(t.rot + Math.PI / 2); } moveContents(settle(lv, room), its); }
export const moveContents = ([dx, dy], its) => { for (const t of its) { t.x = r3(t.x + dx); t.y = r3(t.y + dy); } };
export function toL(room) { const b = bbox(room.p), w = b[2] - b[0], h = b[3] - b[1], cx = r3(b[0] + w * .55), cy = r3(b[1] + h * .55); room.p = [[b[0], b[1]], [b[2], b[1]], [b[2], cy], [cx, cy], [cx, b[3]], [b[0], b[3]]]; room.accent = {}; }
// les anciens plans mesuraient le mur extérieur à l'axe : on garde les mesures intérieures affichées
export function migrate(plan) {
  if (plan.v >= 2) return plan; const h = (plan.ext - plan.int) / 2;
  for (const lv of plan.levels) { const D = derive(plan, lv), op = D.opens.map(q => [q.o, q.x - (q.seg.sh ? q.seg.n[0] * q.seg.sh : 0), q.y - (q.seg.sh ? q.seg.n[1] * q.seg.sh : 0)]); const np = D.rooms.map(I => { if (I.out) return I.room.p; const o = I.room.p.map((_, e) => I.segs.some((s, i) => I.edge[i] === e && s.kind === 'int') ? 0 : -h); return offset(I.room.p, o).map(q => [r3(q[0]), r3(q[1])]); }); D.rooms.forEach((I, i) => { if (np[i].length === I.room.p.length) I.room.p = np[i]; });
    lv.openings = op.map(([o, x, y]) => { const e = nearestEdge({ rooms: lv.rooms.filter(r => r.id === o.room) }, x, y) || nearestEdge(lv, x, y); return e && { ...o, room: e.room, edge: e.edge, d: r3(e.d) }; }).filter(Boolean); }
  plan.v = 2; return plan;
}

// accroche un meuble au mur le plus proche : renvoie {x,y,rot} ou null
export function snapToWall(D, w, d, x, y, max = .35, rot = null) {
  let best; for (const I of D.rooms) { if (I.out || !inPoly(I.room.p, x, y)) continue;
    const P = I.inner; P.forEach((a, i) => { const b = P[(i + 1) % P.length], L = dist(a, b); if (L < .25) return; const s = segDist([x, y], a, b), g = s.d - d / 2; if (s.t <= 0 || s.t >= 1) return;
      if (g < max && (!best || g < best.g)) { const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-u[1], u[0]]; let t = s.t * L; if (L > w) t = Math.max(w / 2, Math.min(L - w / 2, t)); else t = L / 2;
        best = { g, x: r3(a[0] + u[0] * t + n[0] * (d / 2 + .005)), y: r3(a[1] + u[1] * t + n[1] * (d / 2 + .005)), rot: Math.atan2(u[1], u[0]) }; } }); }
  return best || null;
}
export const itemPoly = (it, g = 0) => { const c = Math.cos(it.rot), s = Math.sin(it.rot), w = it.w / 2 + g, d = it.d / 2 + g; return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, y]) => [it.x + x * c - y * s, it.y + x * s + y * c]); };
export const hitItem = (it, x, y, g = 0) => { const c = Math.cos(it.rot), s = Math.sin(it.rot), dx = x - it.x, dy = y - it.y; return Math.abs(dx * c + dy * s) <= it.w / 2 + g && Math.abs(-dx * s + dy * c) <= it.d / 2 + g; };
export const toMP = mp;
