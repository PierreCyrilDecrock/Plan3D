// Matériaux procéduraux : couleur, relief et rugosité calculés, sans aucune image externe.
import * as T from '../vendor/three.module.min.js';

/* bruit périodique */
const LAT = new Float32Array(65536); { let s = 7; for (let i = 0; i < 65536; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; LAT[i] = s / 0x7fffffff; } }
const lat = (x, y) => LAT[((x * 73 + y * 179 + (x * y) % 251) & 65535)];
function noise(u, v, px, py) { // u,v dans [0,1), px/py = nombre de cellules
  const x = u * px, y = v * py, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = ((xi % px) + px) % px, b = (a + 1) % px, c = ((yi % py) + py) % py, d = (c + 1) % py;
  const p = lat(a, c), q = lat(b, c), r = lat(a, d), s = lat(b, d); return p + (q - p) * sx + (r - p) * sy + (p - q - r + s) * sx * sy;
}
const fbm = (u, v, px, py, o = 3) => { let s = 0, a = .5, t = 0; for (let i = 0; i < o; i++) { s += a * noise(u, v, px << i, py << i); t += a; a *= .5; } return s / t; };
const rnd = i => LAT[(i * 7919 + 13) & 65535];
const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const step = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); };

const O = new Float32Array(5); // r,g,b multiplicateurs, hauteur, rugosité
const out = (l, h, r, g = l, b = l) => { O[0] = l; O[1] = g; O[2] = b; O[3] = h; O[4] = r; };
// veinage de bois : a = le long du fil (m), c = en travers (m), k = graine de la lame
function wood(a, c, k, edge = 1) {
  const s = rnd(k), o = rnd(k + 99) * 7; const w = noise((a * .55 + o) / 8, (c * 7 + o) / 16, 8, 16);
  const g = noise((a * 1.6 + o * 3) / 64, (c * 170 + o * 9 + w * 9) / 512, 64, 512), f = noise((a * 9 + o) / 128, (c * 620) / 1024, 128, 1024);
  const ring = .5 + .5 * Math.sin((c * 60 + w * 9 + o) * 2.2);
  const l = (.86 + s * .16) * (1 - .10 * ring * g) * (.90 + .13 * g) * (.95 + .07 * f);
  const e = edge; out(l * (.62 + .38 * e), e * .8 + f * .10 + g * .08, .50 + .16 * (1 - g), l * (.60 + .40 * e) * (.985 + s * .015), l * (.56 + .44 * e) * (.95 + s * .05));
}
const joint = (x, w, j) => { const m = Math.min(x, w - x); return step(j * .4, j, m); };

