# Libro de citas: plan (v3, 18·12·2026)

Una app para el iPhone que copia el librito de 100 citas. En cada cita se suben 2 fotos, que van a la carpeta de esa
cita en Drive. Con las 2 fotos, la cita se marca sola como hecha. Tiene que funcionar **durante la cita**, aunque no
haya señal, y el código es **open source**.

## Por qué cambia la arquitectura

Una web app hecha solo con Apps Script no sirve en la cita:

| Necesidad | Solo Apps Script | PWA + Apps Script de backend |
|---|---|---|
| Abrir sin señal | ❌ no admite service worker, la página siempre viene de Google | ✅ la app queda guardada en el iPhone |
| Icono en la pantalla de inicio | ⚠️ solo abre Safari con la barra de Google | ✅ pantalla completa, como una app |
| Sacar la foto sin señal y subirla después | ❌ la subida falla | ✅ cola en el teléfono que se vacía al volver la señal |
| Open source | ⚠️ el código vive en la cuenta de Google | ✅ repo público en GitHub y GitHub Pages gratis |
| Fotos y datos privados | ✅ | ✅ siguen solo en tu Drive y tu Sheet |

**Decisión: PWA en GitHub Pages + Apps Script como API.** Cuesta 0: GitHub Pages es gratis para repos públicos y
Apps Script es gratis.

```
 iPhone (PWA instalada)                     Google (tu cuenta)
 ┌──────────────────────────┐   HTTPS POST   ┌───────────────────────────┐
 │ índice, cita, cámara     │ ─────────────► │ Apps Script  doPost(e)    │
 │ service worker (offline) │   text/plain   │  · valida el token        │
 │ IndexedDB:               │ ◄───────────── │  · Sheet: datos + ids     │
 │  · citas en caché        │      JSON      │  · Drive: fotos en la     │
 │  · fotos por subir       │                │    carpeta de cada cita   │
 └──────────────────────────┘                └───────────────────────────┘
        ▲ se sirve desde GitHub Pages (solo código, sin datos personales)
```

## Lo que hay que cuidar

- **iPhone sin Background Sync**: iOS no sube nada con la app cerrada. La cola se vacía al abrir la app y con el
  evento `online`, y se ve un aviso "2 fotos por subir".
- **Almacenamiento en iOS**: Safari borra los datos de las webs que no se visitan en 7 días, pero las apps
  añadidas a la pantalla de inicio no entran en esa regla. Por eso hay que instalarla desde Compartir → Añadir a
  pantalla de inicio, y la app lo explica la primera vez.
- **Fotos del iPhone**: con `accept="image/*"` iOS entrega JPEG aunque la foto sea HEIC. Se reduce en un canvas a
  1600 px de lado mayor, JPEG al 0,82 (300–500 KB), muy por debajo del límite de iOS (16 Mpx de canvas) y del de
  Apps Script (50 MB por petición).
- **CORS con Apps Script**: `fetch` con `Content-Type: text/plain` (así no hay preflight) a la URL `/exec`.
  La respuesta llega por una redirección a googleusercontent, que permite cualquier origen. **Se prueba primero
  en la fase 2**, porque todo lo demás depende de esto.
- **Seguridad**: la API se publica como "cualquiera" para que el `fetch` funcione sin cookies, así que cada
  petición lleva un token secreto. El token vive en las propiedades del script y en el teléfono, nunca en el repo.
  Cada teléfono se vincula una sola vez con un enlace `…/#vincular=<url>&<token>`. El fragmento `#` no viaja al servidor.
- **Fotos en el teléfono**: Drive no las muestra sin sesión, así que la API las devuelve en base64 y la PWA las
  guarda en IndexedDB. Una foto vista una vez se ve después sin señal.
- **Fecha de la cita**: se toma del EXIF de la foto (`DateTimeOriginal`) si lo trae; si no, la fecha del día. Así
  una cita queda bien fechada aunque las fotos se suban al día siguiente.
- **Dos teléfonos a la vez**: `LockService` en el servidor. Si los dos suben al mismo marco, gana el último y la
  foto anterior va a la papelera de Drive (no se borra para siempre).
- **Open source sin datos personales**: no van al repo los ids de Drive, la URL de la API, el token ni la lista de
  las 100 citas del libro (tiene autor). Los nombres se leen de las carpetas en tiempo de ejecución, y el repo trae
  un `mock.ejemplo.js` con citas genéricas. `dev/mock.js` va en `.gitignore`. Licencia MIT.

## Estructura del repo

```
libro-de-citas/
├── web/                  → GitHub Pages (la PWA)
│   ├── index.html        índice + página de cita (una sola vista con rutas #/cita/88)
│   ├── app.js  api.js  cola.js  fotos.js
│   ├── sw.js             service worker: caché de la app + fuentes
│   ├── manifest.webmanifest  iconos/ (corazón rojo, 180 px apple-touch-icon)
│   └── dev/mock.ejemplo.js
├── apps-script/          → clasp (rootDir)
│   ├── Api.js            doPost: listar, subirFoto, borrarFoto, guardarNota, obtenerFoto
│   ├── Hoja.js           crearHoja() desde las carpetas, lectura y escritura por lotes
│   ├── Drive.js          subir, mandar a la papelera, renombrar con ✅
│   └── appsscript.json
├── api/                  contrato OpenAPI + colección de Postman (pruebas)
├── .github/workflows/pages.yml
├── LICENSE  README.md (español: cómo montarlo en tu propio Drive)
```

