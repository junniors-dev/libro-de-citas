// Libro de citas: arranque, índice y rutas (#/ = índice, #/cita/88 = página de la cita).
// Todas las ?v= tienen que coincidir con las de APP en sw.js.

import { vincularDesdeEnlace, vincularConTexto, leerVinculo, llamar } from './api.js?v=10';
import { notasPendientes, apuntarNota, enviarNotas, recordarNotasDelServidor, choquesDeNotas } from './notas.js?v=10';
import { prepararCita, pintarCita, soltarNota, estadoNota, marcarSorteada, celebrar } from './cita.js?v=10';
import {
  prepararFoto, guardarFoto, enviarFotos, bajarFoto, fotosPendientes, todasLasFotos, quitarFoto, olvidarFoto,
  resolverChoqueDeFoto,
} from './fotos.js?v=10';

window.libroArranco = true;

const $ = id => document.getElementById(id);
const CORAZON = 'M23.6 0c-3.4 0-6.3 2.7-7.6 5.6C14.7 2.7 11.8 0 8.4 0 3.8 0 0 3.8 0 8.4c0 9.4 9.5 11.9 16 21.2 6.1-9.3 16-12.1 16-21.2C32 3.8 28.2 0 23.6 0z';
// Visto a mano, en tinta roja (en el iPhone el emoji ✅ sale como un cuadrado verde).
const VISTO = '<svg viewBox="0 0 24 24"><path d="M4 13.5c2 1.2 3.6 2.9 5 5.2C11.8 12.4 15.6 7.6 20.5 4.5"/></svg>';
const CLAVE_COPIA = 'libro-de-citas.citas';
const TITULO = 'Índice de citas';

let citas = [];
const vinculado = () => Boolean(leerVinculo());

// ---------- Datos ----------

function cargarScript(src) {
  return new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => ok(window.MOCK_CITAS);
    s.onerror = () => { s.remove(); mal(new Error('No se encontró ' + src)); };
    document.head.appendChild(s);
  });
}

// Sin teléfono vinculado: dev/mock.js (lista real, solo en la PC) o, si no está,
// dev/mock.ejemplo.js (genérica, la que se ve en GitHub Pages).
function citasDePrueba() {
  return cargarScript('dev/mock.js').catch(() => cargarScript('dev/mock.ejemplo.js'));
}

function leerCopia() {
  try { return JSON.parse(localStorage.getItem(CLAVE_COPIA)); } catch { return null; }
}

function guardarCopia() {
  if (vinculado()) localStorage.setItem(CLAVE_COPIA, JSON.stringify({ citas, guardada: new Date().toISOString() }));
}

/** Lo que todavía no llegó al servidor (notas y fotos) manda sobre lo que diga la lista. */
async function aplicarPendientes() {
  for (const [numero, nota] of Object.entries(notasPendientes())) {
    const c = citas.find(x => x.numero === Number(numero));
    if (c) c.nota = nota;
  }
  const fotos = await fotosPendientes().catch(() => []);
  for (const r of fotos) {
    const c = citas.find(x => x.numero === r.numero);
    if (c) c[`foto${r.cual}`] = true;
  }
}

/**
 * Fotos que este teléfono tiene pero que el servidor ya no (las quitó el otro): se borran de aquí.
 * Las guardadas después de pedir la lista no se tocan: la lista todavía no las conocía.
 */
async function olvidarQuitadas(pedidaEn) {
  let hayQueSubir = false;
  for (const r of await todasLasFotos().catch(() => [])) {
    const c = citas.find(x => x.numero === r.numero);
    if (!c || r.pendiente || r.version >= pedidaEn || c[`foto${r.cual}`]) continue;
    if (r.choque) {
      // Estaba en choque con una foto que el otro ya quitó: queda la de aquí, sin preguntar.
      await resolverChoqueDeFoto(r.numero, r.cual, 'mia');
      c[`foto${r.cual}`] = true;
      hayQueSubir = true;
    } else {
      await olvidarFoto(r.numero, r.cual);
    }
  }
  return hayQueSubir;
}

// ---------- Índice ----------

