// Conexión con la API de Apps Script.
// La URL y el token se guardan en el teléfono al abrir el enlace de vinculación
// (…/#vincular=<url>&token=<token>); nunca están en el código.

const CLAVE = 'libro-de-citas.api';
const PREFIJO_VALIDO = 'https://script.google.com/macros/s/';

export function leerVinculo() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE)) || null;
  } catch {
    return null;
  }
}

export function olvidarVinculo() {
  localStorage.removeItem(CLAVE);
}

/**
 * Si la página se abrió con #vincular=…&token=…, guarda el vínculo y limpia la URL.
 * Solo acepta URLs de Apps Script: un enlace trucado no puede mandar las fotos a otro servidor.
 * Devuelve 'vinculado', 'invalido' o null si no había enlace.
 */
export function vincularDesdeEnlace() {
  const hash = location.hash.slice(1);
  if (!hash.startsWith('vincular=')) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return guardarVinculo(hash);
}

/**
 * Para la app instalada en la pantalla de inicio, que no tiene barra de direcciones
 * (y en iPhone guarda sus datos aparte de Safari): se pega el enlace completo.
 */
export function vincularConTexto(texto) {
  // El chat o el portapapeles pueden traer texto alrededor, saltos de línea o el enlace
  // codificado otra vez: se decodifica hasta que no cambie y se buscan las dos piezas.
  let t = String(texto || '').replace(/\s+/g, '');
  for (let i = 0; i < 3; i++) {
    let d;
    try { d = decodeURIComponent(t); } catch { break; }
    if (d === t) break;
    t = d;
  }
  const url = t.match(/https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec/)?.[0];
  const token = t.match(/token=([a-fA-F0-9]{64})(?![a-fA-F0-9])/)?.[1]?.toLowerCase();
  if (!url) return 'sin_url';
  if (!token) return 'sin_token';
  localStorage.setItem(CLAVE, JSON.stringify({ url, token }));
  return 'vinculado';
}

function guardarVinculo(hash) {
  const p = new URLSearchParams(hash);
  const url = p.get('vincular') || '';
  const token = p.get('token') || '';
  const urlValida = url.startsWith(PREFIJO_VALIDO) && url.endsWith('/exec');
  if (!urlValida || !/^[a-f0-9]{64}$/.test(token)) return 'invalido';
  localStorage.setItem(CLAVE, JSON.stringify({ url, token }));
  return 'vinculado';
}

export class ErrorApi extends Error {
  constructor(codigo, detalle) {
    super(detalle || codigo);
    this.codigo = codigo;
  }
}

/** Llama a una acción de la API. Lanza ErrorApi con codigo 'sin_vincular', 'sin_red' o el que mande el servidor. */
export async function llamar(accion, datos = {}) {
  const vinculo = leerVinculo();
  if (!vinculo) throw new ErrorApi('sin_vincular');
  let respuesta;
  try {
    respuesta = await fetch(vinculo.url, {
      method: 'POST',
      // text/plain evita el preflight de CORS, que Apps Script no responde.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ accion, token: vinculo.token, datos }),
      redirect: 'follow',
    });
  } catch {
    throw new ErrorApi('sin_red');
  }
  if (!respuesta.ok) throw new ErrorApi('http_' + respuesta.status);
  const cuerpo = await respuesta.json();
  if (!cuerpo.ok) throw new ErrorApi(cuerpo.error, cuerpo.detalle);
  return cuerpo.datos;
}
