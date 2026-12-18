// Libro de citas: arranque, índice y rutas (#/ = índice, #/cita/88 = página de la cita).
// Todas las ?v= tienen que coincidir con las de APP en sw.js.

import { vincularDesdeEnlace, vincularConTexto, leerVinculo, llamar } from './api.js?v=3';
import { notasPendientes, apuntarNota, enviarNotas } from './notas.js?v=3';
import { prepararCita, pintarCita, soltarNota, estadoNota, marcarSorteada } from './cita.js?v=3';

window.libroArranco = true;

const $ = id => document.getElementById(id);
const CORAZON = 'M23.6 0c-3.4 0-6.3 2.7-7.6 5.6C14.7 2.7 11.8 0 8.4 0 3.8 0 0 3.8 0 8.4c0 9.4 9.5 11.9 16 21.2 6.1-9.3 16-12.1 16-21.2C32 3.8 28.2 0 23.6 0z';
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

/** Las notas que aún no llegaron al servidor mandan sobre lo que diga la lista. */
function aplicarPendientes() {
  for (const [numero, nota] of Object.entries(notasPendientes())) {
    const c = citas.find(x => x.numero === Number(numero));
    if (c) c.nota = nota;
  }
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
    `<span class="marca" aria-hidden="true">${c.hecha ? '✅' : ''}</span>`;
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

function mostrarVista() {
  const numero = numeroEnRuta();
  const i = numero === null ? -1 : citas.findIndex(c => c.numero === numero);
  const antes = vistaMostrada;

  if (i < 0) {
    vistaMostrada = 'indice';
    $('vista-cita').hidden = true;
    $('vista-indice').hidden = false;
    document.title = TITULO;
    if (typeof antes === 'number') volverAPosicion(antes);
    return;
  }

  const c = citas[i];
  pintarCita(c, { anterior: citas[i - 1], siguiente: citas[i + 1] });
  vistaMostrada = c.numero;
  $('vista-indice').hidden = true;
  $('vista-cita').hidden = false;
  document.title = `${c.nombre} · Libro de citas`;
  if (antes !== c.numero) {
    scrollTo({ top: 0, behavior: 'instant' });
    $('titulo-cita').focus({ preventScroll: true });
  }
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

addEventListener('popstate', mostrarVista);
addEventListener('hashchange', mostrarVista);

function citaAlAzar() {
  const pendientes = citas.filter(c => !c.hecha);
  if (!pendientes.length) return avisar(`¡Ya hicieron las ${citas.length} citas!`);
  const c = pendientes[Math.floor(Math.random() * pendientes.length)];
  abrirCita(c.numero);
  marcarSorteada();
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
  if (vistaMostrada === c.numero) estadoNota(MENSAJES_NOTA[resultado]);
}

// Lo que quedó sin enviar sale al volver la señal o al volver a abrir la app.
async function reintentarNotas() {
  if (!vinculado() || !Object.keys(notasPendientes()).length) return;
  const resultado = await enviarNotas();
  if (resultado === 'ok' && typeof vistaMostrada === 'number' && $('guardado').textContent) estadoNota(MENSAJES_NOTA.ok);
}

addEventListener('online', reintentarNotas);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') reintentarNotas();
});

prepararCita({
  alVolver: volverAlIndice,
  alPasar: pasarA,
  alEscribirNota,
  alTocarFoto: () => avisar('Las fotos llegan en la fase 6.'),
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
  if (copia) { citas = copia.citas; aplicarPendientes(); pintarIndice(); mostrarVista(); }

  await enviarNotas(); // lo escrito en este teléfono va antes de pedir la lista

  try {
    const { citas: delServidor } = await llamar('listar');
    citas = delServidor;
    aplicarPendientes();
    guardarCopia();
    pintarIndice();
    mostrarVista();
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

$('form-vincular').addEventListener('submit', e => {
  e.preventDefault();
  const resultado = vincularConTexto($('enlace').value);
  if (resultado === 'vinculado') location.reload();
  else avisar('Ese enlace no sirve: copia el enlace completo que sale al ejecutar configurar.');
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