function filaCita(c) {
  const li = document.createElement('li');
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cita' + (c.hecha ? ' hecha' : '');
  b.dataset.numero = c.numero;
  b.setAttribute('aria-label', `Cita ${c.numero}: ${c.nombre}${c.hecha ? ', hecha' : ''}`);
  b.innerHTML =
    `<span class="corazon" aria-hidden="true"><svg viewBox="0 0 32 30"><path d="${CORAZON}"/></svg><span>${c.numero}</span></span>` +
    `<span class="texto"><span class="nombre"></span></span>` +
    `<span class="marca" aria-hidden="true">${c.hecha ? VISTO : ''}</span>`;
  b.querySelector('.nombre').textContent = c.nombre;
  li.appendChild(b);
  return li;
}

function pintarProgreso() {
  const hechas = citas.filter(c => c.hecha).length;
  const total = citas.length;
  $('hechas').textContent = hechas;
  $('total').textContent = total;
  $('barra').style.width = (total ? hechas / total * 100 : 0) + '%';
  document.querySelector('.progreso').setAttribute('aria-valuenow', hechas);
}

function pintarIndice() {
  $('indice').replaceChildren(...citas.map(filaCita));
  $('indice').hidden = false;
  $('estado').hidden = true;
  $('azar').hidden = false;
  pintarProgreso();
}

let temporizador;
function avisar(texto) {
  const a = $('aviso');
  a.textContent = texto;
  a.classList.add('visible');
  clearTimeout(temporizador);
  temporizador = setTimeout(() => a.classList.remove('visible'), 2600);
}

function mostrarError(texto) {
  $('estado').textContent = texto;
  $('estado').hidden = false;
}

// ---------- Vistas y rutas ----------

history.scrollRestoration = 'manual'; // la posición del índice la pone la app
let posicionIndice = 0;
let vistaMostrada = null; // 'indice' o el número de la cita

function numeroEnRuta() {
  const m = location.hash.match(/^#\/cita\/(\d{1,3})$/);
  return m ? Number(m[1]) : null;
}

let sortear = false; // la próxima cita que se abra salió al azar: su corazón late
let rumbo = null;    // destino de la transición en curso

/**
 * Muestra la vista que pide la URL. Si cambia de página, lo hace como quien pasa una hoja
 * (View Transitions), salvo con "Reducir movimiento" o si el iPhone ya animó el gesto de volver.
 */
function mostrarVista(sinAnimar = false) {
  const numero = numeroEnRuta();
  const i = numero === null ? -1 : citas.findIndex(c => c.numero === numero);
  const destino = i < 0 ? 'indice' : citas[i].numero;
  const antes = vistaMostrada;

  const actualizar = () => {
    vistaMostrada = destino;
    if (destino === 'indice') {
      $('vista-cita').hidden = true;
      $('vista-indice').hidden = false;
      document.title = TITULO;
      if (typeof antes === 'number') volverAPosicion(antes);
      return;
    }
    const c = citas[i];
    pintarCita(c, { anterior: citas[i - 1], siguiente: citas[i + 1] });
    if (sortear) { marcarSorteada(); sortear = false; }
    $('vista-indice').hidden = true;
    $('vista-cita').hidden = false;
    document.title = `${c.nombre} · Libro de citas`;
    if (antes !== c.numero) {
      scrollTo({ top: 0, behavior: 'instant' });
      $('titulo-cita').focus({ preventScroll: true });
    }
  };

  // Volver dispara popstate y hashchange: si ya se está pasando a esa misma página, no se repite.
  if (destino === rumbo) return;

  const cambiaDePagina = antes !== null && antes !== destino;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!cambiaDePagina || sinAnimar || quieto || !document.startViewTransition) return actualizar();

  // Hacia delante: del índice a una cita, o a una cita de número mayor. Hacia atrás: lo contrario.
  const adelante = destino !== 'indice' && (antes === 'indice' || destino > antes);
  document.documentElement.dataset.paso = adelante ? 'adelante' : 'atras';
  rumbo = destino;
  const transicion = document.startViewTransition(actualizar);
  transicion.ready.catch(() => {}); // si otra la interrumpe, no es un error
  transicion.finished.finally(() => { if (rumbo === destino) rumbo = null; });
}

// De vuelta al índice: donde estaba, con el foco en la última cita que se miró.
function volverAPosicion(numero) {
  soltarNota();
  scrollTo({ top: posicionIndice, behavior: 'instant' });
  const fila = document.querySelector(`.cita[data-numero="${numero}"]`);
  if (!fila) return;
  fila.focus({ preventScroll: true });
  const r = fila.getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight) fila.scrollIntoView({ block: 'center', behavior: 'instant' });
}

