// Vignettes du catalogue et symboles vus de dessus, rendus à partir des vrais modèles 3D.
import * as T from '../vendor/three.module.min.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { buildItem, newItem, CAT } from './furniture.js';
let R, S, L, env; const cache = new Map(), queue = []; let busy = false;
function init() { R = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); R.toneMapping = T.NeutralToneMapping; S = new T.Scene(); const p = new T.PMREMGenerator(R); env = p.fromScene(new RoomEnvironment(), .04).texture; S.environment = env; S.environmentIntensity = .55; L = new T.DirectionalLight('#fff6e8', 2.2); S.add(L, new T.HemisphereLight('#fff', '#b9ad9c', .9)); }
function render(it, top) {
  if (!R) init(); const c = CAT[it.k], o = buildItem(it, 2.6), h = c.stair ? 2.6 : it.h; S.add(o); let cam, w, d; void h;
  if (top) { w = it.w + .1; d = it.d + .1; const k = Math.min(110, 420 / Math.max(w, d)); R.setSize(Math.ceil(w * k), Math.ceil(d * k), false); cam = new T.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, .01, 20); cam.up.set(0, 0, -1); cam.position.set(0, 10, 0); cam.lookAt(0, 0, 0); L.position.set(-3, 9, -4); }
  else { R.setSize(176, 176, false); const bb = new T.Box3().setFromObject(o), ce = bb.getCenter(new T.Vector3()), r = bb.getSize(new T.Vector3()).length() / 2 * 1.02; cam = new T.PerspectiveCamera(24, 1, .1, 100); const v = new T.Vector3(.62, c.ceil && it.k !== 'suspension' ? -.6 : .5, 1).normalize().multiplyScalar(r / Math.sin(12 * Math.PI / 180)); cam.position.copy(v).add(ce); cam.lookAt(ce); L.position.set(-3, 6, 5); }
  R.render(S, cam); S.remove(o); const cv = document.createElement('canvas'); cv.width = R.domElement.width; cv.height = R.domElement.height; cv.getContext('2d').drawImage(R.domElement, 0, 0); return cv;
}
function pump() { if (busy) return; busy = true; const go = () => { const t = performance.now(), done = new Set(); while (queue.length && performance.now() - t < 14) { const q = queue.shift(); try { cache.set(q.key, render(q.it, q.top)); } catch (e) { console.warn(e); cache.set(q.key, document.createElement('canvas')); } done.add(q.cb); } done.forEach(f => f()); if (queue.length) setTimeout(go, 8); else busy = false; }; setTimeout(go, 0); }
export function topSprite(it, cb) { const key = 't' + it.k + it.w + ',' + it.d + ',' + it.h + JSON.stringify(it.m || {}); const v = cache.get(key); if (v !== undefined) return v; cache.set(key, null); queue.push({ key, it: { ...it }, top: 1, cb }); pump(); return null; }
export function thumb(k, cb) { const key = 'i' + k, v = cache.get(key); if (v !== undefined) return v; cache.set(key, null); queue.push({ key, it: newItem(k, 0, 0), cb: () => cb() }); pump(); return null; }
// attend que les symboles de ces meubles soient prêts
export async function ready(items, ms = 9000) { const end = performance.now() + ms, l = items.filter(t => !CAT[t.k].stair && !CAT[t.k].ceil); while (l.filter(t => topSprite(t, () => {}) === null).length && performance.now() < end) await new Promise(r => setTimeout(r, 30)); }
