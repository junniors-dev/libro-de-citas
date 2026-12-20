// Página de una cita: corazón, título, estado, las dos polaroids, la nota y pasar de página.
// No sabe de rutas ni del servidor: avisa con las funciones que le pasa app.js.

import { prepararMarcos, pintarMarcos, fechaLarga } from './marcos.js?v=10';
import { choquesDeNotas, resolverChoqueDeNota } from './notas.js?v=10';

const $ = id => document.getElementById(id);
const ESPERA_NOTA = 700; // ms sin escribir antes de guardar
const CORAZON = 'M23.6 0c-3.4 0-6.3 2.7-7.6 5.6C14.7 2.7 11.8 0 8.4 0 3.8 0 0 3.8 0 8.4c0 9.4 9.5 11.9 16 21.2 6.1-9.3 16-12.1 16-21.2C32 3.8 28.2 0 23.6 0z';

let actual = null;  // la cita que se está mostrando
let opciones = {};
let espera = null;  // temporizador de la nota

/**
 * Conecta los botones una sola vez.
 * opciones: { alVolver(), alPasar(numero), alEscribirNota(cita), alElegirFoto(cita, cual, archivo),
 *             alFaltarFoto(cita, cual), alQuitarFoto(cita, cual, registro), alResolverFoto(cita, cual, 'mia'|'suya') }
 */
export function prepararCita(op) {
  opciones = op;
  $('volver').addEventListener('click', () => op.alVolver());
  for (const enlace of [$('anterior'), $('siguiente')]) {
    enlace.addEventListener('click', e => {
      e.preventDefault();
      op.alPasar(Number(enlace.dataset.numero));
    });
  }
  prepararMarcos({
    alElegirFoto: op.alElegirFoto, alFaltarFoto: op.alFaltarFoto, alQuitarFoto: op.alQuitarFoto, alResolverFoto: op.alResolverFoto,
  });

  const nota = $('nota');
  nota.addEventListener('input', () => {
    if (!actual) return;
    actual.nota = nota.value;
    estadoNota('');
    clearTimeout(espera);
    espera = setTimeout(soltarNota, ESPERA_NOTA);
  });
  nota.addEventListener('blur', soltarNota); // al cerrar el teclado, se guarda ya

  // Choque de notas: la elegida se guarda como si se acabara de escribir.
  const elegirNota = texto => {
    const choque = actual && choquesDeNotas()[actual.numero];
    if (!choque) return;
    resolverChoqueDeNota(actual.numero);
    $('choque-nota').hidden = true;
    if (texto === null) return estadoNota('Quedó la nota de tu pareja.');
    nota.value = texto(choque).slice(0, nota.maxLength);
    actual.nota = nota.value;
    op.alEscribirNota(actual);
  };
  $('usar-mia').addEventListener('click', () => elegirNota(ch => ch.mia));
  $('juntar-notas').addEventListener('click', () => {
    elegirNota(ch => [ch.suya, ch.mia].filter(Boolean).join('\n'));
    nota.focus(); // por si quiere ordenar lo que quedó junto
  });
  $('dejar-suya').addEventListener('click', () => elegirNota(null));
}

/** Si hay una nota a medio escribir, la guarda ahora (antes de cambiar de página). */
export function soltarNota() {
  if (espera === null) return;
  clearTimeout(espera);
  espera = null;
  if (actual) opciones.alEscribirNota(actual);
}

export function estadoNota(texto) {
  $('guardado').textContent = texto;
}

/** Pinta la cita. Si es la misma que ya estaba y se está escribiendo, no pisa la nota. */
export function pintarCita(c, { anterior, siguiente }) {
  const otra = actual?.numero !== c.numero;
  if (otra) soltarNota();
  // Misma cita con la lista nueva del servidor: lo que está a medio escribir pasa al objeto nuevo,
  // que es el que guardará el temporizador de la nota.
  if (!otra && document.activeElement === $('nota')) c.nota = $('nota').value;
  actual = c;

  $('numero-cita').textContent = c.numero;
  $('titulo-cita').textContent = c.nombre;
  const cabecera = $('cabecera-cita');
  cabecera.classList.toggle('hecha', Boolean(c.hecha));
  if (otra) cabecera.classList.remove('sorteada');

  const llenas = c.hecha ? [true, true] : [Boolean(c.foto1), Boolean(c.foto2)];
  $('pips').replaceChildren(...llenas.map(llena => {
    const pip = document.createElement('span');
    pip.className = llena ? 'llena' : '';
    pip.innerHTML = `<svg viewBox="0 0 32 30"><path d="${CORAZON}"/></svg>`;
    return pip;
  }));

  const estado = $('estado-cita');
  estado.replaceChildren();
  if (c.hecha) {
    const fuerte = document.createElement('strong');
    fuerte.textContent = c.fecha ? fechaLarga(c.fecha) : 'Hecha';
    estado.append(c.fecha ? 'Hecha el ' : '', fuerte);
  } else {
    const faltan = 2 - (c.foto1 ? 1 : 0) - (c.foto2 ? 1 : 0);
    estado.textContent = faltan === 0 ? 'Las dos fotos están listas'
      : `Pendiente · ${faltan === 1 ? 'falta 1 foto' : `faltan ${faltan} fotos`}`;
  }

  const nota = $('nota');
  if (otra || document.activeElement !== nota) nota.value = c.nota || '';
  if (otra) estadoNota('');
  const choque = choquesDeNotas()[c.numero];
  $('choque-nota').hidden = !choque;
  if (choque) $('choque-mia').textContent = choque.mia || '(la dejaste vacía)';

  pintarMarcos(c);

  pintarVecina($('anterior'), anterior, 'Anterior');
  pintarVecina($('siguiente'), siguiente, 'Siguiente');
}

function pintarVecina(enlace, cita, rotulo) {
  enlace.hidden = !cita;
  if (!cita) return;
  enlace.dataset.numero = cita.numero;
  enlace.href = `#/cita/${cita.numero}`;
  const pequeno = document.createElement('small');
  pequeno.textContent = `${rotulo} · ${cita.numero}`;
  enlace.replaceChildren(pequeno, cita.nombre);
}

/** El corazón late: la cita salió al azar. */
export function marcarSorteada() {
  const cabecera = $('cabecera-cita');
  cabecera.classList.remove('sorteada');
  void cabecera.offsetWidth;
  cabecera.classList.add('sorteada');
}

/** La cita se acaba de completar: el corazón late y salen corazoncitos (sin animación si se pidió menos movimiento). */
export function celebrar() {
  const cabecera = $('cabecera-cita');
  cabecera.classList.remove('festejo');
  void cabecera.offsetWidth;
  cabecera.classList.add('festejo');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < 12; i++) {
    const angulo = (i / 12) * Math.PI * 2 + Math.random() * .4;
    const distancia = 60 + Math.random() * 50;
    const chispa = document.createElement('span');
    chispa.className = 'chispa';
    chispa.setAttribute('aria-hidden', 'true');
    chispa.style.setProperty('--x', `${Math.cos(angulo) * distancia}px`);
    chispa.style.setProperty('--y', `${Math.sin(angulo) * distancia - 20}px`);
    chispa.style.setProperty('--giro', `${Math.round(Math.random() * 60 - 30)}deg`);
    chispa.style.animationDelay = `${Math.random() * 120}ms`;
    chispa.innerHTML = `<svg viewBox="0 0 32 30"><path d="${CORAZON}"/></svg>`;
    chispa.addEventListener('animationend', () => chispa.remove());
    cabecera.append(chispa);
  }
}