function abrirCita(numero) {
  posicionIndice = scrollY;
  history.pushState({ desdeIndice: true }, '', `#/cita/${numero}`);
  mostrarVista();
}

// Pasar de página no llena el historial: "atrás" siempre vuelve al índice.
function pasarA(numero) {
  history.replaceState(history.state, '', `#/cita/${numero}`);
  mostrarVista();
}

function volverAlIndice() {
  soltarNota();
  if (history.state?.desdeIndice) {
    history.back();
  } else {
    history.replaceState(null, '', location.pathname + location.search);
    mostrarVista();
  }
}

// hasUAVisualTransition: el iPhone ya animó el deslizar para volver; no se anima dos veces.
addEventListener('popstate', e => mostrarVista(e.hasUAVisualTransition));
addEventListener('hashchange', () => mostrarVista());

function citaAlAzar() {
  const pendientes = citas.filter(c => !c.hecha);
  if (!pendientes.length) return avisar(`¡Ya hicieron las ${citas.length} citas!`);
  const c = pendientes[Math.floor(Math.random() * pendientes.length)];
  sortear = true;
  abrirCita(c.numero);
  avisar('¡Les tocó esta!');
}

$('azar').addEventListener('click', citaAlAzar);
$('indice').addEventListener('click', e => {
  const fila = e.target.closest('.cita');
  if (fila) abrirCita(Number(fila.dataset.numero));
});

// ---------- Notas ----------

const MENSAJES_NOTA = {
  ok: 'Guardada ✓',
  sin_red: 'Sin señal: quedó en el teléfono y se enviará sola.',
  no_autorizado: 'Este teléfono ya no está vinculado: la nota quedó solo aquí.',
  error: 'No se pudo enviar: quedó en el teléfono y se volverá a intentar.',
};

async function alEscribirNota(c) {
  if (!vinculado()) return estadoNota('Citas de ejemplo: esta nota no se guarda.');
  apuntarNota(c.numero, c.nota);
  guardarCopia();
  estadoNota('Guardando…');
  const resultado = await enviarNotas();
  if (vistaMostrada === c.numero && !choquesDeNotas()[c.numero]) estadoNota(MENSAJES_NOTA[resultado]);
}

// ---------- Fotos ----------

const MENSAJES_FOTO = {
  ok: 'Foto guardada en Drive ✓',
  sin_red: 'Sin señal: la foto quedó en el teléfono y se subirá sola.',
  no_autorizado: 'Este teléfono ya no está vinculado: la foto quedó solo aquí.',
  error: 'No se pudo subir la foto: se volverá a intentar.',
};

async function alElegirFoto(c, cual, archivo) {
  avisar('Preparando la foto…');
  let foto;
  try {
    foto = await prepararFoto(archivo);
  } catch {
    return avisar('No se pudo leer esa foto. Prueba con otra.');
  }
  const subir = vinculado();
  await guardarFoto(c.numero, cual, foto, { subir, habiaFoto: c[`foto${cual}`] });
  navigator.storage?.persist?.().catch(() => {}); // que el sistema no borre las fotos por falta de espacio
  c[`foto${cual}`] = true;
  guardarCopia();
  mostrarVista(); // corazoncitos y "falta 1 foto"
  if (!subir) {
    if (c.foto1 && c.foto2 && !c.hecha) {
      actualizarCita({ numero: c.numero, hecha: true, fecha: foto.fecha });
    } else {
      avisar('Citas de ejemplo: la foto queda solo en este teléfono.');
    }
    return;
  }
  avisar('Subiendo la foto…');
  avisarSubida(await enviarFotos());
}

/** Una foto que está en Drive pero no en este teléfono. Devuelve si llegó. */
async function alFaltarFoto(c, cual) {
  if (!vinculado()) return false;
  try {
    return Boolean(await bajarFoto(c.numero, cual));
  } catch {
    return false;
  }
}

