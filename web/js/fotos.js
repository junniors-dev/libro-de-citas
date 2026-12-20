// Fotos en el teléfono: se comprimen aquí, se guardan en IndexedDB (así se ven sin señal)
// y se suben a Drive cuando hay conexión. Cada cambio avisa con el evento 'libro:fotos';
// lo que el servidor diga de la cita (hecha, fecha) llega con 'libro:cita'.

import { llamar } from './api.js?v=10';

const LADO_MAXIMO = 1600;  // px del lado más largo
const CALIDAD = 0.82;      // JPEG
const BD = 'libro-de-citas';
const ALMACEN = 'fotos';   // { clave: '88-1', numero, cual, blob, fecha, pendiente, version }

const clave = (numero, cual) => `${numero}-${cual}`;
const enCurso = new Set(); // claves que se están subiendo ahora mismo

function avisarCambio() {
  dispatchEvent(new CustomEvent('libro:fotos'));
}

function avisarCita(estado) {
  dispatchEvent(new CustomEvent('libro:cita', { detail: estado }));
}

// ---------- IndexedDB ----------

let conexion;
function abrir() {
  conexion ??= new Promise((ok, mal) => {
    const pedido = indexedDB.open(BD, 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(ALMACEN, { keyPath: 'clave' });
    pedido.onsuccess = () => ok(pedido.result);
    pedido.onerror = () => mal(pedido.error);
  });
  return conexion;
}

async function operar(modo, accion) {
  const bd = await abrir();
  return new Promise((ok, mal) => {
    const tx = bd.transaction(ALMACEN, modo);
    const pedido = accion(tx.objectStore(ALMACEN));
    tx.oncomplete = () => ok(pedido?.result);
    tx.onerror = () => mal(tx.error);
  });
}

export const leerFotoLocal = (numero, cual) => operar('readonly', a => a.get(clave(numero, cual)));
const guardar = registro => operar('readwrite', a => a.put(registro));
const borrar = (numero, cual) => operar('readwrite', a => a.delete(clave(numero, cual)));
export const todasLasFotos = () => operar('readonly', a => a.getAll());

/** Fotos que todavía no llegaron a Drive. */
export async function fotosPendientes() {
  return (await todasLasFotos()).filter(r => r.pendiente);
}

export const estaSubiendo = (numero, cual) => enCurso.has(clave(numero, cual));

// ---------- Preparar una foto elegida ----------

/** Comprime la foto (máx. 1600 px, JPEG) y lee el día en que se tomó. */
export async function prepararFoto(archivo) {
  const [blob, fecha] = await Promise.all([comprimir(archivo), fechaDeLaFoto(archivo)]);
  return { blob, fecha };
}

async function comprimir(archivo) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode(); // el navegador ya aplica la orientación EXIF al dibujarla
    const escala = Math.min(1, LADO_MAXIMO / Math.max(img.naturalWidth, img.naturalHeight));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(img.naturalWidth * escala);
    lienzo.height = Math.round(img.naturalHeight * escala);
    lienzo.getContext('2d').drawImage(img, 0, 0, lienzo.width, lienzo.height);
    const blob = await new Promise(ok => lienzo.toBlob(ok, 'image/jpeg', CALIDAD));
    if (!blob) throw new Error('No se pudo comprimir la foto');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 'yyyy-mm-dd' del EXIF (DateTimeOriginal); si no hay, la fecha del archivo. */
async function fechaDeLaFoto(archivo) {
  const exif = await fechaExif(archivo).catch(() => null);
  if (exif) return exif;
  const d = new Date(archivo.lastModified || Date.now());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Lector mínimo de EXIF: JPEG → APP1 "Exif" → IFD0 → subIFD Exif → 0x9003 (DateTimeOriginal).
async function fechaExif(archivo) {
  const v = new DataView(await archivo.slice(0, 256 * 1024).arrayBuffer());
  if (v.getUint16(0) !== 0xffd8) return null;
  for (let p = 2; p + 10 < v.byteLength;) {
    const marca = v.getUint16(p);
    if ((marca & 0xff00) !== 0xff00) return null;
    if (marca === 0xffe1 && v.getUint32(p + 4) === 0x45786966) return fechaTiff(v, p + 10); // "Exif"
    p += 2 + v.getUint16(p + 2);
  }
  return null;
}

function fechaTiff(v, t) {
  const le = v.getUint16(t) === 0x4949; // "II" = little endian
  const u16 = o => v.getUint16(t + o, le);
  const u32 = o => v.getUint32(t + o, le);
  const entrada = (ifd, etiqueta) => {
    for (let i = 0, n = u16(ifd); i < n; i++) if (u16(ifd + 2 + i * 12) === etiqueta) return ifd + 2 + i * 12;
    return null;
  };
  const punteroExif = entrada(u32(4), 0x8769);
  if (punteroExif === null) return null;
  const ifdExif = u32(punteroExif + 8);
  const fecha = entrada(ifdExif, 0x9003) ?? entrada(ifdExif, 0x9004);
  if (fecha === null) return null;
  const desde = t + u32(fecha + 8);
  let texto = '';
  for (let i = 0; i < 10; i++) texto += String.fromCharCode(v.getUint8(desde + i));
  const m = texto.match(/^(\d{4}):(\d{2}):(\d{2})$/);
  return m && m[1] !== '0000' ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

// ---------- Guardar, subir y bajar ----------

/**
 * La foto queda en el teléfono (y, si hay vínculo, en la cola para subir).
 * habiaFoto: este teléfono sabía que el marco ya tenía foto en Drive, así que reemplazarla es a
 * propósito. Si no lo sabía y el otro teléfono puso una mientras tanto, el servidor no la pisa.
 */
export async function guardarFoto(numero, cual, { blob, fecha }, { subir, habiaFoto }) {
  const previo = await leerFotoLocal(numero, cual).catch(() => null);
  const reemplaza = previo?.pendiente || previo?.choque ? (previo.reemplaza ?? true) : Boolean(habiaFoto);
  await guardar({ clave: clave(numero, cual), numero, cual, blob, fecha, pendiente: subir, reemplaza, version: Date.now() });
  avisarCambio();
}

function avisarChoque(detalle) {
  dispatchEvent(new CustomEvent('libro:choque', { detail: detalle }));
}

function aBase64(blob) {
  return new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onload = () => ok(String(lector.result).split(',')[1]);
    lector.onerror = () => mal(lector.error);
    lector.readAsDataURL(blob);
  });
}

let envio = null;

/**
 * Sube las fotos pendientes, una por una. Resultado: 'ok', 'sin_red', 'no_autorizado' o 'error'.
 * Si el otro teléfono ya había puesto una foto en ese marco, la de aquí va al otro marco
 * (si está libre) o queda en choque, esperando que se elija; ambas cosas avisan con 'libro:choque'.
 */
export function enviarFotos() {
  envio ??= (async () => {
    try {
      let pendientes;
      while ((pendientes = await fotosPendientes()).length) {
        const r = pendientes[0];
        enCurso.add(r.clave);
        avisarCambio();
        let res;
        try {
          // Al otro marco solo puede ir si aquí no hay otra foto esperando para ese marco.
          const vecina = await leerFotoLocal(r.numero, 3 - r.cual);
          const mover = !(vecina?.pendiente || vecina?.choque);
          res = await llamar('subirFoto', {
            numero: r.numero, cual: r.cual, jpeg: await aBase64(r.blob), fecha: r.fecha, reemplaza: r.reemplaza, mover,
          });
        } finally {
          enCurso.delete(r.clave);
        }
        // Si mientras subía se eligió otra foto para ese marco, esa queda pendiente y sale en la siguiente vuelta.
        const ahora = await leerFotoLocal(r.numero, r.cual);
        const igual = ahora?.version === r.version;
        if (res.choque) {
          if (igual) await guardar({ ...ahora, pendiente: false, choque: true });
          avisarChoque({ tipo: 'foto', numero: r.numero, cual: r.cual });
        } else if (res.movida) {
          if (igual) await borrar(r.numero, r.cual);
          await guardar({ ...r, clave: clave(r.numero, res.cual), cual: res.cual, pendiente: false, reemplaza: false });
          avisarChoque({ tipo: 'movida', numero: r.numero, cual: res.cual, desde: r.cual });
        } else if (igual) {
          await guardar({ ...ahora, pendiente: false });
        }
        if (!res.choque) avisarCita(res);
        avisarCambio();
      }
      return 'ok';
    } catch (e) {
      return ['sin_red', 'no_autorizado'].includes(e.codigo) ? e.codigo : 'error';
    }
  })().finally(() => { envio = null; avisarCambio(); }); // fuera, por lo mismo que en notas.js
  return envio;
}

const bajando = new Map();

/** Trae de Drive una foto que este teléfono no tiene (la subió el otro). */
export function bajarFoto(numero, cual) {
  const k = clave(numero, cual);
  if (!bajando.has(k)) {
    bajando.set(k, (async () => {
      try {
        const { jpeg } = await llamar('obtenerFoto', { numero, cual });
        if (!jpeg) return null;
        const bytes = Uint8Array.from(atob(jpeg), c => c.charCodeAt(0));
        const blob = new Blob([bytes], { type: 'image/jpeg' });
        const yaHay = await leerFotoLocal(numero, cual);
        if (!yaHay) await guardar({ clave: k, numero, cual, blob, fecha: '', pendiente: false, version: Date.now() });
        avisarCambio();
        return blob;
      } finally {
        bajando.delete(k);
      }
    })());
  }
  return bajando.get(k);
}

/**
 * Quita la foto de un marco. Con enServidor, primero la manda a la papelera de Drive
 * (necesita señal; si falla, no se borra nada aquí).
 */
export async function quitarFoto(numero, cual, { enServidor }) {
  if (estaSubiendo(numero, cual)) throw Object.assign(new Error('subiendo'), { codigo: 'subiendo' });
  if (enServidor) avisarCita({ ...(await llamar('quitarFoto', { numero, cual })), quitada: true });
  await borrar(numero, cual);
  avisarCambio();
}

/** La foto ya no está en Drive (la quitó el otro teléfono): se borra la copia de aquí. */
export async function olvidarFoto(numero, cual) {
  await borrar(numero, cual);
  avisarCambio();
}

/**
 * Los dos pusieron foto en el mismo marco. 'mia': la de este teléfono reemplaza a la de Drive
 * (la otra va a la papelera); 'suya': se borra la de aquí y se baja la de Drive.
 */
export async function resolverChoqueDeFoto(numero, cual, eleccion) {
  const r = await leerFotoLocal(numero, cual);
  if (!r?.choque) return;
  if (eleccion === 'mia') await guardar({ ...r, choque: false, pendiente: true, reemplaza: true, version: Date.now() });
  else await borrar(numero, cual);
  avisarCambio();
}
