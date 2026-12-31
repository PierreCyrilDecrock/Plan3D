// Dossier PDF : plans cotés et meublés à l'échelle, surfaces, ouvertures, quantités.
import { Pdf } from './pdf.js';
import { viewOf, fmt } from './plan2d.js';
import { ready } from './sprites.js';
import { OPEN } from './model.js';
import { quantities, qty, litres, budget, euro, NOTE } from './quantities.js';

const SCALES = [50, 75, 100, 125, 150, 200, 250, 500, 1000], SIZE = { A4: [210, 297], A3: [297, 420] }, U = .6, PT = 72 / 25.4;
export async function dossier(plan, format = 'A4') {
  const vs = plan.levels.map((l, i) => l.rooms.length ? viewOf(plan, i) : null).filter(Boolean); if (!vs.length) return null; await ready(plan.levels.flatMap(l => l.items));
  // échelle : la plus grande qui fait tenir tous les niveaux, en portrait ou en paysage
  const e = plan.ext - plan.int / 2, M = 10, FOOT = 17, COTE = 11, w = Math.max(...vs.map(v => v.D().box[2] - v.D().box[0])) + 2 * e, h = Math.max(...vs.map(v => v.D().box[3] - v.D().box[1])) + 2 * e, [a, b] = SIZE[format]; let sc, W, H;
  for (sc of SCALES) { const m = 1000 / sc, ok = (x, y) => w * m + COTE * 1.4 <= x - 2 * M && h * m + COTE * 1.4 <= y - 2 * M - FOOT; if (ok(b, a) && w >= h) { [W, H] = [b, a]; break; } if (ok(a, b)) { [W, H] = [a, b]; break; } if (ok(b, a)) { [W, H] = [b, a]; break; } } W ??= b; H ??= a;
  const pdf = new Pdf(plan.name), mm = 1000 / sc, s = mm * PT / U, date = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }), txt = (g, t, x, y, z, bold, al = 'left', c = '#16191a') => { g.font = `${bold ? 700 : 400} ${z}px x`; g.textAlign = al; g.textBaseline = 'alphabetic'; g.fillStyle = c; g.fillText(t, x, y); };
  const foot = (g, title, scaled) => { const [W, H] = [g.W, g.H]; g.reset(); g.area(0, 0, PT); const y = H - M - 9; g.strokeStyle = '#16191a'; g.lineWidth = .3; g.beginPath(); g.moveTo(M, y - 4); g.lineTo(W - M, y - 4); g.stroke(); txt(g, plan.name, M, y + 1.500, 4.2, 1); txt(g, title, M, y + 6.5, 3.2, 0, 'left', '#5f6566'); txt(g, date, W - M, y + 6.5, 3, 0, 'right', '#5f6566'); if (!scaled) return; txt(g, `Échelle 1:${sc}`, W - M, y + 1.5, 4.2, 1, 'right');
    const n = [1, 2, 5, 10, 20].find(v => v * mm >= 18) || 50, x = W / 2 - n * mm / 2; g.strokeRect(x, y - .5, n * mm, 1.6); g.fillStyle = '#16191a'; g.fillRect(x, y - .5, n * mm / 2, 1.6); txt(g, '0', x, y + 4.6, 2.6, 0, 'center'); txt(g, n + ' m', x + n * mm, y + 4.6, 2.6, 0, 'center'); txt(g, 'Imprimer en taille réelle (100 %)', W / 2, y + 8, 2.6, 0, 'center', '#5f6566'); };
  for (const v of vs) for (const kind of ['cotes', 'meubles']) {
    const g = pdf.page(W, H), B = v.D().box, aw = W - 2 * M, ah = H - 2 * M - FOOT, pw = (B[2] - B[0] + 2 * e) * mm, ph = (B[3] - B[1] + 2 * e) * mm; g.area(M, M, U); v.W = aw * PT / U; v.H = ah * PT / U; v.v = { s, x: B[0] - e - ((aw - pw + COTE) / 2) / mm, y: B[1] - e - ((ah - ph + COTE) / 2) / mm };
    v.draw(g, { clean: 1, light: 1, p: 1, bare: kind === 'cotes', dims: kind === 'cotes' }); foot(g, `${v.lv.name}, ${kind === 'cotes' ? 'cotes intérieures en mètres' : 'plan meublé'}`, true);
  }
  // tableaux
  const [TW, TH] = SIZE.A4; let g, y; const top = t => { g = pdf.page(TW, TH); g.area(0, 0, PT); y = M + 8; txt(g, t, M + 5, y, 6, 1); y += 9; }, need = (n, t) => { if (y + n > TH - M - FOOT) { foot(g, 'Suite page suivante', false); top(t); } };
  const row = (cs, bold, line = true) => { for (const [t, x, al] of cs) txt(g, t, x, y, 3.5, bold, al || 'left'); if (line) { g.strokeStyle = '#dcdcd6'; g.lineWidth = .2; g.beginPath(); g.moveTo(M + 5, y + 1.8); g.lineTo(TW - M - 5, y + 1.8); g.stroke(); } y += 6; }, L = M + 5, R = TW - M - 5, head = t => { y += 3; txt(g, t, L, y, 4.2, 1, 'left', '#2447e6'); y += 6.5; };
  const T1 = 'Surfaces et ouvertures'; top(T1); let tot = 0; for (const v of vs) { need(20, T1); head(v.lv.name + `, hauteur ${fmt(v.lv.h)} m`); for (const I of v.D().rooms) { need(8, T1); if (!I.out) tot += I.area; row([[(I.room.name || 'Pièce') + (I.out ? ' (extérieur)' : ''), L], [fmt(I.area, 1) + ' m²', R, 'right']]); } } need(10, T1); row([['Surface intérieure totale', L], [fmt(tot, 1) + ' m²', R, 'right']], 1); y += 2;
  const os = new Map(); for (const v of vs) for (const o of v.D().opens) { if (o.o.type === 'gap') continue; const k = [o.o.type, o.w.toFixed(2), o.o.h.toFixed(2), (o.o.s || 0).toFixed(2)].join('|'); os.set(k, (os.get(k) || 0) + 1); }
  if (os.size) { need(20, T1); head('Portes et fenêtres (largeur × hauteur)'); for (const [k, n] of [...os].sort()) { const [t, ow, oh, al] = k.split('|'); need(8, T1); row([[`${n} × ${OPEN[t].n}`, L], [`${fmt(+ow)} × ${fmt(+oh)} m${+al ? `, allège ${fmt(+al)} m` : ''}`, R, 'right']]); } } foot(g, T1, false);
  const Q = quantities(plan), T2 = 'Quantités et budget', B = budget(plan, Q); top(T2); let gr; for (const l of Q) { if (l.g !== gr) { need(20, T2); head(gr = l.g); } need(8, T2); const p = plan.prix?.[l.k]; row([[l.n + (l.paint ? ` (environ ${litres(l)} L)` : ''), L], [qty(l), p ? 125 : R, 'right'], ...(p ? [[`${euro(p)}${l.u ? ' / ' + l.u : ''}`, 155, 'right'], [euro(l.q * p), R, 'right']] : [])]); }
  if (B) { need(12, T2); y += 2; row([['Total des lignes avec un prix', L], [euro(B), R, 'right']], 1); } need(16, T2); y += 2; const ws = NOTE.split(' '); let ln = ''; g.font = '400 2.9px x'; for (const q of [...ws, null]) { if (q !== null && g.measureText(ln + ' ' + q).width < R - L) ln += (ln ? ' ' : '') + q; else { txt(g, ln, L, y, 2.9, 0, 'left', '#5f6566'); y += 4; ln = q; } } foot(g, T2, false);
  return { blob: await pdf.blob(), scale: sc, pages: pdf.pages.length };
}
