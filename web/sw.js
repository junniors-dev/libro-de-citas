// Service worker: guarda la app en el teléfono para que abra sin señal.
//
// - La app (HTML, JS, iconos): se sirve la copia guardada al instante y, si hay señal,
//   se actualiza por detrás (stale-while-revalidate). Una versión nueva se ve al abrirla otra vez.
// - Las fuentes de Google: igual, y se guardan la primera vez que se usan.
// - Las llamadas a la API (POST a script.google.com) no pasan por aquí: siempre van a la red.
//
// Sube VERSION cuando cambie la lista de archivos de APP.

const VERSION = 'v1';
const CACHE_APP = `libro-app-${VERSION}`;
const CACHE_FUENTES = 'libro-fuentes-v1';
const APP = [
  './',
  'index.html',
  'js/api.js',
  'manifest.webmanifest',
  'iconos/apple-touch-icon.png',
  'iconos/icono-192.png',
  'iconos/favicon-32.png',
  'dev/mock.ejemplo.js',
];
const ORIGENES_FUENTES = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', evento => {
  evento.waitUntil(caches.open(CACHE_APP).then(c => c.addAll(APP)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', evento => {
  evento.waitUntil((async () => {
    const vigentes = [CACHE_APP, CACHE_FUENTES];
    for (const nombre of await caches.keys()) {
      if (nombre.startsWith('libro-') && !vigentes.includes(nombre)) await caches.delete(nombre);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', evento => {
  const peticion = evento.request;
  if (peticion.method !== 'GET') return;
  const url = new URL(peticion.url);

  if (ORIGENES_FUENTES.includes(url.origin)) {
    evento.respondWith(copiaYActualiza(evento, CACHE_FUENTES, peticion, peticion));
  } else if (url.origin === self.location.origin) {
    // Abrir la app (con o sin ?v=, #vincular…) siempre es la misma página.
    const clave = peticion.mode === 'navigate' ? new Request('./') : peticion;
    evento.respondWith(copiaYActualiza(evento, CACHE_APP, peticion, clave));
  }
});

async function copiaYActualiza(evento, nombreCache, peticion, clave) {
  const cache = await caches.open(nombreCache);
  const guardada = await cache.match(clave, { ignoreSearch: true });
  // Sin señal, fetch falla y queda en null: se usa lo guardado.
  const deLaRed = fetch(peticion)
    .then(async respuesta => {
      if (respuesta.ok) await cache.put(clave, respuesta.clone());
      return respuesta;
    })
    .catch(() => null);
  if (guardada) {
    evento.waitUntil(deLaRed); // la actualización por detrás termina aunque ya se respondió
    return guardada;
  }
  return (await deLaRed) || Response.error();
}
