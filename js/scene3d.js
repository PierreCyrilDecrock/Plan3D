// Vue 3D : construit le bâtiment depuis le plan, éclaire et affiche.
// Deux modes : « maquette » (vue du dessus, sans plafond) et « visite » (à hauteur d'homme).
import * as T from '../vendor/three.module.min.js';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { EffectComposer } from '../vendor/EffectComposer.js';
import { RenderPass } from '../vendor/RenderPass.js';
import { GTAOPass } from '../vendor/GTAOPass.js';
import { OutputPass } from '../vendor/OutputPass.js';
import { Pass, FullScreenQuad } from '../vendor/Pass.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { material, setQuality, lampMaterials } from './materials.js';
import { CAT, buildItem, stairPath, stairHeight } from './furniture.js';
import { derive, inPoly, segDist, dist, diff, union, inter, toMP, itemPoly, isOut, bbox } from './model.js';

const SLAB = .28, EYE = 1.62, { PI, sin, cos, max, min, abs } = Math;
const WHITE = '#f6f5f1', TILED = ['faience', 'metro', 'zellige', 'marbre'];
export const elevations = plan => { let e = 0; return plan.levels.map(l => { const v = e; e += l.h + SLAB; return v; }); };
const HID = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

/* accumulation progressive : l'image s'affine (ombres douces, lumière du ciel, anticrénelage) dès que la caméra est immobile */
class AccumPass extends Pass {
  constructor() { super(); this.w = 1; this.mat = new T.ShaderMaterial({ uniforms: { a: { value: null }, b: { value: null }, w: { value: 1 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 u;uniform sampler2D a,b;uniform float w;void main(){vec4 p=texture2D(a,u),q=texture2D(b,u);gl_FragColor=w>=1.?q:mix(p,min(q,vec4(24.)),w);}', depthTest: false, depthWrite: false }); this.q = new FullScreenQuad(this.mat); const o = { type: T.HalfFloatType, depthBuffer: false }; this.A = new T.WebGLRenderTarget(4, 4, o); this.B = new T.WebGLRenderTarget(4, 4, o); }
  setSize(w, h) { this.A.setSize(w, h); this.B.setSize(w, h); }
  render(r, wb, rb) { const u = this.mat.uniforms; u.a.value = this.A.texture; u.b.value = rb.texture; u.w.value = this.w; r.setRenderTarget(this.B); this.q.render(r); [this.A, this.B] = [this.B, this.A]; u.b.value = this.A.texture; u.w.value = 1; r.setRenderTarget(wb); this.q.render(r); }
}
const SKY = { vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
  fragmentShader: `varying vec3 d;uniform vec3 top,hor,sun,sunC;uniform float day;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p*=2.03;a*=.5;}return s;}
  void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(hor,top,pow(y,.55));float s=max(dot(v,sun),0.);c+=sunC*(pow(s,600.)*6.+pow(s,8.)*.18);
  if(v.y>.02){vec2 p=v.xz/(v.y+.18)*1.3;float k=smoothstep(.48,.85,fb(p+3.));c=mix(c,mix(hor,vec3(1.),.6)*(.25+day),k*.75*smoothstep(.02,.2,v.y));}
  float a=atan(v.z,v.x),t=.035+.05*fb(vec2(a*9.,1.))+.02*n(vec2(a*90.,4.));float m=smoothstep(t+.006,t-.006,v.y);vec3 g=mix(vec3(.10,.15,.07),vec3(.22,.29,.15),n(vec2(a*60.,v.y*160.)));c=mix(c,mix(g*(.12+day),hor,.42),m);gl_FragColor=vec4(c,1.);}` };

// tampon de triangles
class Buf { constructor() { this.p = []; this.n = []; this.u = []; }
  tri(a, b, c, n, ua, ub, uc) { const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], d = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2]; if (d < 0) { [b, c] = [c, b]; [ub, uc] = [uc, ub]; } this.p.push(...a, ...b, ...c); this.n.push(...n, ...n, ...n); this.u.push(...ua, ...ub, ...uc); }
  quad(a, b, c, d, n, u) { this.tri(a, b, c, n, u[0], u[1], u[2]); this.tri(a, c, d, n, u[0], u[2], u[3]); }
  wall(a, b, y0, y1, n, s0, s1) { if (y1 - y0 < .001 || dist(a, b) < .001) return; this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [n[0], 0, n[1]], [[s0, y0], [s1, y0], [s1, y1], [s0, y1]]); }
  flat(mp, y, up = 1) { for (const poly of mp) { const rings = poly.map(r => r.slice(0, dist(r[0], r.at(-1)) < 1e-6 ? -1 : undefined).map(q => new T.Vector2(q[0], q[1]))); if (rings[0].length < 3) continue; const all = rings.flat(), t = T.ShapeUtils.triangulateShape(rings[0], rings.slice(1)); for (const f of t) { const [a, b, c] = f.map(i => all[i]); this.tri([a.x, y, a.y], [b.x, y, b.y], [c.x, y, c.y], [0, up, 0], [a.x, a.y], [b.x, b.y], [c.x, c.y]); } } return this; }
  side(mp, y0, y1) { for (const poly of mp) for (const r of poly) for (let i = 0; i + 1 < r.length; i++) { const a = r[i], b = r[i + 1], l = dist(a, b); if (l > .001) this.wall(a, b, y0, y1, [(b[1] - a[1]) / l, -(b[0] - a[0]) / l], 0, l); } return this; }
  geo() { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2)); return g; } }

