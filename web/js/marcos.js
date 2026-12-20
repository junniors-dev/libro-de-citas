// Las dos polaroids de una cita: vacía (agregar), con foto (ver en grande y cambiar),
// subiendo o sin enviar, y "cargando" cuando la foto está en Drive pero no en este teléfono.

import { leerFotoLocal, estaSubiendo } from './fotos.js?v=10';

const $ = id => document.getElementById(id);
const CAMARA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
const formatoFecha = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function fechaLarga(fecha) {
  return /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? formatoFecha.format(new Date(fecha + 'T00:00:00Z')) : fecha;
}

let actual = null;
let op = {};
let turno = 0;            // descarta lecturas viejas si se cambió de cita mientras tanto
let cualElegido = null;
const vistas = new Map(); // cual → { registro, url } de la foto que se está mostrando

/**
 * opciones: { alElegirFoto(cita, cual, archivo), alFaltarFoto(cita, cual) → Promise<boolean>,
 *             alQuitarFoto(cita, cual, registro), alResolverFoto(cita, cual, 'mia'|'suya') }
 */
export function prepararMarcos(opciones) {
  op = opciones;
  const entrada = $('elegir-foto');

  document.querySelector('#vista-cita .fotos').addEventListener('click', e => {
    const marco = e.target.closest('.polaroid');
    if (!marco || !actual || marco.classList.contains('cargando')) return;
    const cual = Number(marco.dataset.foto);
    if (marco.classList.contains('con-foto')) abrirVisor(cual);
    else elegir(cual);
  });

  entrada.addEventListener('change', () => {
    const archivo = entrada.files[0];
    entrada.value = ''; // así se puede volver a elegir la misma foto
    if (archivo && actual && cualElegido) op.alElegirFoto(actual, cualElegido, archivo);
  });

  const visor = $('visor');
  $('cambiar-foto').addEventListener('click', () => {
    const cual = Number(visor.dataset.foto);
    visor.close();
    elegir(cual);
  });
  $('quitar-foto').addEventListener('click', () => {
    const cual = Number(visor.dataset.foto);
    const vista = vistas.get(cual);
    visor.close();
    if (vista && actual) op.alQuitarFoto(actual, cual, vista.registro);
  });
  for (const [boton, eleccion] of [['quedar-mia', 'mia'], ['usar-suya', 'suya']]) {
    $(boton).addEventListener('click', () => {
      const cual = Number(visor.dataset.foto);
      visor.close();
      if (actual) op.alResolverFoto(actual, cual, eleccion);
    });
  }
  $('cerrar-visor').addEventListener('click', () => visor.close());
  visor.addEventListener('click', e => { if (e.target === visor) visor.close(); }); // tocar fuera cierra

  // Una foto terminó de subir o de bajar: se repintan los marcos de la cita abierta.
  addEventListener('libro:fotos', () => {
    if (actual && !$('vista-cita').hidden) pintarMarcos(actual);
  });
}

function elegir(cual) {
  cualElegido = cual;
  $('elegir-foto').click(); // en el iPhone ofrece cámara o fototeca
}

export async function pintarMarcos(c) {
  actual = c;
  const mio = ++turno;
  const registros = await Promise.all([1, 2].map(cual => leerFotoLocal(c.numero, cual).catch(() => null)));
  if (mio !== turno) return;
  [1, 2].forEach(cual => pintarMarco(c, cual, registros[cual - 1], mio));
}

function pintarMarco(c, cual, registro, mio) {
  const marco = document.querySelector(`.polaroid[data-foto="${cual}"]`);
  const foto = marco.querySelector('.foto');
  let estado = '';
  marco.classList.remove('con-foto', 'cargando', 'choque-foto');

  if (registro) {
    marco.classList.add('con-foto');
    const img = document.createElement('img');
    img.src = urlDe(cual, registro);
    img.alt = '';
    img.decoding = 'async';
    foto.replaceChildren(img);
    if (registro.pendiente) estado = estaSubiendo(c.numero, cual) ? 'subiendo…' : 'sin enviar';
    if (registro.choque) {
      estado = 'elige cuál queda';
      marco.classList.add('choque-foto');
    }
    marco.setAttribute('aria-label', `Foto ${cual}: ver la foto${estado ? ', ' + estado : ''}`);
  } else if (c[`foto${cual}`]) {
    soltarVista(cual);
    // Está en Drive (la subió el otro teléfono) pero no aquí: se baja.
    marco.classList.add('cargando');
    foto.textContent = 'Cargando la foto…';
    marco.setAttribute('aria-label', `Foto ${cual}: cargando`);
    op.alFaltarFoto(c, cual).then(llego => {
      if (!llego && mio === turno) foto.textContent = 'La foto está en Drive. Se verá cuando haya señal.';
    });
  } else {
    soltarVista(cual);
    foto.innerHTML = CAMARA + 'Toca para agregar una foto';
    marco.setAttribute('aria-label', `Foto ${cual}: agregar una foto`);
  }

  marco.querySelector('.pie').textContent = `Foto ${cual}${estado ? ' · ' + estado : ''}`;
}

/** Reutiliza la URL si es la misma foto; si cambió, libera la anterior. */
function urlDe(cual, registro) {
  const vista = vistas.get(cual);
  // IndexedDB devuelve un Blob nuevo en cada lectura: se compara la versión, no el objeto.
  if (vista && vista.registro.clave === registro.clave && vista.registro.version === registro.version) {
    vista.registro = registro;
    return vista.url;
  }
  if (vista) URL.revokeObjectURL(vista.url);
  const url = URL.createObjectURL(registro.blob);
  vistas.set(cual, { registro, url });
  return url;
}

function soltarVista(cual) {
  const vista = vistas.get(cual);
  if (vista) URL.revokeObjectURL(vista.url);
  vistas.delete(cual);
}

function abrirVisor(cual) {
  const vista = vistas.get(cual);
  if (!vista) return;
  const visor = $('visor');
  visor.dataset.foto = cual;
  $('visor-img').src = vista.url;
  $('visor-img').alt = `Foto ${cual} de ${actual.nombre}`;
  const fecha = vista.registro.fecha ? ` · ${fechaLarga(vista.registro.fecha)}` : '';
  const choque = Boolean(vista.registro.choque);
  $('visor-titulo').textContent = choque
    ? `Foto ${cual}: tu pareja también puso una foto en este marco. ¿Cuál queda?`
    : `Foto ${cual}${fecha}`;
  $('quedar-mia').hidden = $('usar-suya').hidden = !choque;
  $('cambiar-foto').hidden = $('quitar-foto').hidden = choque;
  visor.showModal();
}