// px : taille de l'image ; s : [largeur, hauteur] en mètres ; f(x, y) en mètres ; b : force du relief
const G = {
  bois:     { n: 'Bois', px: 512, s: [1.6, .8], b: .5, f: (x, y) => wood(x, y, 5) },
  parquet:  { n: 'Parquet', px: 1024, s: [2.4, 1.26], b: 1.2, f: (x, y) => { const w = .14, r = Math.floor(y / w), L = 1.2, o = [0, .5, .22, .74, .35, .9, .12, .62, .45][r % 9] * L, xx = (x + o) % 2.4, i = Math.floor(xx / L); wood(xx % L + i * 3, y - r * w + i, r * 5 + i, Math.min(joint(y - r * w, w, .0022), joint(xx % L, L, .0022))); } },
  baton:    { n: 'Bâtons rompus', px: 1024, s: [.96, .96], b: 1.2, f: (x, y) => { const w = .08, n = 6, i = Math.floor(x / w), j = Math.floor(y / w), m = 2 * n, a = (((i - j) % m) + m) % m, fx = x - i * w, fy = y - j * w;
      if (a < n) wood(a * w + fx, fy, (((i - a) % m + m) % m) * 13 + j, Math.min(joint(fy, w, .002), joint(a * w + fx, n * w, .002)));
      else { const k = m - 1 - a, l = k * w + fy; wood(l, fx, (((j - k) % m + m) % m) * 17 + i + 200, Math.min(joint(fx, w, .002), joint(l, n * w, .002))); } } },
  chevron:  { n: 'Point de Hongrie', px: 1024, s: [1.0, 1.0], b: 1.2, f: (x, y) => { const W = .5, c = Math.floor(x / W), s = c ? W - (x - W) : x, h = .125, v = ((y + s) % 1 + 1) % 1, k = Math.floor(v / h), fr = v - k * h; wood(s * 1.414, fr * .707, k * 3 + c * 40 + 7, Math.min(joint(fr * .707, h * .707, .002), joint(s, W, .002))); } },
  deck:     { n: 'Lames de terrasse', px: 512, s: [2, .9], b: 2.5, f: (x, y) => { const w = .15, r = Math.floor(y / w), fy = y - r * w; wood(x, fy, r + 31, joint(fy, w, .008)); O[3] += .15 * Math.sin(fy / w * 62); O[4] = .8; } },
  carrelage:{ n: 'Carrelage 60', px: 512, s: [1.2, 1.2], b: 1.0, f: (x, y) => tile(x, y, .6, .6, .004, .32) },
  carreau:  { n: 'Carreaux 30', px: 512, s: [1.2, 1.2], b: 1.0, f: (x, y) => tile(x, y, .3, .3, .004, .3) },
  damier:   { n: 'Damier', px: 512, s: [.8, .8], b: .7, f: (x, y) => { tile(x, y, .4, .4, .003, .2); if ((Math.floor(x / .4) + Math.floor(y / .4)) % 2) { O[0] *= .16; O[1] *= .16; O[2] *= .17; } } },
  tomette:  { n: 'Tomettes', px: 512, s: [.6, .6928], b: 1.4, f: (x, y) => { const s = .1, h = s * 3.4641016, q = (a, b) => { const X = ((x - a) % (2 * s) + 2 * s) % (2 * s) - s, Y = ((y - b) % h + h) % h - h / 2; return [X, Y]; };
      const p = q(0, 0), r = q(s, h / 2), u = p[0] ** 2 + p[1] ** 2 < r[0] ** 2 + r[1] ** 2 ? p : r, X = Math.abs(u[0]), Y = Math.abs(u[1]), d = s - Math.max(X, X * .5 + Y * .8660254), e = step(.002, .005, d), k = Math.round((x - u[0]) / s) % 6 * 11 + Math.round((y - u[1]) / h * 2) % 8;
      const l = (.8 + .22 * rnd(k)) * (.9 + .15 * fbm(x / .6, y / .6928, 12, 12)); out(l * e + .72 * (1 - e), e, e * .55 + (1 - e) * .95); } },
  faience:  { n: 'Faïence', px: 512, s: [.8, .8], b: .9, f: (x, y) => tile(x, y, .2, .4, .003, .16) },
  metro:    { n: 'Carreaux métro', px: 512, s: [.6, .6], b: 2.2, f: (x, y) => { const r = Math.floor(y / .075); x = (x + (r % 2) * .075) % .6; const fx = x % .15, fy = y - r * .075, m = Math.min(fx, .15 - fx, fy, .075 - fy), e = step(.001, .0025, m); out(.93 * e + .7 * (1 - e), e * (.4 + .6 * step(.002, .012, m)), e * .12 + (1 - e) * .9); } },
  zellige:  { n: 'Zellige', px: 512, s: [.8, .8], b: 2.4, f: (x, y) => { const i = Math.floor(x / .1), j = Math.floor(y / .1), fx = x - i * .1, fy = y - j * .1, e = step(.0008, .003, Math.min(fx, .1 - fx, fy, .1 - fy)), k = i + j * 8, l = .72 + .32 * rnd(k + 3) + .06 * fbm(x / .8, y / .8, 16, 16); out(l * e + .85 * (1 - e), e * .7 + .5 * ((rnd(k) - .5) * fx + (rnd(k + 50) - .5) * fy) * 10 + .12 * noise(x / .8, y / .8, 24, 24), e * .12 + (1 - e) * .9); } },
  marbre:   { n: 'Marbre', px: 512, s: [1.8, 1.8], b: .15, f: (x, y) => { marble(x / 1.8, y / 1.8); } },
  marbredalle:{ n: 'Dalles de marbre', px: 512, s: [1.8, 1.8], b: .5, f: (x, y) => { const i = Math.floor(x / .6), j = Math.floor(y / .6), e = step(.0008, .002, Math.min(x - i * .6, .6 - x + i * .6, y - j * .6, .6 - y + j * .6)); marble((x / 1.8 + rnd(i * 3 + j)) % 1, (y / 1.8 + rnd(i + j * 5 + 20)) % 1); O[0] *= .75 + .25 * e; O[1] *= .75 + .25 * e; O[2] *= .75 + .25 * e; O[3] = e; } },
  pierre:   { n: 'Pierre', px: 512, s: [1.6, 1.6], b: 1.4, f: (x, y) => { const r = Math.floor(y / .4), X = (x + (r % 2) * .4) % 1.6, i = Math.floor(X / .8), fx = X - i * .8, fy = y - r * .4, e = step(.002, .006, Math.min(fx, .8 - fx, fy, .4 - fy)), n = fbm(x / 1.6, y / 1.6, 10, 10, 5), p = noise(x / 1.6, y / 1.6, 160, 160); const l = (.84 + .12 * rnd(r * 2 + i) + .16 * (n - .5)) * (p > .88 ? .9 : 1); out(l * (.7 + .3 * e), e * .8 + n * .35, .82); } },
  beton:    { n: 'Béton ciré', px: 512, s: [3, 3], b: .3, f: (x, y) => { const n = fbm(x / 3, y / 3, 4, 4, 5), m = fbm(x / 3, y / 3, 22, 22, 3), l = .84 + .28 * (n - .5) + .09 * (m - .5); out(l, m * .4, .42 + .25 * n); } },
  terrazzo: { n: 'Terrazzo', px: 512, s: [.8, .8], b: .1, f: (x, y) => { let bd = 9, b2 = 9, id = 0; const N = 26, X = x / .8 * N, Y = y / .8 * N, i = Math.floor(X), j = Math.floor(Y);
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const ii = (i + a + N) % N, jj = (j + b + N) % N, k = ii * N + jj, dx = i + a + rnd(k) - X, dy = j + b + rnd(k + 999) - Y, d = Math.hypot(dx, dy) * (1 + .4 * rnd(k + 5)); if (d < bd) { b2 = bd; bd = d; id = k; } else if (d < b2) b2 = d; }
      const inn = step(.10, .16, b2 - bd) * step(.62, .54, bd), t = rnd(id + 77); let r = .95, g = .95, b = .94; if (t < .22) { r = .72; g = .45; b = .34; } else if (t < .42) { r = .42; g = .45; b = .44; } else if (t < .6) { r = .82; g = .72; b = .52; } else if (t < .75) { r = .62; g = .63; b = .6; } out(.93 + (r - .93) * inn, 0, .25, .925 + (g - .925) * inn, .91 + (b - .91) * inn); } },
  moquette: { n: 'Moquette', px: 512, s: [.5, .5], b: 2.2, f: (x, y) => { const a = noise(x / .5, y / .5, 180, 180), b = fbm(x / .5, y / .5, 8, 8), l = .74 + .24 * a + .08 * (b - .5); out(l, a, 1); } },
  gazon:    { n: 'Gazon', px: 512, s: [1.6, 1.6], b: 3, f: (x, y) => { const a = noise(x / 1.6, y / 1.6, 220, 150), b = fbm(x / 1.6, y / 1.6, 7, 7, 4); out(.45 + .5 * a + .35 * (b - .5), a, 1, .5 + .5 * a + .3 * (b - .5), .4 + .4 * a); } },
  peinture: { n: 'Peinture', px: 256, s: [.6, .6], b: .28, f: (x, y) => { out(1, fbm(x / .6, y / .6, 60, 60, 2), .82); } },
  enduit:   { n: 'Enduit à la chaux', px: 512, s: [2, 2], b: 1.0, f: (x, y) => { const n = fbm(x / 2, y / 2, 5, 5, 5), m = fbm(x / 2 + n * .1, y / 2, 18, 40, 3); out(.88 + .2 * (n - .5) + .1 * (m - .5), m, .92); } },
  rayures:  { n: 'Papier peint rayé', px: 256, s: [.4, .4], b: .1, f: (x, y) => { const e = Math.floor(x / .05) % 2; out(e ? 1 : .86, 0, .8); } },
  brique:   { n: 'Brique', px: 512, s: [.92, .6], b: 3, f: (x, y) => { const h = .075, r = Math.floor(y / h), X = (x + (r % 2) * .115) % .92, i = Math.floor(X / .23), fx = X - i * .23, fy = y - r * h, n = fbm(x / .92, y / .6, 30, 20, 4), e = step(.003, .008, Math.min(fx, .23 - fx, fy, h - fy) + (n - .5) * .005), l = (.72 + .36 * rnd(r * 4 + i + 9)) * (.8 + .4 * n); out(l * e + 1.15 * (1 - e), e * .8 + n * .3, .9, l * .97 * e + 1.5 * (1 - e), l * .95 * e + 1.7 * (1 - e)); } },
  lambris:  { n: 'Lambris bois', px: 512, s: [.8, 1.6], b: 2, f: (x, y) => { const w = .1, i = Math.floor(x / w), fx = x - i * w; wood(y, fx, i + 60, joint(fx, w, .006)); } },
  tasseaux: { n: 'Tasseaux bois', px: 512, s: [.32, 1.2], b: 5, f: (x, y) => { const w = .04, i = Math.floor(x / w), fx = x - i * w, e = joint(fx, w, .007); wood(y, fx, i + 80, 1); const k = .22 + .78 * e; O[0] *= k; O[1] *= k; O[2] *= k; O[3] = e; } },
  tissu:    { n: 'Tissu', px: 512, s: [.4, .4], b: 1.4, f: (x, y) => { const a = Math.sin(x / .4 * Math.PI * 2 * 90), b = Math.sin(y / .4 * Math.PI * 2 * 90), c = a * b > 0 ? Math.abs(a) : Math.abs(b), n = fbm(x / .4, y / .4, 24, 24, 3); out(.80 + .14 * c + .16 * (n - .5), c, .96); } },
  velours:  { n: 'Velours', px: 256, s: [.6, .6], b: .3, f: (x, y) => { const n = fbm(x / .6, y / .6, 6, 6, 4); out(.86 + .2 * (n - .5), n, .75); } },
  bouclette:{ n: 'Bouclette', px: 512, s: [.3, .3], b: 4, f: (x, y) => { const N = 30, X = x / .3 * N, Y = y / .3 * N, i = Math.floor(X), j = Math.floor(Y); let d = 9; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const k = ((i + a + N) % N) * N + (j + b + N) % N; d = Math.min(d, Math.hypot(i + a + rnd(k) - X, j + b + rnd(k + 500) - Y)); } const h = 1 - cl(d); out(.72 + .3 * h, h, 1); } },
  cuir:     { n: 'Cuir', px: 512, s: [.4, .4], b: .9, f: (x, y) => { const n = fbm(x / .4, y / .4, 40, 40, 2), m = fbm(x / .4, y / .4, 5, 5); out(.84 + .12 * n + .16 * (m - .5), n, .42 + .12 * m); } },
  osier:    { n: 'Cannage', px: 256, s: [.12, .12], b: 3, f: (x, y) => { const w = .015, i = Math.floor(x / w), j = Math.floor(y / w), a = Math.sin((x / w - i) * Math.PI), b = Math.sin((y / w - j) * Math.PI), h = (i + j) % 2 ? a : b; out(.55 + .45 * h, h, .7); } },
  laque:    { n: 'Laqué mat', flat: 1, r: .45 }, brillant: { n: 'Laqué brillant', flat: 1, r: .08, cc: 1 },
  ceramique:{ n: 'Céramique', flat: 1, r: .1, cc: 1 }, plastique: { n: 'Plastique', flat: 1, r: .5 },
  metal:    { n: 'Métal', flat: 1, r: .34, m: 1 }, chrome: { n: 'Chrome', flat: 1, r: .06, m: 1 }, inox: { n: 'Inox', flat: 1, r: .28, m: 1 },
  verre:    { n: 'Verre', flat: 1, r: .02, glass: 1 }, miroir: { n: 'Miroir', flat: 1, r: .015, m: 1 }, lumiere: { n: 'Lumière', flat: 1, r: 1, em: 1 }, ecran: { n: 'Écran', flat: 1, r: .08 }, eau: { n: 'Eau', flat: 1, r: .03, glass: 1 }, feuille: { n: 'Feuillage', flat: 1, r: .6, ds: 1 },
};
function tile(x, y, w, h, j, r) { const i = Math.floor(x / w), k = Math.floor(y / h), fx = x - i * w, fy = y - k * h, e = step(j * .35, j * .7, Math.min(fx, w - fx, fy, h - fy)), n = fbm(x / 1.2, y / 1.2, 6, 6, 4), l = .93 + .05 * (rnd(i + k * 9) - .5) + .10 * (n - .5); out(l * e + .68 * (1 - e), e, r * e + .9 * (1 - e)); }
function marble(u, v) { const w = fbm(u, v, 3, 3, 5), q = fbm(u + .3, v + .1, 4, 4, 4), a = Math.abs(noise((u + w * .55) % 1, (v + q * .5) % 1, 3, 3) - .5), b = Math.abs(noise((u + q * .4) % 1, (v + w * .5) % 1, 7, 7) - .5), l = .97 - .38 * Math.exp(-a * 42) * (.3 + q) - .14 * Math.exp(-b * 38) - .06 * w; out(l, 0, .12, l * .995, l * .985); }

