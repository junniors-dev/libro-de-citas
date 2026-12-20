// Service worker: guarda la app en el teléfono para que abra sin señal.
//
// - La app (HTML, JS, iconos): se sirve la copia guardada al instante y, si hay señal, se pregunta
//   a GitHub si hay algo nuevo (cache: 'no-cache') y se guarda por detrás. Lo nuevo se ve al abrirla otra vez.
// - Los módulos JS y el CSS se piden con ?v=N y se buscan con esa versión exacta: así el HTML y el JS
//   guardados siempre son de la misma versión (si no, el import falla y la app no arranca).
// - Las fuentes de Google: igual que la app, y se guardan la primera vez que se usan.
// - Las llamadas a la API (POST a script.google.com) no pasan por aquí: siempre van a la red.
//
// Al cambiar cualquier archivo de APP, sube VERSION y la ?v= en index.html y en los imports de js/.

const VERSION = 'v8';
const CACHE_APP = `libro-app-${VERSION}`;
const CACHE_FUENTES = 'libro-fuentes-v1';
const APP = [
  './',
  'css/estilos.css?v=8',
  'js/red.js?v=8',
  'js/app.js?v=8',
  'js/api.js?v=8',
  'js/notas.js?v=8',
  'js/cita.js?v=8',
  'js/marcos.js?v=8',
  'js/fotos.js?v=8',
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
  } else if (url.origin === self.location.origin) {
    // Abrir la app (con o sin ?v=, #vincular…) siempre es la misma página.
    const navegacion = peticion.mode === 'navigate';
    const clave = navegacion ? new Request(new URL('./', self.location).href) : peticion;
    const red = () => fetch(navegacion ? clave.url : peticion.url, { cache: 'no-cache', credentials: 'same-origin' });
    evento.respondWith(copiaYActualiza(evento, CACHE_APP, clave, red));
  }
});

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