/** Quitar una foto: pide confirmación; con vínculo, la manda a la papelera de Drive. */
async function alQuitarFoto(c, cual, registro) {
  const extra = c.hecha ? ' y la cita vuelve a quedar pendiente' : '';
  if (!confirm(`¿Quitar la foto ${cual}? Va a la papelera de Drive, donde se puede recuperar durante 30 días${extra}.`)) return;
  // Una foto sin subir que no reemplazaba nada se quita solo aquí: la de Drive en ese marco,
  // si la hay, es de la pareja. Si reemplazaba una de Drive, esa también se quita (con señal).
  const soloAqui = registro?.pendiente && (registro.reemplaza === false || !navigator.onLine);
  const enServidor = vinculado() && !soloAqui;
  try {
    await quitarFoto(c.numero, cual, { enServidor });
  } catch (e) {
    if (e.codigo === 'subiendo') return avisar('Espera a que la foto termine de subir.');
    if (e.codigo === 'sin_red') return avisar('Sin señal: para quitar una foto que ya está en Drive hace falta conexión.');
    return avisar('No se pudo quitar la foto. Inténtalo otra vez en un rato.');
  }
  c[`foto${cual}`] = false;
  if (!enServidor && c.hecha && !vinculado()) Object.assign(c, { hecha: false, fecha: '' }); // citas de ejemplo
  guardarCopia();
  pintarIndice();
  mostrarVista();
  avisar('Foto quitada.');
}

let avisoImportante = false; // "¡Cita hecha!" o un choque no los tapa el aviso de "foto guardada"

function avisarSubida(resultado) {
  if (resultado === 'ok' && avisoImportante) avisoImportante = false;
  else avisar(MENSAJES_FOTO[resultado]);
}

/** Lo que el servidor dice de una cita tras subir o quitar una foto: hecha, fecha. */
function actualizarCita({ numero, hecha, fecha, cual, quitada }) {
  const c = citas.find(x => x.numero === numero);
  if (!c) return;
  const recien = hecha && !c.hecha;
  c.hecha = hecha;
  c.fecha = fecha || '';
  if (quitada) c[`foto${cual}`] = false;
  guardarCopia();
  pintarIndice();
  mostrarVista();
  if (recien) {
    avisoImportante = true;
    if (vistaMostrada === numero) celebrar();
    avisar(`¡Cita ${numero} hecha! ❤️`);
  }
}

addEventListener('libro:cita', e => actualizarCita(e.detail));

// ---------- Los dos teléfonos a la vez ----------

addEventListener('libro:choque', ({ detail: d }) => {
  const c = citas.find(x => x.numero === d.numero);
  if (!c) return;
  avisoImportante = true;
  if (d.tipo === 'nota') {
    c.nota = d.suya;
    if (vistaMostrada === d.numero) estadoNota('');
    avisar(`Cita ${d.numero}: tu pareja también cambió la nota. Elige cuál queda.`);
  } else if (d.tipo === 'foto') {
    avisar(`Cita ${d.numero}: tu pareja también puso una foto en el marco ${d.cual}. Tócala para elegir cuál queda.`);
  } else if (d.tipo === 'movida') {
    c[`foto${d.cual}`] = true;
    avisar(`Cita ${d.numero}: tu pareja ya había puesto una foto en el marco ${d.desde}, así que la tuya quedó en el ${d.cual}.`);
  }
  guardarCopia();
  pintarIndice();
  mostrarVista();
});

async function alResolverFoto(c, cual, eleccion) {
  await resolverChoqueDeFoto(c.numero, cual, eleccion);
  c[`foto${cual}`] = true; // en Drive hay foto en ese marco: con 'suya' se baja la del otro
  guardarCopia();
  mostrarVista();
  if (eleccion === 'suya') return avisar('Quedó la foto de tu pareja.');
  avisar('Subiendo la foto…');
  avisarSubida(await enviarFotos());
}

// ---------- Sincronizar ----------

// Lo que quedó sin enviar sale al volver la señal o al volver a abrir la app.
async function sincronizar() {
  if (!vinculado()) return;
  if (Object.keys(notasPendientes()).length) {
    const resultado = await enviarNotas();
    if (resultado === 'ok' && typeof vistaMostrada === 'number' && $('guardado').textContent && !choquesDeNotas()[vistaMostrada]) estadoNota(MENSAJES_NOTA.ok);
  }
  if ((await fotosPendientes().catch(() => [])).length) {
    const resultado = await enviarFotos();
    if (resultado === 'ok') avisarSubida(resultado);
  }
}

// Al volver a la app: primero sale lo pendiente, después se trae lo que hizo el otro teléfono.
let ultimoListado = 0;
const ESPERA_REFRESCO = 20000; // ms: no se pide la lista cada vez que se cambia de app