export const MATS = G;
export const FLOORS = ['parquet', 'chevron', 'baton', 'carrelage', 'carreau', 'damier', 'tomette', 'marbredalle', 'terrazzo', 'beton', 'pierre', 'moquette', 'deck', 'gazon'];
export const WALLS = ['peinture', 'enduit', 'rayures', 'brique', 'lambris', 'tasseaux', 'faience', 'metro', 'zellige', 'marbre', 'pierre', 'beton'];
export const FACADES = ['peinture', 'enduit', 'brique', 'pierre', 'lambris', 'beton'];
export const PALETTE = {
  sol: ['#e3cfb0', '#cfae86', '#b98f63', '#8a6242', '#5b4030', '#e9e6df', '#cdc7bb', '#a9a8a4', '#6d6c69', '#33363a', '#b5603f', '#6f8f4a'],
  mur: ['#ffffff', '#f1ede4', '#e6dccb', '#d9c7ae', '#cfd8d2', '#a8b8a5', '#6e8270', '#b9cad6', '#5d7f95', '#24405a', '#e3b9a4', '#c27a5b', '#e4c25f', '#8c2f39', '#8d8a86', '#2c2e30'],
  meuble: ['#ffffff', '#e9e3d7', '#c8bba6', '#9b8f80', '#6b6d6c', '#2a2c2e', '#d7b98f', '#a9774a', '#6a452c', '#8fa08a', '#3f5b4a', '#7d9bb0', '#27425f', '#c96f4a', '#d9a63a', '#8c2f39', '#c9969a', '#c6a15b'],
};