export class Scene3D {
  constructor(canvas, cb) {
    this.cb = cb; this.canvas = canvas; this.mobile = matchMedia('(pointer: coarse)').matches; setQuality(this.mobile ? 4 : 8, this.mobile);
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; r.toneMapping = T.NeutralToneMapping;
    this.scene = new T.Scene(); const pm = new T.PMREMGenerator(r); this.scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
    this.cam = new T.PerspectiveCamera(42, 1, .08, 400);
    const o = this.orbit = new OrbitControls(this.cam, canvas); o.enableDamping = true; o.dampingFactor = .12; o.maxPolarAngle = PI * .47; o.minDistance = 2; o.maxDistance = 70; o.screenSpacePanning = false; o.zoomToCursor = true; o.addEventListener('change', () => this.touch());
    const mk = s => { const l = new T.DirectionalLight('#fff', 1); l.castShadow = true; l.shadow.mapSize.set(s, s); l.shadow.bias = -.0004; l.shadow.normalBias = .02; l.shadow.radius = 2; this.scene.add(l, l.target); return l; };
    this.sun = mk(this.mobile ? 2048 : 4096); this.sky = mk(1024); this.hemi = new T.HemisphereLight('#f4f6ff', '#cbbfae', .5); this.scene.add(this.hemi);
    this.lamps = []; this.warmed = new Set(); this.ready = new Set(); this.root = new T.Group(); this.scene.add(this.root);
    this.dome = new T.Mesh(new T.SphereGeometry(1, 48, 24), new T.ShaderMaterial({ ...SKY, side: T.BackSide, depthWrite: false, uniforms: { top: { value: new T.Color() }, hor: { value: new T.Color() }, sun: { value: new T.Vector3() }, sunC: { value: new T.Color() }, day: { value: 1 } } })); this.dome.frustumCulled = false; this.dome.renderOrder = -1; this.dome.userData.noAO = true; this.scene.add(this.dome);
    this.studio = new T.Mesh(new T.CircleGeometry(150, 48).rotateX(-PI / 2), new T.ShadowMaterial({ opacity: .28 })); this.studio.receiveShadow = true; this.studio.position.y = -.155; this.scene.add(this.studio);
    this.lawn = null; this.sel = null; this.mode = 'maquette'; this.hour = 14; this.cut = true; this.n = 0; this.max = this.mobile ? 48 : 72;
    this.comp = new EffectComposer(r, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: this.mobile ? 2 : 4 }));
    this.comp.addPass(new RenderPass(this.scene, this.cam)); const ao = this.ao = new GTAOPass(this.scene, this.cam, 4, 4); ao.updateGtaoMaterial({ radius: .38, distanceExponent: 1.6, thickness: .55, scale: 1, samples: this.mobile ? 8 : 16 }); ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: this.mobile ? 8 : 16 });
    ao._overrideVisibility = function () { this._hid = []; this.scene.traverseVisible(o => { if (o.userData.noAO || o.userData.hid || o.isLine || o.isPoints) this._hid.push(o); }); this._hid.forEach(o => o.visible = false); }; ao._restoreVisibility = function () { this._hid.forEach(o => o.visible = true); };
    this.noises = Array.from({ length: 12 }, () => (ao.generateNoise || ao._generateNoise).call(ao)); this.comp.addPass(ao); this.comp.addPass(this.acc = new AccumPass()); this.comp.addPass(new OutputPass());
    this.keys = new Set(); this.joy = [0, 0]; this.walk = { x: 0, z: 0, y: 0, yaw: 0, pitch: 0, lv: 0 }; this.last = 0; this.ms = 16; this.ray = new T.Raycaster(); this.bindInput(); this.loop = this.loop.bind(this);
  }
  start() { if (!this.on) { this.on = true; this.last = 0; requestAnimationFrame(this.loop); } this.resize(); this.touch(); }
  stop() { this.on = false; this.keys.clear(); this.joy = [0, 0]; }
  touch() { this.n = 0; this.dirty = true; }
  resize() { const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return; const pr = min(devicePixelRatio || 1, this.mobile ? 2 : 1.75); if (this.W === w && this.Hh === h && this.pr === pr) return; this.W = w; this.Hh = h; this.pr = pr; this.r.setPixelRatio(pr); this.r.setSize(w, h, false); this.comp.setPixelRatio(pr); this.comp.setSize(w, h); this.cam.aspect = w / h; this.cam.fov = this.mode === 'visite' ? (w < h ? 78 : 62) : (w < h ? 50 : 38); this.cam.updateProjectionMatrix(); this.touch(); }

  /* ================= construction ================= */
  build(plan, active) {
    this.plan = plan; this.active = active; this.root.traverse(o => { if (o.isMesh && o.userData.own) o.geometry.dispose(); }); this.root.clear(); this.segs = []; this.items = new Map(); this.lampPos = []; this.col = []; const E = this.elev = elevations(plan), visit = this.mode === 'visite', G = this.D = plan.levels.map(l => derive(plan, l)), last = visit ? plan.levels.length - 1 : active;
    const holes = i => i > 0 ? plan.levels[i - 1].items.filter(t => CAT[t.k].stair).map(t => toMP(itemPoly(t, .02))) : []; this.holes = plan.levels.map((_, i) => holes(i)); let below = [];
    for (let i = 0; i <= last; i++) {
      const lv = plan.levels[i], D = G[i], y = E[i], g = new T.Group(); g.position.y = y; this.root.add(g); const lid = visit || i < last, H = lv.h;
      const mesh = (buf, mat, pick, o = {}) => { if (!buf.p.length) return null; const m = new T.Mesh(buf.geo(), mat); m.castShadow = o.cast !== false; m.receiveShadow = true; m.userData = { pick, own: 1 }; (o.to || g).add(m); return m; };
      // sols
      for (const I of D.rooms) { const R = I.room; mesh(new Buf().flat(diff(I.floorMP, this.holes[i]), 0), material(R.floor.m, R.floor.c), { t: 'floor', id: R.id, lv: i }, { cast: false }); }
      // dalle
      const outs = D.rooms.filter(I => I.out && I.room.type !== 'jardin').map(I => toMP(I.room.p)), ground = i === 0 ? union([D.shell, ...outs].filter(m => m.length)) : diff(diff(union([D.shell, ...outs].filter(m => m.length)), below.length ? [below] : []), this.holes[i]), th = i ? SLAB : .15;
      if (ground.length) { mesh(new Buf().side(ground, -th, -.003).flat(ground, -th, -1).flat(ground, -.003), material('beton', '#c4c1ba')); }
      if (lid) { const l = diff(D.shell, this.holes[i + 1] || []); mesh(new Buf().flat(l, H, -1), material('peinture', '#ffffff'), null); mesh(new Buf().side(l, H, H + SLAB - .003).flat(l, H + SLAB - .003), material(plan.facade.m, plan.facade.c), { t: 'facade' }); below = D.shell; } else below = [];
      this.walls(plan, lv, D, i, g, mesh, lid);
      this.items3d(lv, D, i, g, lid);
      if (i) for (const t of plan.levels[i - 1].items) if (CAT[t.k].stair) this.stairRail(t, plan.levels[i - 1].h + SLAB, D, g);
      this.collide(D, i);
    }
    if (this.lawn) { this.scene.remove(this.lawn); this.lawn = null; }
    if (visit) { this.lawn = new T.Mesh(new T.CircleGeometry(120, 64).rotateX(-PI / 2), material('gazon', '#71805a')); const p = this.lawn.geometry.attributes.position, u = this.lawn.geometry.attributes.uv; for (let k = 0; k < p.count; k++) u.setXY(k, p.getX(k), p.getZ(k)); this.lawn.position.y = -.12; this.lawn.receiveShadow = true; this.scene.add(this.lawn); }
    this.studio.visible = !visit; this.dome.visible = visit; const b = bbox(G.flatMap(d => d.box ? [[d.box[0], d.box[1]], [d.box[2], d.box[3]]] : [])); this.box = b[0] < 1e8 ? b : [-3, -3, 3, 3]; this.top = E[last] + plan.levels[last].h; this.light(); this.updateCut(true); this.select(this.sel); this.shadows(); this.touch(); this.warming = this.warm();
  }
  walls(plan, lv, D, li, g, mesh, lid) {
    const H = lv.h, grp = new Map(), G = s => { let q = grp.get(s.k); if (!q) { q = { s, g: new T.Group(), b: new Map() }; g.add(q.g); grp.set(s.k, q); if (s.kind === 'ext' && li === this.active) this.segs.push(q); } return q; };
    const buf = (q, key, mat, pick) => { let b = q.b.get(key); if (!b) q.b.set(key, b = { buf: new Buf(), mat, pick }); return b.buf; }; const solid = D.segs.filter(s => s.kind !== 'rail'), trim = material('laque', WHITE);
    for (const poly of D.foot) for (const ring of poly) for (let i = 0; i + 1 < ring.length; i++) {
      const A = ring[i], B = ring[i + 1], L = dist(A, B); if (L < .002) continue; const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], n = [u[1], -u[0]], S = p => (p[0] - A[0]) * u[0] + (p[1] - A[1]) * u[1], P = p => abs((p[0] - A[0]) * n[0] + (p[1] - A[1]) * n[1]);
      const par = solid.filter(s => abs(s.dir[0] * n[0] + s.dir[1] * n[1]) < .05 && P(s.ca) < s.t / 2 + .03 && P(s.cb) < s.t / 2 + .03).map(s => ({ s, lo: min(S(s.a), S(s.b)), hi: max(S(s.a), S(s.b)) })).filter(q => q.hi > .001 && q.lo < L - .001);
      const cuts = [0, L]; for (const q of par) for (const c of [q.lo, q.hi]) if (c > .15 && c < L - .15 && !cuts.some(z => abs(z - c) < .02)) cuts.push(c); cuts.sort((a, b) => a - b);
      for (let k = 0; k + 1 < cuts.length; k++) { const c0 = cuts[k], c1 = cuts[k + 1], m = (c0 + c1) / 2, at = (s, o = 0) => [A[0] + u[0] * s + n[0] * o, A[1] + u[1] * s + n[1] * o], M = at(m);
        const near = (par.length ? par.map(q => [q.s, m < q.lo ? q.lo - m : m > q.hi ? m - q.hi : 0]) : solid.map(s => [s, segDist(M, s.ca, s.cb).d])).sort((a, b) => a[1] - b[1])[0]; if (!near) continue; const seg = near[0], q = G(seg), pr = at(m, .04), I = D.rooms.find(I => !I.out && inPoly(I.inner, pr[0], pr[1]) && !I.inside.some(J => inPoly(J.outer, pr[0], pr[1])));
        let mat, pick, edge = 0; if (I) { let bd = 9; I.room.p.forEach((a, e) => { const b = I.room.p[(e + 1) % I.room.p.length], l = dist(a, b), dir = abs((b[0] - a[0]) / l * n[0] + (b[1] - a[1]) / l * n[1]), d = segDist(M, a, b).d + dir; if (d < bd) { bd = d; edge = e; } }); const w = I.room.accent?.[edge] || I.room.wall; mat = material(w.m, w.c); pick = { t: 'wall', id: I.room.id, edge, lv: li }; } else { mat = material(plan.facade.m, plan.facade.c); pick = { t: 'facade' }; }
        const F = buf(q, I ? I.room.id + edge : 'f', mat, pick), off = A[0] * u[0] + A[1] * u[1];
        const hs = D.opens.filter(o => o.o.type !== 'gap' && abs(o.n[0] * u[0] + o.n[1] * u[1]) < .05 && P([o.x, o.y]) < o.t / 2 + .03).map(o => { const c = S([o.x, o.y]); return { a: max(c0, c - o.w / 2), b: min(c1, c + o.w / 2), y0: o.o.s, y1: min(H - .02, o.o.s + o.o.h), door: o.o.s < .05 }; }).filter(o => o.b > o.a + .001).sort((a, b) => a.a - b.a);
        let s = c0; const put = (a, b, y0, y1) => F.wall(at(a), at(b), y0, y1, n, off + a, off + b), base = I && !TILED.includes(mat.userData.m) && !(I.room.type === 'garage') && buf(q, 'plinthe', trim); const bp = (a, b) => { if (base && b - a > .02) { base.wall(at(a, .012), at(b, .012), 0, .085, n, a, b); base.quad([...at3(at(a), .085)], [...at3(at(b), .085)], [...at3(at(b, .012), .085)], [...at3(at(a, .012), .085)], [0, 1, 0], [[a, 0], [b, 0], [b, 1], [a, 1]]); } };
        let ps = c0; for (const o of hs) { put(s, o.a, 0, H); put(o.a, o.b, 0, o.y0); put(o.a, o.b, o.y1, H); s = max(s, o.b); if (o.door) { bp(ps, o.a - .07); ps = o.b + .07; } } put(s, c1, 0, H); bp(ps, c1); }
    }
    // ouvertures : tableau + menuiserie
    for (const o of D.opens) { if (o.o.type === 'gap' || o.seg.kind === 'rail') continue; const q = G(o.seg), b = buf(q, 'tab', material('peinture', '#faf9f6')), y0 = o.o.s, y1 = min(H - .02, y0 + o.o.h), c = (s, z) => [o.x + o.u[0] * s + o.n[0] * z, o.y + o.u[1] * s + o.n[1] * z], w = o.w / 2, t = o.t / 2; b.wall(c(-w, -t), c(-w, t), y0, y1, o.u, 0, o.t); b.wall(c(w, -t), c(w, t), y0, y1, [-o.u[0], -o.u[1]], 0, o.t); const Q = (y, ny) => b.quad(at3(c(-w, -t), y), at3(c(w, -t), y), at3(c(w, t), y), at3(c(-w, t), y), [0, ny, 0], [[0, 0], [o.w, 0], [o.w, o.t], [0, o.t]]); Q(y1, -1); if (y0 > .02) Q(y0, 1);
      const j = joinery(o, y1 - y0, D); j.position.set(o.x, y0, o.y); j.rotation.y = -o.ang; j.traverse(m => { if (m.isMesh) m.userData.pick = { t: 'open', id: o.o.id, lv: li }; }); q.g.add(j); }
    for (const q of grp.values()) { for (const { buf, mat, pick } of q.b.values()) mesh(buf, mat, pick, { to: q.g }); if (!lid) { const s = q.s, e = s.t / 2, d = s.dir, m = [-d[1], d[0]], c = (p, a, b) => [p[0] + d[0] * a + m[0] * b, p[1] + d[1] * a + m[1] * b], r = toMP([c(s.ca, -e, -e - .01), c(s.cb, e, -e - .01), c(s.cb, e, e + .01), c(s.ca, -e, e + .01)]); mesh(new Buf().flat(inter(D.foot, r), H), material('laque', '#e4e0d7'), null, { to: q.g }); } }
    if (!lid) { const doors = D.opens.filter(o => o.o.s < .05).map(o => { const c = (s, z) => [o.x + o.u[0] * s + o.n[0] * z, o.y + o.u[1] * s + o.n[1] * z], w = o.w / 2, t = o.t / 2 + .02; return toMP([c(-w, -t), c(w, -t), c(w, t), c(-w, t)]); }); mesh(new Buf().flat(diff(D.foot, doors), .012), material('laque', '#cfcabf'), null, { cast: false }); }
    // garde-corps des balcons et terrasses en étage
    for (const s of D.segs) if (s.kind === 'rail' && s.hosts.length === 1 && s.L > .2) { const ty = s.hosts[0].room.type; if (!(ty === 'balcon' || (ty === 'terrasse' && li > 0))) continue; const r = new T.Group(), met = material('metal', '#2f3133'), M = (gm, x, y, z, mt = met) => { const m = new T.Mesh(gm, mt); m.position.set(x, y, z); m.castShadow = !mt.transparent; m.userData.noAO = mt.transparent; r.add(m); }; const n = Math.ceil(s.L / 1.2); for (let i = 0; i <= n; i++) M(new T.BoxGeometry(.04, 1.02, .04), -s.L / 2 + i * s.L / n, .51, 0); M(new T.BoxGeometry(s.L + .04, .04, .06), 0, 1.03, 0); M(new T.BoxGeometry(s.L - .04, .86, .01), 0, .54, 0, material('verre', '#dcebea')); r.position.set((s.a[0] + s.b[0]) / 2, 0, (s.a[1] + s.b[1]) / 2); r.rotation.y = -Math.atan2(s.dir[1], s.dir[0]); g.add(r); }
  }
  items3d(lv, D, li, g, lid) {
    for (const it of lv.items) { const c = CAT[it.k]; if (!c) continue; 
      const o = buildItem(it, lv.h + SLAB); this.place(o, it, lv); o.traverse(m => { if (m.isMesh) m.userData.pick = { t: 'item', id: it.id, lv: li, slot: m.userData.slot }; if (!lid && (m.userData.slot === 'cable' || it.k === 'plafonnier')) m.visible = false; }); g.add(o); this.items.set(it.id, { o, it, lv, li });
      if (li === this.active && (it.y0 > .3 || it.k === 'rideaux')) { let b, bd = .45; for (const q of this.segs) { const d = segDist([it.x, it.y], q.s.a, q.s.b).d; if (d < bd) { bd = d; b = q; } } if (b) { (b.att ||= []).push(o); } } }
  }
  place(o, it, lv) { const c = CAT[it.k]; o.position.set(it.x, c.ceil ? lv.h - it.h : c.stair ? 0 : it.y0 || (c.flat ? .001 : 0), it.y); o.rotation.y = -it.rot; }
  stairRail(t, H, D, g) { const P = stairPath(t.k, t.w, t.d, H), [, , dx, dz] = P.top, w = t.w / 2 + .03, d = t.d / 2 + .03, s = P.s || 99, r = new T.Group(), met = material('metal', '#2f3133'); const L = [[-w, -d, w, -d, 0, -1], [w, -d, w, d, 1, 0], [w, d, -w, d, 0, 1], [-w, d, -w, -d, -1, 0]];
    for (let [x0, z0, x1, z1, nx, nz] of L) { const ex = abs(dx) > abs(dz) ? nx === Math.sign(dx) : nz === Math.sign(dz) && nx === 0; if (ex) { if (s > 9) continue; if (nx) { z0 = -d + s + .05; } else { x0 = min(x0, 0); x1 = min(x1, 0); if (x0 === x1) continue; } }
      const c = cos(t.rot), q = sin(t.rot), W = (x, z) => [t.x + x * c - z * q, t.y + x * q + z * c], m = W((x0 + x1) / 2 + nx * .12, (z0 + z1) / 2 + nz * .12); if (!D.rooms.some(I => !I.out && inPoly(I.inner, m[0], m[1]))) continue; const len = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(len / .12), M = (a, b, e, x, y, z) => { const k = new T.Mesh(new T.BoxGeometry(a, b, e), met); k.position.set(x, y, z); k.castShadow = k.receiveShadow = true; r.add(k); }; for (let i = 0; i <= n; i++) M(.014, .95, .014, x0 + (x1 - x0) * i / n, .475, z0 + (z1 - z0) * i / n); M(abs(x1 - x0) + .04, .04, abs(z1 - z0) + .04, (x0 + x1) / 2, .97, (z0 + z1) / 2); }
    r.position.set(t.x, 0, t.y); r.rotation.y = -t.rot; g.add(r); }
  collide(D, i) { const out = []; for (const poly of D.foot) for (const r of poly) for (let k = 0; k + 1 < r.length; k++) { const A = r[k], B = r[k + 1], L = dist(A, B); if (L < .01) continue; const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], hs = D.opens.filter(o => o.o.s < .1 && abs(o.n[0] * u[0] + o.n[1] * u[1]) < .05 && abs((o.x - A[0]) * u[1] - (o.y - A[1]) * u[0]) < o.t / 2 + .03).map(o => { const c = (o.x - A[0]) * u[0] + (o.y - A[1]) * u[1]; return [c - o.w / 2, c + o.w / 2]; }).filter(h => h[1] > 0 && h[0] < L).sort((a, b) => a[0] - b[0]); let s = 0; const put = (a, b) => b - a > .01 && out.push([[A[0] + u[0] * a, A[1] + u[1] * a], [A[0] + u[0] * b, A[1] + u[1] * b]]); for (const h of hs) { put(s, h[0]); s = max(s, h[1]); } put(s, L); } this.col[i] = out; }

  /* ================= lumière ================= */
  setHour(h) { this.hour = h; this.light(); this.sunShadow(); this.touch(); } // seul le soleil bouge : les ombres des lampes restent valables
  light() {
    const h = this.hour, visit = this.mode === 'visite', t = (h - 6.5) / 14, el = sin(max(0, min(1, t)) * PI) * 1.02, day = this.day = T.MathUtils.smoothstep(el, .02, .45), az = -.5 + t * 3.4 - PI * .1, low = 1 - T.MathUtils.smoothstep(el, .1, .75);
    const e = max(el * .98, .16); this.sunDir = new T.Vector3(cos(az) * cos(e), sin(e), sin(az) * cos(e)); const warm = new T.Color('#fff4e2').lerp(new T.Color('#ffb067'), low);
    const cx = (this.box[0] + this.box[2]) / 2, cz = (this.box[1] + this.box[3]) / 2, R = max(4, Math.hypot(this.box[2] - this.box[0], this.box[3] - this.box[1]) / 2 + 1.5, this.top); this.C = new T.Vector3(cx, this.top * .4, cz); this.R = R;
    for (const l of [this.sun, this.sky]) { const c = l.shadow.camera; c.left = c.bottom = -R; c.right = c.top = R; c.near = .5; c.far = R * 4 + 10; c.updateProjectionMatrix(); l.target.position.copy(this.C); l.target.updateMatrixWorld(); }
    this.sun.color.copy(warm); this.sun.visible = day > .01; this.sunI = (visit ? 5.2 : 2.9) * day; this.amb = visit ? { e: .36 * day + .07, h: 1.35 * day + .2, s: 1.5 * day } : { e: .34 * day + .10, h: .55 * day + .14, s: 1.0 * day };
    this.aim(this.sun, this.sunDir); this.sun.intensity = this.sunI; this.sky.color.set('#dfeaff'); this.hemi.groundColor.set(visit ? '#f5f0e7' : '#cbbfae'); this.r.toneMappingExposure = visit ? 1.12 : 1.0; this.base(1);
    this.scene.background = visit ? null : new T.Color('#e9e6df').lerp(new T.Color('#2b2f38'), 1 - day); this.studio.material.opacity = .12 + .16 * day; const u = this.dome.material.uniforms; u.top.value.set('#4f8fd6').lerp(new T.Color('#0b1226'), 1 - day); u.hor.value.set('#dbe8f2').lerp(new T.Color('#f0b98a'), low * .7).lerp(new T.Color('#2a3350'), 1 - day); u.sun.value.copy(this.sunDir); u.sunC.value.copy(warm).multiplyScalar(day); u.day.value = day;
    this.scene.fog = visit ? new T.Fog(u.hor.value.clone().multiplyScalar(.85), 25, 115) : null; this.setLamps();
  }
  aim(l, d) { l.position.copy(this.C).addScaledVector(d, this.R * 2 + 4); l.updateMatrixWorld(); }
  base(live) { const a = this.amb; this.sky.intensity = live ? 0 : a.s * 1.15; this.sky.visible = !live && a.s > .02; this.scene.environmentIntensity = a.e; this.hemi.intensity = a.h * (live ? 1.35 : 1); }
  setLamps() { // lampes allumées le soir, ombres calculées une seule fois
    const on = 1 - this.day; const visit = this.mode === 'visite', cap = this.mobile ? 5 : 7; for (const m of lampMaterials()) m.emissiveIntensity = .3 + on * 2.6;
    const lights = [], ref = visit ? this.cam.position : this.C; for (const { o, it, lv, li } of this.items.values()) { if (!visit && li !== this.active) continue; o.updateWorldMatrix(true, false); const room = lv.rooms.find(r => inPoly(r.p, it.x, it.y)); for (const [x, y, z, p] of o.userData.lights || []) { const v = new T.Vector3(x, y, z).applyMatrix4(o.matrixWorld); lights.push({ p, v, room, d: v.distanceTo(ref) - p * 2 }); } }
    lights.sort((a, b) => b.p - a.p); const seen = new Set(); for (const q of lights) { if (seen.has(q.room)) q.d += visit ? 3 : 40; seen.add(q.room); } lights.sort((a, b) => a.d - b.d); const n = this.lampN = min(cap, lights.length), use = on > .3 && this.warmed.has(this.mode + n) ? lights.slice(0, n) : []; // d'abord une lampe par pièce, les plus proches
    while (this.lamps.length > use.length) { const l = this.lamps.pop(); this.scene.remove(l); l.dispose(); } while (this.lamps.length < use.length) { const l = this.lamp(); this.scene.add(l); this.lamps.push(l); }
    this.lampK = (visit ? 8 : 12) * on; use.forEach((q, i) => { const l = this.lamps[i], u = l.userData; if (u.p && l.position.equals(q.v)) { u.next = null; u.p = q.p; l.intensity = q.p * this.lampK; } else { u.next = q; if (u.p) l.intensity = u.p * this.lampK; } }); this.lampRef = ref.clone();
  }
  lamp() { const l = new T.PointLight('#ffd3a1', 0, 14, 1.7); l.castShadow = true; l.shadow.mapSize.set(512, 512); l.shadow.bias = -.004; l.shadow.normalBias = .03; l.shadow.radius = 3; l.shadow.camera.near = .06; l.shadow.autoUpdate = false; l.shadow.needsUpdate = false; return l; }
  nextLamp() { // une seule lampe posée par image : son ombre redessine la scène six fois
    const l = this.lamps.find(l => l.userData.next); if (!l) return false; const u = l.userData, q = u.next; u.next = null; u.p = q.p; l.position.copy(q.v); l.intensity = q.p * this.lampK; l.shadow.needsUpdate = this.r.shadowMap.needsUpdate = true; return this.lamps.some(l => l.userData.next);
  }
  /* Les shaders dépendent du nombre de lumières. On prépare d'avance, en arrière-plan, ceux du jour, du soir et de la nuit : sinon l'image se fige quand les lampes s'allument.
     La carte graphique ne finit ce travail qu'au premier dessin : chaque shader est donc aussi dessiné une fois, un par un, dans une image minuscule. */
  async warm() {
    const id = this.warmId = (this.warmId || 0) + 1, wait = ms => new Promise(r => setTimeout(r, ms)), stale = () => id !== this.warmId; await wait(300); if (stale()) return;
    const r = this.r, n = this.lampN, key = this.mode + n, lamps = Array.from({ length: n }, () => this.lamp()), lights = [this.sun, this.sky, this.hemi, ...lamps], L = 7, cam = this.cam.clone(); cam.layers.set(L);
    const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: this.comp.renderTarget1.samples });
    const gl = r.getContext(), drawn = async () => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); do await wait(16); while (f && !stale() && gl.clientWaitSync(f, 0, 0) === gl.TIMEOUT_EXPIRED); gl.deleteSync(f); }; // laisse les images affichées passer entre deux
    const using = ([sun, sky, on], fn) => { // applique un éclairage le temps d'un appel, sans toucher à l'image affichée
      const { sun: a, sky: b } = this, was = [a.visible, b.visible], old = r.getRenderTarget(), sh = r.shadowMap.needsUpdate; a.visible = !!sun; b.visible = !!sky; this.scene.remove(...this.lamps); if (on) this.scene.add(...lamps); for (const l of lights) l.layers.enable(L); r.shadowMap.needsUpdate = false; r.setRenderTarget(rt);
      try { fn(); } finally { r.setRenderTarget(old); r.shadowMap.needsUpdate = sh; for (const l of lights) l.layers.disable(L); this.scene.remove(...lamps); if (this.lamps.length) this.scene.add(...this.lamps); [a.visible, b.visible] = was; }
    };
    try {
      for (const v of [[1, 0, 0], [1, 1, 0], [1, 0, 1], [1, 1, 1], [0, 0, 1]]) {
        if (v[2] && !n) continue; const todo = new Map();
        using(v, () => { r.compile(this.scene, this.cam); this.scene.traverseVisible(m => { if (!m.isMesh) return; const k = [r.properties.get(m.material).currentProgram?.id, m.material.transparent, m.material.side].join(); if (!this.ready.has(k)) todo.set(k, m); }); });
        do { await wait(30); if (stale()) return; } while (!r.info.programs.every(p => p.isReady()));
        for (const [k, m] of todo) { using(v, () => { const f = m.frustumCulled; m.frustumCulled = false; m.layers.enable(L); try { r.render(this.scene, cam); } finally { m.layers.disable(L); m.frustumCulled = f; } }); await drawn(); if (stale()) return; this.ready.add(k); }
      }
    } catch (e) { console.warn('shaders', e); /* au pire, préparation au premier affichage */ } finally { rt.dispose(); }
    if (!this.warmed.has(key)) { this.warmed.add(key); this.setLamps(); this.touch(); }
  }
  sunShadow() { this.sun.shadow.needsUpdate = this.r.shadowMap.needsUpdate = true; }
  shadows() { this.sun.shadow.needsUpdate = true; this.sky.shadow.needsUpdate = true; this.r.shadowMap.needsUpdate = true; for (const l of this.lamps) l.shadow.needsUpdate = true; }

  /* ================= boucle ================= */
  loop(now) {
    if (!this.on) return; requestAnimationFrame(this.loop); const dt = min(.05, (now - this.last) / 1000 || .016); this.last = now;
    if (this.mode === 'visite') this.step(dt); else this.orbit.update();
    if (this.fly) { const f = this.fly; f.t = min(1, f.t + dt / .7); const k = f.t * f.t * (3 - 2 * f.t); this.cam.position.lerpVectors(f.p0, f.p1, k); this.orbit.target.lerpVectors(f.t0, f.t1, k); if (f.t === 1) this.fly = null; this.touch(); }
    if (this.paused) return; this.frame(now);
  }
  frame(now = 0) {
    if (this.n > this.max) return; const live = this.dirty; this.dirty = false;
    if (live) { this.moved = now; this.updateCut(); if (this.lamps.length && this.mode === 'visite' && this.lampRef.distanceTo(this.cam.position) > 1.5) this.setLamps(); this.cam.clearViewOffset(); this.aim(this.sun, this.sunDir); this.base(1); if (this.ref) this.sunShadow(); this.ref = false; const more = this.nextLamp(); this.n = 1; this.acc.w = 1; this.ao.enabled = !this.slow; const t0 = performance.now(); this.comp.render(); const d = now - (this.pt || 0); if (d < 200) this.ms = this.ms * .9 + d * .1; if (this.ms > 36) this.slow = true; this.pt = now; void t0; if (more) this.dirty = true; return; }
    if (now - this.moved < 160 && now) return; // laisse la caméra se poser
    this.ao.enabled = true; const i = this.n++; this.ao.gtaoMaterial.uniforms.tNoise.value = this.noises[i % this.noises.length]; const h = (k, b) => { let f = 1, r = 0; while (k > 0) { f /= b; r += f * (k % b); k = Math.floor(k / b); } return r; }, a = h(i, 2), b = h(i, 3), c = h(i, 5), d = h(i, 7); const w = this.W, H = this.Hh; this.cam.setViewOffset(w, H, a - .5, b - .5, w, H);
    const s = this.sunDir.clone(), sp = .022; s.x += (c - .5) * sp * 2; s.y += (d - .5) * sp; s.z += (a - .5) * sp * 2; this.aim(this.sun, s.normalize()); const y = Math.sqrt(1 - b * .93), q = Math.sqrt(1 - y * y), f = c * PI * 2 + i * 2.4; this.aim(this.sky, new T.Vector3(cos(f) * q, y, sin(f) * q)); this.base(0); this.sun.shadow.needsUpdate = this.sky.shadow.needsUpdate = this.r.shadowMap.needsUpdate = true; this.ref = true; this.acc.w = 1 / (i + 3); this.comp.render();
  }
  async photo() { await this.warming; while (this.n <= this.max) { this.frame(0); if (this.n % 6 === 0) await new Promise(r => setTimeout(r)); } this.comp.render(); return new Promise(r => this.canvas.toBlob(r, 'image/jpeg', .93)); }

  /* ================= caméra ================= */
  updateCut(force) { if (this.mode === 'visite') return; const d = this.cam.position.clone().sub(this.orbit.target); d.y = 0; const steep = d.length() < .15 * this.cam.position.distanceTo(this.orbit.target); d.normalize(); for (const q of this.segs) { const v = this.cut && !steep && q.s.n[0] * d.x + q.s.n[1] * d.z > .3; if (v === q.hid && !force) continue; q.hid = v; for (const g of [q.g, ...(q.att || [])]) g.traverse(m => { if (!m.isMesh) return; m.userData.mat ||= m.material; m.material = v ? HID : m.userData.mat; m.userData.hid = v; }); } }
  setMode(m, at) { this.mode = m; this.W = 0; this.orbit.enabled = m === 'maquette'; if (at) this.goTo(at); }
  home(anim) { const b = this.box, w = b[2] - b[0], d = b[3] - b[1], y = this.elev[this.active], t1 = new T.Vector3((b[0] + b[2]) / 2, y + .4, (b[1] + b[3]) / 2), asp = this.cam.aspect, f = this.cam.fov * PI / 360, dir = new T.Vector3(.34, 1.02, .72).normalize(), r = this.fitDist(t1, dir, f, asp), p1 = t1.clone().addScaledVector(dir, r); if (anim) this.fly = { t: 0, p0: this.cam.position.clone(), p1, t0: this.orbit.target.clone(), t1 }; else { this.cam.position.copy(p1); this.orbit.target.copy(t1); this.orbit.update(); } this.touch(); }
  fitDist(t, dir, f, asp) { const b = this.box, y = this.elev[this.active], rt = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), dir).normalize(), up = new T.Vector3().crossVectors(dir, rt), sheet = this.pad || 0; let r = 4; for (const x of [b[0], b[2]]) for (const z of [b[1], b[3]]) for (const h of [y, y + 2.5]) { const v = new T.Vector3(x, h, z).sub(t), k = v.dot(dir); r = max(r, k + abs(v.dot(rt)) / (Math.tan(f) * asp * .93), k + abs(v.dot(up)) / (Math.tan(f) * (.84 - sheet))); } return r; }
  topView() { const t1 = this.orbit.target.clone(), r = this.cam.position.distanceTo(t1); this.fly = { t: 0, p0: this.cam.position.clone(), p1: t1.clone().add(new T.Vector3(0, r, .01)), t0: t1.clone(), t1 }; }
  goTo({ lv, x, y, yaw }) { const w = this.walk; Object.assign(w, { x, z: y, lv, y: this.elev[lv], pitch: -.06 }); if (yaw != null) w.yaw = yaw; else { let best = -1; for (let i = 0; i < 24; i++) { const a = i / 24 * PI * 2, d = [-sin(a), -cos(a)]; let m = 14; for (const s of this.col[lv] || []) { const r = rayHit([x, y], d, s[0], s[1]); if (r != null && r < m) m = r; } if (m > best) { best = m; w.yaw = a; } } } this.stepCam(); this.touch(); }
  stepCam() { const w = this.walk; this.cam.position.set(w.x, w.y + EYE, w.z); this.cam.rotation.set(w.pitch, w.yaw, 0, 'YXZ'); this.cam.updateMatrixWorld(); }
  ground(x, z, cur) { let g = -1e9; const E = this.elev; this.plan.levels.forEach((l, i) => { const D = this.D[i]; if (E[i] <= cur + .5 && E[i] > g && !this.holes[i].some(h => inPoly(h[0][0], x, z)) && (D.rooms.some(I => inPoly(I.room.p, x, z)) || D.shell.some(p => inPoly(p[0], x, z)))) g = E[i]; for (const t of l.items) if (CAT[t.k].stair) for (const y of stairHeight(t, l.h + SLAB, x, z) || []) if (E[i] + y <= cur + .5 && E[i] + y > g) g = E[i] + y; }); return g < -1e8 ? -.12 : g; }
  step(dt) {
    const w = this.walk, k = this.keys, K = (...a) => a.some(c => k.has(c)) ? 1 : 0; let f = K('ArrowUp', 'KeyW', 'KeyZ') - K('ArrowDown', 'KeyS') - this.joy[1], s = K('KeyD') - K('KeyA', 'KeyQ') + this.joy[0]; const turn = K('ArrowLeft') - K('ArrowRight'); if (turn) { w.yaw += turn * dt * 1.7; this.touch(); }
    const l = Math.hypot(f, s); if (l > .05) { const v = 1.9 * min(1, l) / l * dt, cy = cos(w.yaw), sy = sin(w.yaw); let x = w.x + (-sy * f + cy * s) * v, z = w.z + (-cy * f - sy * s) * v; let li = 0; this.elev.forEach((e, i) => { if (e <= w.y + 1.0) li = i; }); for (let n = 0; n < 3; n++) for (const [a, b] of this.col[li] || []) { const q = segDist([x, z], a, b); if (q.d < .2 && q.d > 1e-5) { x = q.q[0] + (x - q.q[0]) / q.d * .2; z = q.q[1] + (z - q.q[1]) / q.d * .2; } } w.x = x; w.z = z; this.touch(); }
    const g = this.ground(w.x, w.z, w.y); if (abs(g - w.y) > .002) { w.y += (g - w.y) * min(1, dt * 9); this.touch(); } let li = 0; this.elev.forEach((e, i) => { if (w.y > e - .3) li = i; }); if (li !== w.lv) { w.lv = li; this.cb.level?.(li); } this.stepCam();
  }

  /* ================= interactions ================= */
  pick(cx, cy) { const r = this.canvas.getBoundingClientRect(); this.ray.setFromCamera(new T.Vector2((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1), this.cam); for (const h of this.ray.intersectObjects(this.root.children, true)) { if (h.object.userData.hid || !h.object.isMesh) continue; const p = h.object.userData.pick; if (p) return { ...p, point: h.point }; if (!h.object.material.transparent) return null; } return null; }
  plane(cx, cy, y) { const r = this.canvas.getBoundingClientRect(); this.ray.setFromCamera(new T.Vector2((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1), this.cam); const p = new T.Vector3(); return this.ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -y), p) ? [p.x, p.z] : null; }
  select(sel) { this.sel = sel; if (this.mark) { this.mark.parent?.remove(this.mark); this.mark.geometry.dispose(); this.mark = null; } const q = sel?.t === 'item' && this.items?.get(sel.id); if (q) { const h = CAT[q.it.k].stair ? q.lv.h : q.it.h, g = new T.EdgesGeometry(new T.BoxGeometry(q.it.w + .04, h + .03, q.it.d + .04)); this.mark = new T.LineSegments(g, new T.LineBasicMaterial({ color: '#2447e6' })); this.mark.position.y = h / 2; q.o.add(this.mark); } this.touch(); }
  moveItem(it) { const q = this.items.get(it.id); if (q) { this.place(q.o, it, q.lv); this.shadows(); this.touch(); } }
  bindInput() {
    const c = this.canvas, P = new Map(); let down = null, drag = null, look = false;
    c.addEventListener('pointerdown', e => { P.set(e.pointerId, [e.clientX, e.clientY]); c.focus?.(); if (P.size > 1) { down = null; return; } down = [e.clientX, e.clientY, performance.now()]; this.fly = null;
      if (this.sel?.t === 'item') { const p = this.pick(e.clientX, e.clientY); if (p?.t === 'item' && p.id === this.sel.id) { const q = this.items.get(p.id), y = this.elev[q.li] + (this.mode === 'visite' ? 0 : 0), at = this.plane(e.clientX, e.clientY, p.point.y); if (at) { drag = { q, y: p.point.y, dx: q.it.x - at[0], dy: q.it.y - at[1], moved: false }; this.orbit.enabled = false; } void y; } } look = this.mode === 'visite' && !drag; c.setPointerCapture(e.pointerId); }, true);
    c.addEventListener('pointermove', e => { const o = P.get(e.pointerId); if (!o) return; if (drag) { if (!drag.moved && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) return; const at = this.plane(e.clientX, e.clientY, drag.y); if (at) { drag.moved = true; this.cb.drag(drag.q.it, at[0] + drag.dx, at[1] + drag.dy, drag.q.li); this.moveItem(drag.q.it); } } else if (look && P.size === 1) { const k = 2.6 / this.Hh; this.walk.yaw += (e.clientX - o[0]) * k; this.walk.pitch = max(-1.2, min(1.2, this.walk.pitch + (e.clientY - o[1]) * k)); this.touch(); } P.set(e.pointerId, [e.clientX, e.clientY]); });
    const up = e => { P.delete(e.pointerId); if (drag) { const m = drag.moved; drag = null; this.orbit.enabled = this.mode === 'maquette'; if (m) { this.cb.dragEnd(); down = null; return; } } if (down && e.type === 'pointerup' && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 7 && performance.now() - down[2] < 600) this.cb.tap(this.pick(e.clientX, e.clientY)); if (!P.size) down = null; }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    addEventListener('keydown', e => { if (!this.on || this.mode !== 'visite' || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) || e.ctrlKey || e.metaKey) return; if (/^(Arrow|Key[WASDQZ])/.test(e.code)) { this.keys.add(e.code); e.preventDefault(); } }); addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
  }
}
const at3 = (p, y) => [p[0], y, p[1]];
function rayHit(p, d, a, b) { const e = [b[0] - a[0], b[1] - a[1]], k = d[0] * e[1] - d[1] * e[0]; if (abs(k) < 1e-9) return null; const w = [a[0] - p[0], a[1] - p[1]], t = (w[0] * e[1] - w[1] * e[0]) / k, s = (w[0] * d[1] - w[1] * d[0]) / k; return t > 0 && s >= 0 && s <= 1 ? t : null; }

