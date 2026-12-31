// Ouverture hors ligne : le réseau d'abord (toujours la dernière version), la copie locale sinon.
const CACHE = 'plan3d-1';
const FILES = ['./', 'css/app.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png',
  ...['auto', 'backup', 'check', 'dossier', 'furniture', 'main', 'materials', 'model', 'pdf', 'plan2d', 'quantities', 'scene3d', 'sprites'].map(f => `js/${f}.js`),
  ...['BufferGeometryUtils', 'CopyShader', 'EffectComposer', 'GTAOPass', 'GTAOShader', 'MaskPass', 'OrbitControls', 'OutputPass', 'OutputShader', 'Pass', 'PoissonDenoiseShader', 'RenderPass', 'RoomEnvironment', 'ShaderPass', 'SimplexNoise', 'polygon-clipping', 'three.core.min', 'three.module.min'].map(f => `vendor/${f}.js`), 'vendor/hanken-grotesk.woff2'];

addEventListener('install', e => { skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); });
addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('plan3d-') && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const q = e.request; if (q.method !== 'GET' || !q.url.startsWith(registration.scope)) return;
  e.respondWith(fetch(q, { cache: 'no-cache' }).then(r => { if (r.ok && r.status === 200) { const k = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(q, k))); } return r; })
    .catch(async () => await caches.match(q, { ignoreSearch: true }) || (q.mode === 'navigate' ? await caches.match('./') : null) || Response.error()));
});