const tex = new Map(), cache = new Map(); let ANISO = 4, HALF = false;
export const setQuality = (a, half) => { ANISO = a; HALF = half; };
function textures(m) {
  if (tex.has(m)) return tex.get(m);
  const g = G[m], W = HALF && g.px > 512 ? 768 : g.px, H = W, col = new Uint8ClampedArray(W * H * 4), rg = new Uint8ClampedArray(W * H * 4), nm = new Uint8ClampedArray(W * H * 4), h = new Float32Array(W * H), sx = g.s[0] / W, sy = g.s[1] / H;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { g.f(x * sx + 1e-6, y * sy + 1e-6); const k = i * 4; // multiplicateurs linéaires -> sRGB
    for (let c = 0; c < 3; c++) col[k + c] = 255 * Math.pow(cl(O[c] / 1.0), 1 / 1.25); col[k + 3] = 255; h[i] = O[3]; rg[k] = rg[k + 1] = 255 * cl(O[4]); rg[k + 2] = 0; rg[k + 3] = 255; }
  const s = g.b * W / 512 * 1.6;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const dx = (h[y * W + (x + 1) % W] - h[y * W + (x + W - 1) % W]) * s, dy = (h[((y + 1) % H) * W + x] - h[((y + H - 1) % H) * W + x]) * s, l = 1 / Math.sqrt(dx * dx + dy * dy + 1), k = i * 4; nm[k] = (-dx * l * .5 + .5) * 255; nm[k + 1] = (-dy * l * .5 + .5) * 255; nm[k + 2] = (l * .5 + .5) * 255; nm[k + 3] = 255; }
  const mk = (d, srgb) => { const t = new T.DataTexture(new Uint8Array(d.buffer), W, H, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = ANISO; t.repeat.set(1 / g.s[0], 1 / g.s[1]); if (srgb) t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; return t; };
  const r = { map: mk(col, 1), normalMap: mk(nm), roughnessMap: mk(rg) }; tex.set(m, r); return r;
}
export function material(m, c = '#ffffff') {
  const key = m + c; let x = cache.get(key); if (x) return x;
  const g = G[m] || G.laque, color = new T.Color(c);
  if (g.flat) {
    const o = { color, roughness: g.r, metalness: g.m || 0 };
    if (g.cc) x = new T.MeshPhysicalMaterial({ ...o, clearcoat: 1, clearcoatRoughness: .05 });
    else if (g.glass) { x = new T.MeshStandardMaterial({ ...o, transparent: true, opacity: m === 'eau' ? .5 : .16, depthWrite: false, envMapIntensity: 1.6 }); }
    else if (g.em) { x = new T.MeshStandardMaterial({ ...o, emissive: color, emissiveIntensity: .35 }); }
    else x = new T.MeshStandardMaterial(o);
    if (g.ds) x.side = T.DoubleSide;
  } else {
    const t = textures(m), soft = m === 'velours' || m === 'bouclette' || m === 'tissu';
    x = soft ? new T.MeshPhysicalMaterial({ color, ...t, roughness: 1, sheen: m === 'velours' ? 1 : .35, sheenRoughness: m === 'velours' ? .35 : .7, sheenColor: color.clone().lerp(new T.Color('#fff'), .35) }) : new T.MeshStandardMaterial({ color, ...t, roughness: 1 });
  }
  x.userData = { m, c }; cache.set(key, x); return x;
}
export const lampMaterials = () => [...cache.values()].filter(x => x.userData.m === 'lumiere');

