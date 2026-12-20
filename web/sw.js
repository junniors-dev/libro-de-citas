// Service worker: guarda la app en el teléfono para que abra sin señal.
//
// - El HTML: siempre el que guardó la instalación de esta versión (va junto con sus módulos).
// - JS, CSS e iconos: se sirve la copia guardada al instante y, si hay señal, se pregunta a GitHub
//   si hay algo nuevo (cache: 'no-cache') y se guarda por detrás.
// - Una versión nueva llega con un sw.js nuevo (VERSION distinta): se instala con todo lo suyo y
//   se ve al abrir la app otra vez.
// - Los módulos JS y el CSS se piden con ?v=N y se buscan con esa versión exacta: así el HTML y el JS
//   guardados siempre son de la misma versión (si no, el import falla y la app no arranca).
// - Las fuentes de Google: igual que la app, y se guardan la primera vez que se usan.
// - Las llamadas a la API (POST a script.google.com) no pasan por aquí: siempre van a la red.
//
// Al cambiar cualquier archivo de APP, sube VERSION y la ?v= en index.html y en los imports de js/.

const VERSION = 'v10';
const CACHE_APP = `libro-app-${VERSION}`;
const CACHE_FUENTES = 'libro-fuentes-v1';
const APP = [
  './',
  'css/estilos.css?v=10',
  'js/red.js?v=10',
  'js/app.js?v=10',
  'js/api.js?v=10',
  'js/notas.js?v=10',
  'js/cita.js?v=10',
  'js/marcos.js?v=10',
  'js/fotos.js?v=10',
  'manifest.webmanifest',
  'iconos/apple-touch-icon.png',
  'iconos/icono-192.png',
  'iconos/favicon-32.png',
  'dev/mock.ejemplo.js',
];
const ORIGENES_FUENTES = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', evento => {
  // cache: 'reload' salta la caché HTTP del navegador: se guardan las versiones recién publicadas.
  evento.waitUntil(
    caches.open(CACHE_APP)
      .then(c => c.addAll(APP.map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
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
    evento.respondWith(copiaYActualiza(evento, CACHE_FUENTES, peticion, () => fetch(peticion)));
  } else if (url.origin === self.location.origin && peticion.mode === 'navigate') {
    // Abrir la app (con o sin ?v=, #vincular…) siempre es la misma página. El HTML de esta versión
    // es el que guardó la instalación y no se actualiza por detrás: si se guardara aquí el HTML
    // nuevo, pediría módulos ?v= que esta caché no tiene y sin señal la app no abriría.
    // Lo nuevo llega con el service worker nuevo, que trae su HTML y sus módulos juntos.
    evento.respondWith(htmlDeEstaVersion());
  } else if (url.origin === self.location.origin) {
    const red = () => fetch(peticion.url, { cache: 'no-cache', credentials: 'same-origin' });
    evento.respondWith(copiaYActualiza(evento, CACHE_APP, peticion, red));
  }
});

async function htmlDeEstaVersion() {
  const cache = await caches.open(CACHE_APP);
  const clave = new URL('./', self.location).href;
  const guardada = await cache.match(clave);
  if (guardada) return guardada;
  try {
    return await fetch(clave, { cache: 'no-cache', credentials: 'same-origin' });
  } catch {
    return Response.error();
  }
}

async function copiaYActualiza(evento, nombreCache, clave, pedirALaRed) {
  const cache = await caches.open(nombreCache);
  const guardada = await cache.match(clave);
  // Sin señal, la petición falla y queda en null: se usa lo guardado.
  const deLaRed = pedirALaRed()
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
