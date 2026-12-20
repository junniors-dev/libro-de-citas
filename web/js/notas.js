// Notas que esperan llegar al servidor.
// Cada nota se apunta primero en el teléfono (así no se pierde sin señal) y se envía después;
// solo se borra de la lista cuando el servidor confirma esa misma versión.
//
// Dos teléfonos: cada nota viaja con su "base", la versión que este teléfono vio en el servidor
// antes de escribir. Si el otro teléfono la cambió entretanto, el servidor no la pisa (choque):
// queda la del otro y lo escrito aquí se guarda aparte para que se pueda elegir.

import { llamar } from './api.js?v=10';

const CLAVE = 'libro-de-citas.notas-pendientes';
const CLAVE_SERVIDOR = 'libro-de-citas.notas-servidor';
const CLAVE_CHOQUES = 'libro-de-citas.notas-choques';

function leer(clave) {
  try {
    return JSON.parse(localStorage.getItem(clave)) || {};
  } catch {
    return {};
  }
}

function escribir(clave, valor) {
  localStorage.setItem(clave, JSON.stringify(valor));
}

/** { numero: { nota, base } } de las notas que todavía no llegaron al servidor. */
function pendientes() {
  const todas = leer(CLAVE);
  for (const [numero, valor] of Object.entries(todas)) {
    if (typeof valor === 'string') todas[numero] = { nota: valor, base: null }; // formato de la v6
  }
  return todas;
}

/** { numero: nota } de las notas sin enviar, para mostrarlas encima de lo que diga el servidor. */
export function notasPendientes() {
  return Object.fromEntries(Object.entries(pendientes()).map(([numero, p]) => [numero, p.nota]));
}

/** Lo que dice el servidor de cada nota: la base de lo que se escriba después. */
export function recordarNotasDelServidor(citas) {
  escribir(CLAVE_SERVIDOR, Object.fromEntries(citas.map(c => [c.numero, c.nota || ''])));
}

export function apuntarNota(numero, nota) {
  const todas = pendientes();
  const base = todas[numero]?.base ?? leer(CLAVE_SERVIDOR)[numero] ?? null;
  todas[numero] = { nota, base };
  escribir(CLAVE, todas);
}

/** { numero: { mia, suya } }: notas que los dos cambiaron a la vez y esperan que se elija. */
export function choquesDeNotas() {
  return leer(CLAVE_CHOQUES);
}

export function resolverChoqueDeNota(numero) {
  const choques = leer(CLAVE_CHOQUES);
  delete choques[numero];
  escribir(CLAVE_CHOQUES, choques);
}

let envio = null;

/**
 * Envía las notas pendientes, una por una. Si ya hay un envío en curso, devuelve ese mismo.
 * Resultado: 'ok' (no queda nada), 'sin_red', 'no_autorizado' o 'error'.
 * Cada choque se avisa con el evento 'libro:choque' { tipo: 'nota', numero, mia, suya }.
 */
export function enviarNotas() {
  // El "finally" va fuera: si la cola está vacía, la función termina antes de quedar guardada
  // en envio, y un "envio = null" de adentro llegaría tarde y dejaría un envío viejo para siempre.
  envio ??= (async () => {
    try {
      let todas;
      while (Object.keys(todas = pendientes()).length) {
        const [numero, { nota, base }] = Object.entries(todas)[0];
        const r = await llamar('guardarNota', { numero: Number(numero), nota, base });

        const servidor = leer(CLAVE_SERVIDOR);
        servidor[numero] = r.nota;
        escribir(CLAVE_SERVIDOR, servidor);

        // Si mientras viajaba se escribió algo más, se queda pendiente y sale en la siguiente vuelta.
        const ahora = pendientes();
        if (r.choque) {
          const mia = ahora[numero]?.nota ?? nota;
          delete ahora[numero];
          escribir(CLAVE, ahora);
          const choques = leer(CLAVE_CHOQUES);
          choques[numero] = { mia, suya: r.nota };
          escribir(CLAVE_CHOQUES, choques);
          dispatchEvent(new CustomEvent('libro:choque', { detail: { tipo: 'nota', numero: Number(numero), mia, suya: r.nota } }));
        } else if (ahora[numero]?.nota === nota) {
          delete ahora[numero];
          escribir(CLAVE, ahora);
        } else if (ahora[numero]) {
          ahora[numero].base = r.nota; // lo que sigue se escribió encima de lo que acaba de llegar
          escribir(CLAVE, ahora);
        }
      }
      return 'ok';
    } catch (e) {
      return ['sin_red', 'no_autorizado'].includes(e.codigo) ? e.codigo : 'error';
    }
  })().finally(() => { envio = null; });
  return envio;
}
