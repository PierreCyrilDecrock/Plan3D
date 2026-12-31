// Écrit un PDF vectoriel sans bibliothèque : une page se dessine comme un canvas 2D (sous-ensemble utilisé par le plan).
const MM = 72 / 25.4, { PI, max, min, abs, cos, sin, ceil } = Math, F = v => (Math.round(v * 1000) / 1000).toString();
// largeurs Helvetica et Helvetica-Bold, caractères 32 à 126
const WN = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const WB = '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'.split(' ').map(Number);
const WIN = { '€': 128, '…': 133, 'Œ': 140, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, 'œ': 156, 'Ÿ': 159, '\u202f': 160 };
const code = ch => { const c = ch.codePointAt(0); return WIN[ch] || ((c >= 32 && c < 127) || (c >= 160 && c < 256) ? c : 63); }, base = ch => ({ 'œ': 'm', 'Œ': 'W', '×': '+', '²': 'r', '³': 'r', '°': 'r', '€': '0', '’': "'", '\u202f': ' ', '\u00a0': ' ' })[ch] || ch.normalize('NFD')[0];
const widthOf = (s, bold, z) => { let w = 0; for (const ch of String(s)) w += (bold ? WB : WN)[base(ch).charCodeAt(0) - 32] ?? 556; return w * z / 1000; };
const rgba = v => { let m = /^#(..)(..)(..)$/.exec(v); if (m) return [...m.slice(1).map(h => parseInt(h, 16) / 255), 1]; m = v.match(/[\d.]+/g) || [0, 0, 0]; return [m[0] / 255, m[1] / 255, m[2] / 255, m[3] == null ? 1 : +m[3]]; };

class Page { // unité de dessin : u points ; origine en haut à gauche de la zone (x, y en mm)
  constructor(doc, W, H) { this.doc = doc; this.W = W; this.H = H; this.o = []; this.st = []; this.area(0, 0, MM); this.reset(); }
  reset() { Object.assign(this, { fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, font: '500 10px x', globalAlpha: 1, textAlign: 'left', textBaseline: 'alphabetic', dash: [] }); }
  area(x, y, u) { this.B = [u, 0, 0, -u, x * MM, (this.H - y) * MM]; this.M = this.B; }
  mul(a, b, c, d, e, f) { const M = this.M; this.M = [M[0] * a + M[2] * b, M[1] * a + M[3] * b, M[0] * c + M[2] * d, M[1] * c + M[3] * d, M[0] * e + M[2] * f + M[4], M[1] * e + M[3] * f + M[5]]; }
  setTransform(...m) { this.M = this.B; this.mul(...m); } translate(x, y) { this.mul(1, 0, 0, 1, x, y); } scale(x, y) { this.mul(x, 0, 0, y, 0, 0); } rotate(a) { this.mul(cos(a), sin(a), -sin(a), cos(a), 0, 0); }
  save() { const { M, fillStyle, strokeStyle, lineWidth, font, globalAlpha, textAlign, textBaseline, dash } = this; this.st.push({ M, fillStyle, strokeStyle, lineWidth, font, globalAlpha, textAlign, textBaseline, dash }); } restore() { Object.assign(this, this.st.pop()); }
  get k() { return Math.sqrt(abs(this.M[0] * this.M[3] - this.M[1] * this.M[2])); }
  P(x, y) { const M = this.M; return `${F(M[0] * x + M[2] * y + M[4])} ${F(M[1] * x + M[3] * y + M[5])}`; }
  beginPath() { this.p = []; } moveTo(x, y) { this.p.push(this.P(x, y) + ' m'); } lineTo(x, y) { this.p.push(this.P(x, y) + (this.p.length ? ' l' : ' m')); } closePath() { if (this.p.length) this.p.push('h'); }
  rect(x, y, w, h) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); }
  arc(x, y, r, a0, a1, ccw = false) { let d = a1 - a0; if (ccw) { if (d <= -2 * PI) d = -2 * PI; else d = ((d % (2 * PI)) - 2 * PI) % (2 * PI); } else if (d >= 2 * PI) d = 2 * PI; else d = ((d % (2 * PI)) + 2 * PI) % (2 * PI); const n = max(1, ceil(abs(d) / (PI / 2) - 1e-6)), s = d / n, k = 4 / 3 * Math.tan(s / 4); this.lineTo(x + cos(a0) * r, y + sin(a0) * r); for (let i = 0; i < n; i++) { const a = a0 + s * i, b = a + s; this.p.push(`${this.P(x + (cos(a) - k * sin(a)) * r, y + (sin(a) + k * cos(a)) * r)} ${this.P(x + (cos(b) + k * sin(b)) * r, y + (sin(b) - k * cos(b)) * r)} ${this.P(x + cos(b) * r, y + sin(b) * r)} c`); } }
  roundRect(x, y, w, h, r) { r = min(r, w / 2, h / 2); this.moveTo(x + r, y); this.lineTo(x + w - r, y); this.arc(x + w - r, y + r, r, -PI / 2, 0); this.arc(x + w - r, y + h - r, r, 0, PI / 2); this.arc(x + r, y + h - r, r, PI / 2, PI); this.arc(x + r, y + r, r, PI, PI * 1.5); this.closePath(); }
  color(v, op) { const c = rgba(v); this.o.push(`/${this.doc.alpha(c[3] * this.globalAlpha)} gs ${c.slice(0, 3).map(F).join(' ')} ${op}`); }
  fill(rule) { if (!this.p.length) return; this.color(this.fillStyle, 'rg'); this.o.push(...this.p, rule === 'evenodd' ? 'f*' : 'f'); }
  stroke() { if (!this.p.length) return; this.color(this.strokeStyle, 'RG'); this.o.push(`${F(this.lineWidth * this.k)} w 1 j [${this.dash.map(v => F(v * this.k)).join(' ')}] 0 d`, ...this.p, 'S'); }
  fillRect(...a) { const p = this.p; this.beginPath(); this.rect(...a); this.fill(); this.p = p; } strokeRect(...a) { const p = this.p; this.beginPath(); this.rect(...a); this.stroke(); this.p = p; }
  setLineDash(d) { this.dash = d; }
  f() { const m = /(\d+) ([\d.]+)px/.exec(this.font); return [+m[1] >= 600, +m[2]]; }
  measureText(t) { return { width: widthOf(t, ...this.f()) }; }
  fillText(t, x, y) { const [b, z] = this.f(), w = widthOf(t, b, z), M = this.M; x -= this.textAlign === 'center' ? w / 2 : this.textAlign === 'right' ? w : 0; if (this.textBaseline === 'middle') y += z * .35; const hex = [...String(t)].map(c => code(c).toString(16).padStart(2, '0')).join(''); this.color(this.fillStyle, 'rg'); this.o.push(`BT /${b ? 'FB' : 'FN'} ${F(z)} Tf ${[M[0], M[1], -M[2], -M[3]].map(v => v.toFixed(5)).join(' ')} ${this.P(x, y)} Tm <${hex}> Tj ET`); }
  drawImage(im, x, y, w, h) { if (!im?.width) return; const n = this.doc.image(im), M = this.M; this.o.push(`q /${this.doc.alpha(this.globalAlpha)} gs ${[M[0] * w, M[1] * w, -M[2] * h, -M[3] * h].map(F).join(' ')} ${this.P(x, y + h)} cm /${n} Do Q`); }
}
export class Pdf {
  constructor(title) { this.title = title; this.pages = []; this.al = new Map(); this.im = new Map(); }
  page(W, H) { const p = new Page(this, W, H); this.pages.push(p); return p; }
  alpha(v) { v = F(max(0, min(1, v))); if (!this.al.has(v)) this.al.set(v, 'A' + this.al.size); return this.al.get(v); }
  image(cv) { if (!this.im.has(cv)) this.im.set(cv, 'I' + this.im.size); return this.im.get(cv); }
  async blob() {
    const enc = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255), out = [], pos = []; let len = 0; const put = b => { if (typeof b === 'string') b = enc(b); out.push(b); len += b.length; };
    const zip = async b => { try { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); } catch { return null; } };
    const obj = (n, s) => { pos[n] = len; put(`${n} 0 obj\n${s}\nendobj\n`); }, stream = async (n, d, data) => { const z = await zip(data), b = z || data; pos[n] = len; put(`${n} 0 obj\n<<${d}${z ? '/Filter/FlateDecode' : ''}/Length ${b.length}>>stream\n`); put(b); put('\nendstream\nendobj\n'); };
    let n = 7; const ims = [...this.im].map(([cv, k]) => ({ cv, k, a: n++, b: n++ })), pgs = this.pages.map(p => ({ p, a: n++, b: n++ })); put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
    obj(1, '<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</PrintScaling/None>>>>'); obj(2, `<</Type/Pages/Count ${pgs.length}/Kids[${pgs.map(q => q.a + ' 0 R').join(' ')}]>>`); // PrintScaling None : le lecteur propose l'impression à taille réelle
    obj(3, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'); obj(4, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>');
    obj(5, `<</Font<</FN 3 0 R/FB 4 0 R>>/ExtGState<<${[...this.al].map(([v, k]) => `/${k}<</ca ${v}/CA ${v}>>`).join('')}>>/XObject<<${ims.map(q => `/${q.k} ${q.a} 0 R`).join('')}>>>>`);
    obj(6, `<</Title<FEFF${[...this.title].map(c => c.length > 1 ? '003F' : c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}>/Producer(Plan maison 3D)>>`);
    for (const { cv, a, b } of ims) { const w = cv.width, h = cv.height, d = cv.getContext('2d').getImageData(0, 0, w, h).data, c = new Uint8Array(w * h * 3), m = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) { c[i * 3] = d[i * 4]; c[i * 3 + 1] = d[i * 4 + 1]; c[i * 3 + 2] = d[i * 4 + 2]; m[i] = d[i * 4 + 3]; } const D = `/Type/XObject/Subtype/Image/Width ${w}/Height ${h}/BitsPerComponent 8`; await stream(a, `${D}/ColorSpace/DeviceRGB/SMask ${b} 0 R`, c); await stream(b, `${D}/ColorSpace/DeviceGray`, m); }
    for (const { p, a, b } of pgs) { obj(a, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${F(p.W * MM)} ${F(p.H * MM)}]/Resources 5 0 R/Contents ${b} 0 R>>`); await stream(b, '', enc(p.o.join('\n'))); }
    const x = len; put(`xref\n0 ${n}\n0000000000 65535 f \n${Array.from({ length: n - 1 }, (_, i) => String(pos[i + 1]).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${n}/Root 1 0 R/Info 6 0 R>>\nstartxref\n${x}\n%%EOF`); return new Blob(out, { type: 'application/pdf' });
  }
}