## Fases

Cada fase se explica antes de hacerla y termina con algo que se puede ver o probar.

| # | Fase | Qué sale | Skills · plugins · MCP |
|---|---|---|---|
| 1 | Índice con el diseño | ✅ hecha (18·12) | `frontend-design`, navegador integrado (celular y escritorio) |
| 2 | Repo y prueba de la API | ✅ hecha (18·12): repo público, clasp y conexión probada desde el iPhone | `google-apps-script`, `gh` |
| 3 | Datos | ✅ hecha (18·12): la Sheet con las 100 carpetas y la acción `listar` | MCP de Google Drive y Google Sheets |
| 4 | PWA instalable y offline | ✅ hecha (18·12): icono, abre en modo avión | `pwa-development` |
| 5 | Página de cita | ✅ hecha (18·12): rutas, polaroids, nota que se guarda sola | `frontend-ui-engineering`, `web-design-guidelines`, `ui-ux-pro-max` |
| 6 | Fotos y cola offline | ✅ publicada (18·12) | navegador integrado con fotos de prueba |
| 7 | Auto-completar | ✅ publicada (18·12): 2 fotos → hecha, con la fecha de las fotos y ✅ en la carpeta; quitar una foto (a la papelera) → pendiente y sin ✅; corazones que estallan al completar; el índice se refresca al volver a la app, para ver lo que subió el otro teléfono | MCP de Drive para comprobar el ✅ |
| 8 | Publicar y revisar | ✅ choques entre los 2 teléfonos y revisión de seguridad (19·12); falta `code-review`, README, vincular los 2 iPhone | `security-review`, `code-review`, `gh` |
| 9 | Álbum | una página con todas las fotos en cuadrícula, de la más nueva a la más vieja; tocar una abre su cita | `ui-ux-pro-max`, `performance` (carga perezosa) |
| 10 | Buscar y filtrar | buscador en el índice; filtros "pendientes / hechas"; "Cita al azar" solo entre las que cumplan el filtro | `accessibility`, `web-design-guidelines` |
| 11 | Citas propias | las 8 "Creá tu propia cita" (96–103) se pueden renombrar desde el teléfono; el servidor cambia la fila y el nombre de la carpeta | `google-apps-script`, MCP de Drive |
| 12 | Recuerdos | al abrir: "Hoy hace un año fueron a…" con la foto; línea de tiempo de las citas hechas por fecha | `frontend-design` |
| 13 | Agendar la próxima | botón "Agendar" en cada cita que crea un evento para el calendario del iPhone (.ics, con recordatorio), sin servidores de notificaciones | `pwa-development` |
| 14 | El libro en PDF | una versión para imprimir: portada, cada cita con sus 2 fotos, fecha y nota; desde el iPhone, Compartir → Imprimir → Guardar PDF | `anthropic-skills:pdf` para revisar el resultado |
| 15 | Pulido final | aviso visible "sin señal"; vibración suave al completar; prueba de rendimiento (Lighthouse); prueba de punta a punta con los 2 iPhone | `performance`, `cloudflare:web-perf`, `web-design-reviewer` |

Notas sobre las fases nuevas:
- **Avisos push**: el iPhone los admite en apps instaladas, pero mandarlos exige un servidor con claves VAPID y
  cifrado que Apps Script no maneja bien. Por eso la fase 13 usa el calendario del iPhone, que avisa igual y no
  cuesta nada.
- Todo sigue con coste cero: GitHub Pages, Apps Script y tu Drive.

## Skills instaladas

| Skill | Fuente | Por qué |
|---|---|---|
| `google-apps-script` | jezweb/claude-skills (MIT, 1,1 K★, 2,3 K instalaciones) | reglas de Apps Script: funciones con `_` no se llaman desde fuera, lecturas por lotes, cuotas |
| `pwa-development` | alinaqi/maggy (MIT, 712★, 5,3 K instalaciones) | manifest, service worker y estrategias de caché |

Leí las dos: solo traen instrucciones en markdown, sin scripts. El 18·12 se sumaron las de diseño
`web-design-guidelines` (Vercel), `web-design-reviewer` (GitHub) y `ui-ux-pro-max`; el script Python de esta
última solo usa la biblioteca estándar y no se conecta a internet.

## Lo que te toca a ti

- Fase 2: `clasp login` en el navegador y activar la API de Apps Script en script.google.com/home/usersettings.
- Fase 2: abrir en tu iPhone el enlace de prueba y decirme si responde.
- Fase 8: vincular los dos iPhone con el enlace secreto (te lo paso por chat, no va al repo).
