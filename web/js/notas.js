// Notas que esperan llegar al servidor.
// Cada nota se apunta primero en el teléfono (así no se pierde sin señal) y se envía después;
// solo se borra de la lista cuando el servidor confirma esa misma versión.

import { llamar } from './api.js?v=5';

const CLAVE = 'libro-de-citas.notas-pendientes';

/** { numero: nota } de las notas que todavía no llegaron al servidor. */
export function notasPendientes() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE)) || {};
  } catch {
    return {};
  }
}

function escribir(pendientes) {
  localStorage.setItem(CLAVE, JSON.stringify(pendientes));
}

export function apuntarNota(numero, nota) {
  const pendientes = notasPendientes();
  pendientes[numero] = nota;
  escribir(pendientes);
}

let envio = null;

/**
 * Envía las notas pendientes, una por una. Si ya hay un envío en curso, devuelve ese mismo.
 * Resultado: 'ok' (no queda nada), 'sin_red', 'no_autorizado' o 'error'.
 */
export function enviarNotas() {
  envio ??= (async () => {
    try {
      let pendientes;
      while (Object.keys(pendientes = notasPendientes()).length) {
        const [numero, nota] = Object.entries(pendientes)[0];
        await llamar('guardarNota', { numero: Number(numero), nota });
        // Si mientras viajaba se escribió algo más, se queda pendiente y sale en la siguiente vuelta.
        const ahora = notasPendientes();
        if (ahora[numero] === nota) {
          delete ahora[numero];
          escribir(ahora);
        }
      }
      return 'ok';
    } catch (e) {
      return ['sin_red', 'no_autorizado'].includes(e.codigo) ? e.codigo : 'error';
    } finally {
      envio = null;
    }
  })();
  return envio;
}