// pastille d'aperçu (canvas 2D) pour l'interface
const sw = new Map();
export function swatch(m, c, px = 72) {
  const k = m + c; if (sw.has(k)) return sw.get(k); const g = G[m], cv = document.createElement('canvas'); cv.width = cv.height = px; const x = cv.getContext('2d'), col = new T.Color(c).convertLinearToSRGB(), rgb = [col.r, col.g, col.b];
  if (g.flat) { x.fillStyle = c; x.fillRect(0, 0, px, px); const q = x.createLinearGradient(0, 0, px, px); q.addColorStop(0, 'rgba(255,255,255,.65)'); q.addColorStop(.45, 'rgba(255,255,255,0)'); q.addColorStop(1, 'rgba(0,0,0,.25)'); x.fillStyle = q; x.fillRect(0, 0, px, px); }
  else { const im = x.createImageData(px, px), span = Math.min(Math.max(...g.s), 1.3) * .8, ph = new Float32Array(px * px); for (let j = 0, i = 0; j < px; j++) for (let l = 0; l < px; l++, i++) { g.f((l / px * span) % g.s[0], (j / px * span) % g.s[1]); ph[i] = O[3]; for (let q = 0; q < 3; q++) im.data[i * 4 + q] = 255 * rgb[q] * Math.pow(cl(O[q]), .8); im.data[i * 4 + 3] = 255; }
    for (let i = px + 1; i < px * px; i++) { const d = (ph[i] - ph[i - px - 1]) * 26 * Math.min(g.b, 2); for (let q = 0; q < 3; q++) im.data[i * 4 + q] += d; } x.putImageData(im, 0, 0); }
  const u = cv.toDataURL(); sw.set(k, u); return u;
}