/* ---------- portes et fenêtres ---------- repère : x le long du mur, z vers la pièce hôte, y depuis l'appui */
function joinery(q, H, D) {
  const o = q.o, w = q.w, t = q.t, g = new T.Group(), ty = o.type, col = o.c || (ty === 'entree' ? '#3c4a44' : ty === 'garage' ? '#d9d6cf' : WHITE), fm = material(o.m || 'laque', col), trim = material(o.m || 'laque', ty === 'entree' ? WHITE : col), met = material('metal', '#8d8b86'), gl = material('verre', '#dcebea');
  const box = (P, m, a, b, c, x, y, z) => { const k = new T.Mesh(new T.BoxGeometry(a, b, c), m); k.position.set(x, y + b / 2, z); k.castShadow = !m.transparent; k.receiveShadow = !m.transparent; k.userData.noAO = m.transparent; P.add(k); return k; };
  const door = ['porte', 'double', 'coulissante', 'entree', 'passage'].includes(ty), sv = o.fv ? -1 : 1, sh = o.fh ? -1 : 1;
  if (door) { // huisserie + chambranles
    const j = .035; box(g, trim, j, H, t + .01, -w / 2 + j / 2, 0, 0); box(g, trim, j, H, t + .01, w / 2 - j / 2, 0, 0); box(g, trim, w, j, t + .01, 0, H - j, 0);
    for (const z of [-1, 1]) { const Z = z * (t / 2 + .008); box(g, trim, .065, H + .05, .016, -w / 2 - .02, 0, Z); box(g, trim, .065, H + .05, .016, w / 2 + .02, 0, Z); box(g, trim, w + .105, .065, .016, 0, H - .012, Z); }
    if (ty === 'passage') return g; const iw = w - j * 2, ih = H - j - .008, open = o.open ?? (ty === 'entree' ? 0 : 1.35);
    const leaf = (lw, hinge, dir) => { const p = new T.Group(); p.position.set(hinge * iw / 2, .006, sv * (t / 2 - .02)); const l = new T.Group(); p.add(l); const cx = -hinge * lw / 2; box(l, fm, lw - .004, ih, .04, cx, 0, 0); const ph = [[.12, ih * .36], [ih * .36 + .24, ih - ih * .36 - .36]]; for (const [y, h] of ph) for (const z of [-1, 1]) { const e = .012, X = lw - .26; for (const [a, b, x, yy] of [[X, e, cx, y], [X, e, cx, y + h - e], [e, h, cx - X / 2, y], [e, h, cx + X / 2, y]]) box(l, fm, a, b, .008, x, yy, z * .023); box(l, fm, X - .06, h - .06, .006, cx, y + .03, z * .021); }
      for (const z of [-1, 1]) { box(l, met, .045, .17, .008, -hinge * (lw - .06), 1.0, z * .024); box(l, met, .12, .018, .018, -hinge * (lw - .1), 1.06, z * .058); box(l, met, .018, .018, .045, -hinge * (lw - .055), 1.06, z * .042); } p.rotation.y = -hinge * sv * open * -1 * dir; g.add(p); };
    if (ty === 'coulissante') { const l = new T.Group(); box(l, fm, w + .06, ih + .02, .035, 0, .01, 0); box(l, met, .03, .24, .012, sh * (w / 2 - .05), .95, .02); l.position.set(-sh * (open > .1 ? w * .93 : 0), 0, sv * (t / 2 + .045)); g.add(l); box(g, met, w * 2 + .1, .035, .02, -sh * w * .48, H + .045, sv * (t / 2 + .03)); }
    else if (ty === 'double') { leaf(iw / 2, -1, 1); leaf(iw / 2, 1, 1); } else leaf(iw, -sh, 1);
    return g;
  }
  if (ty === 'garage') { const n = 5; for (let i = 0; i < n; i++) box(g, fm, w - .02, H / n - .008, .04, 0, i * H / n, -t * .2); return g; }
  const z = q.seg.kind === 'ext' ? -t / 2 + .075 : 0, f = .055, n = ty === 'baie' ? (w > 2.8 ? 3 : 2) : ty === 'fenetre1' ? 1 : w > .85 ? 2 : 1, big = ty === 'baie' || ty === 'portefen'; // q.n pointe vers l'intérieur
  box(g, fm, f, H, .07, -w / 2 + f / 2, 0, z); box(g, fm, f, H, .07, w / 2 - f / 2, 0, z); box(g, fm, w, f, .07, 0, H - f, z); box(g, fm, w, big ? .03 : f, .07, 0, 0, z);
  const iw = w - 2 * f, pw = iw / n, y0 = big ? .03 : f, ph = H - f - y0; for (let i = 0; i < n; i++) { const x = -iw / 2 + pw * (i + .5), zz = z + (ty === 'baie' ? (i % 2 ? .02 : -.015) : .012), s = ty === 'baie' ? .045 : .05; box(g, fm, s, ph, .045, x - pw / 2 + s / 2, y0, zz); box(g, fm, s, ph, .045, x + pw / 2 - s / 2, y0, zz); box(g, fm, pw, s, .045, x, y0, zz); box(g, fm, pw, s, .045, x, y0 + ph - s, zz); box(g, gl, pw - 2 * s, ph - 2 * s, .012, x, y0 + s, zz); }
  if (n > 1 || !big) box(g, met, .016, .12, .03, n > 1 ? .012 : w / 2 - f - .025, big ? 1.0 : H * .42, z + .05);
  if (!big && q.seg.kind === 'ext') { box(g, trim, w + .08, .028, t / 2 - z + .04, 0, -.028, (t / 2 + z) / 2 + .02); box(g, material('pierre', '#c9c4b8'), w + .06, .04, .12, 0, -.04, -t / 2 + .0); }
  return g;
}