async function refrescar() {
  if (!vinculado() || Date.now() - ultimoListado < ESPERA_REFRESCO) return;
  const pedidaEn = ultimoListado = Date.now();
  try {
    const { citas: delServidor } = await llamar('listar');
    citas = delServidor;
    recordarNotasDelServidor(citas);
    await aplicarPendientes();
    const hayQueSubir = await olvidarQuitadas(pedidaEn);
    guardarCopia();
    pintarIndice();
    mostrarVista();
    if (hayQueSubir) sincronizar();
  } catch {
    // sin señal: se queda lo que había
  }
}

addEventListener('online', sincronizar);
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  await sincronizar();
  refrescar();
});

prepararCita({
  alVolver: volverAlIndice,
  alPasar: pasarA,
  alEscribirNota,
  alElegirFoto,
  alFaltarFoto,
  alQuitarFoto,
  alResolverFoto,
});

// ---------- Arranque ----------

// Con teléfono vinculado: primero la última copia guardada (abre al instante y sin señal),
// después la versión del servidor, que reemplaza a la copia.
async function iniciar() {
  const vinculo = vincularDesdeEnlace();
  if (vinculo === 'invalido') avisar('El enlace de vinculación no es válido.');
  if (vinculo === 'vinculado') avisar('Teléfono vinculado ❤️');

  if (!vinculado()) {
    $('modo').hidden = false;
    try { citas = await citasDePrueba(); pintarIndice(); mostrarVista(); }
    catch { mostrarError('No se pudieron cargar las citas de ejemplo.'); }
    return;
  }

  const copia = leerCopia();
  if (copia) { citas = copia.citas; await aplicarPendientes(); pintarIndice(); mostrarVista(); }

  await enviarNotas(); // lo escrito en este teléfono va antes de pedir la lista

  try {
    const pedidaEn = Date.now();
    const { citas: delServidor } = await llamar('listar');
    ultimoListado = pedidaEn;
    citas = delServidor;
    recordarNotasDelServidor(citas);
    await aplicarPendientes();
    await olvidarQuitadas(pedidaEn);
    guardarCopia();
    pintarIndice();
    mostrarVista();
    sincronizar(); // las fotos que quedaron en cola, sin frenar el índice
  } catch (e) {
    if (copia) {
      if (e.codigo === 'sin_red') avisar('Sin conexión: ves lo último que se guardó.');
      else avisar('No se pudo actualizar el índice.');
    } else if (e.codigo === 'sin_red') {
      mostrarError('Sin conexión. Abre la app una vez con señal para guardar el índice en el teléfono.');
    } else if (e.codigo === 'no_autorizado') {
      mostrarError('Este teléfono ya no está vinculado. Abre otra vez el enlace de vinculación.');
    } else {
      mostrarError('No se pudieron cargar las citas. Vuelve a abrir la app en un rato.');
    }
  }
}

function vincularConEnlace(texto) {
  const resultado = vincularConTexto(texto);
  if (resultado === 'vinculado') { location.reload(); return; }
  if (!texto.trim()) avisar('Primero pega el enlace de vinculación.');
  else if (resultado === 'sin_url') avisar('Al enlace le falta la dirección de Google: cópialo completo, desde https hasta el final.');
  else avisar('Al enlace le falta el final (token=…): cópialo completo, sin cortarlo.');
}

$('form-vincular').addEventListener('submit', e => {
  e.preventDefault();
  vincularConEnlace($('enlace').value);
});

// En el iPhone, readText muestra un botón «Pegar» del sistema: se toca y se vincula sin escribir nada.
$('pegar-enlace').addEventListener('click', async () => {
  try {
    const texto = await navigator.clipboard.readText();
    $('enlace').value = texto;
    vincularConEnlace(texto);
  } catch {
    $('enlace').focus();
    avisar('Mantén el dedo en el recuadro y toca Pegar.');
  }
});

// Guía de instalación: solo en iPhone/iPad, en Safari (no instalada) y hasta que se cierre.
const CLAVE_INSTALAR = 'libro-de-citas.guia-instalar-vista';
const esIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalada = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
if (esIOS && !instalada && !localStorage.getItem(CLAVE_INSTALAR)) $('instalar').hidden = false;
$('cerrar-instalar').addEventListener('click', () => {
  localStorage.setItem(CLAVE_INSTALAR, '1');
  $('instalar').hidden = true;
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

iniciar();
