/**
 * Fotos de cada cita: se guardan en la carpeta de Drive de esa cita y el Sheet solo
 * apunta su id (foto1Id, foto2Id). La fecha en que se tomó la foto (EXIF, leída en el
 * teléfono) viaja en la descripción del archivo: "fecha:2026-02-14".
 *
 * Auto-completar: cuando una cita junta sus 2 fotos queda hecha, con la fecha de la foto más
 * antigua, y su carpeta gana un ✅. Quitar una foto la devuelve a pendiente y le quita el ✅.
 *
 * Dos teléfonos: si un marco ya tiene una foto que este teléfono no conocía (reemplaza: false),
 * no se pisa: la foto nueva va al otro marco si está libre; si no, se avisa (choque) y la app
 * deja elegir cuál queda.
 *
 * Seguridad: la app nunca manda ids de Drive. Pide "la foto 1 de la cita 88" y el
 * servidor busca el id en el Sheet; así no se puede leer ni pisar otro archivo.
 */

const BYTES_MAXIMOS_FOTO = 4 * 1024 * 1024; // la app manda ~0,3–0,8 MB; esto es solo un tope
const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * { numero, cual: 1|2, jpeg: base64, fecha?: 'yyyy-MM-dd', reemplaza?: boolean, mover?: boolean }
 * → { numero, cual (donde quedó), desde, movida, hecha, fecha } o { numero, cual, choque: true, … }
 */
function subirFoto_(datos) {
  const { numero, cual } = validarMarco_(datos);
  const bytes = decodificarJpeg_(datos.jpeg);
  const fecha = PATRON_FECHA.test(String(datos.fecha)) ? String(datos.fecha) : '';

  const candado = LockService.getScriptLock();
  candado.waitLock(20000);
  try {
    const pestana = pestanaCitas_();
    const fila = filaDeCita_(pestana, numero);
    const cita = leerFila_(pestana, fila);
    if (!cita.folderId) throw new Error('cita_sin_carpeta');

    let destino = cual;
    if (cita[`foto${cual}Id`] && datos.reemplaza === false) {
      const otro = 3 - cual;
      if (cita[`foto${otro}Id`] || datos.mover === false) return { numero, cual, choque: true, ...estadoCita_(pestana, fila) };
      destino = otro;
    }

    const carpeta = DriveApp.getFolderById(cita.folderId);
    const nombre = `Foto ${destino} - cita ${String(numero).padStart(3, '0')}.jpg`;
    const archivo = carpeta.createFile(Utilities.newBlob(bytes, 'image/jpeg', nombre));
    if (fecha) archivo.setDescription('fecha:' + fecha);

    // Si el marco ya tenía foto (y se pidió reemplazarla), la vieja va a la papelera (30 días).
    const anterior = cita[`foto${destino}Id`];
    pestana.getRange(fila, COLUMNAS.indexOf(`foto${destino}Id`) + 1).setValue(archivo.getId());
    SpreadsheetApp.flush();
    if (anterior) mandarAPapelera_(anterior);

    cita[`foto${destino}Id`] = archivo.getId();
    // Solo al juntar las 2 fotos: una foto suelta no toca una cita que ya estaba hecha a mano.
    if (cita.foto1Id && cita.foto2Id) marcarHecha_(pestana, fila, cita, true);
    return { numero, cual: destino, desde: cual, movida: destino !== cual, ...estadoCita_(pestana, fila) };
  } finally {
    candado.releaseLock();
  }
}

/** { numero, cual } → { numero, cual, hecha, fecha }. La foto va a la papelera y la cita vuelve a pendiente. */
function quitarFoto_(datos) {
  const { numero, cual } = validarMarco_(datos);
  const candado = LockService.getScriptLock();
  candado.waitLock(20000);
  try {
    const pestana = pestanaCitas_();
    const fila = filaDeCita_(pestana, numero);
    const cita = leerFila_(pestana, fila);
    const id = cita[`foto${cual}Id`];
    // Sin foto en ese marco no se toca nada: una cita hecha a mano (sin fotos) sigue hecha.
    if (id) {
      pestana.getRange(fila, COLUMNAS.indexOf(`foto${cual}Id`) + 1).setValue('');
      mandarAPapelera_(id);
      if (cita.hecha === 'true') marcarHecha_(pestana, fila, cita, false);
    }
    SpreadsheetApp.flush();
    return { numero, cual, ...estadoCita_(pestana, fila) };
  } finally {
    candado.releaseLock();
  }
}

/** { numero, cual } → { jpeg: base64 } o { jpeg: null } si el marco está vacío. */
function obtenerFoto_(datos) {
  const { numero, cual } = validarMarco_(datos);
  const pestana = pestanaCitas_();
  const cita = leerFila_(pestana, filaDeCita_(pestana, numero));
  const id = cita[`foto${cual}Id`];
  if (!id) return { jpeg: null };
  return { jpeg: Utilities.base64Encode(DriveApp.getFileById(id).getBlob().getBytes()) };
}

// --- AYUDANTES PRIVADOS ---

function validarMarco_(datos) {
  const numero = Number(datos.numero);
  const cual = Number(datos.cual);
  if (!Number.isInteger(numero)) throw new Error('numero_invalido');
  if (cual !== 1 && cual !== 2) throw new Error('marco_invalido');
  return { numero, cual };
}

/** Solo JPEG (empieza por FF D8 FF) y con tope de tamaño. */
function decodificarJpeg_(base64) {
  if (typeof base64 !== 'string' || base64.length > BYTES_MAXIMOS_FOTO * 1.4) throw new Error('foto_invalida');
  const bytes = Utilities.base64Decode(base64);
  const esJpeg = bytes.length > 3 && (bytes[0] & 0xff) === 0xff && (bytes[1] & 0xff) === 0xd8 && (bytes[2] & 0xff) === 0xff;
  if (!esJpeg || bytes.length > BYTES_MAXIMOS_FOTO) throw new Error('foto_invalida');
  return bytes;
}

/** Una fila como objeto (misma forma que leerFilas_). */
function leerFila_(pestana, fila) {
  const v = pestana.getRange(fila, 1, 1, COLUMNAS.length).getValues()[0];
  const objeto = {};
  COLUMNAS.forEach((columna, i) => { objeto[columna] = v[i] instanceof Date ? v[i] : String(v[i] === null ? '' : v[i]); });
  return objeto;
}

/** Marca la cita hecha (con la fecha de las fotos) o pendiente, y pone o quita el ✅ de la carpeta. */
function marcarHecha_(pestana, fila, cita, hecha) {
  const columna = nombre => COLUMNAS.indexOf(nombre) + 1;
  pestana.getRange(fila, columna('hecha')).setValue(hecha);
  pestana.getRange(fila, columna('fecha')).setValue(hecha ? fechaComoDate_(fechaDeLasFotos_(cita)) : '');
  if (cita.folderId) {
    try {
      const carpeta = DriveApp.getFolderById(cita.folderId);
      const base = carpeta.getName().replace(/\s*✅\s*$/u, '');
      const nombre = hecha ? base + ' ✅' : base;
      if (nombre !== carpeta.getName()) carpeta.setName(nombre);
    } catch (err) {
      console.warn('No se pudo renombrar la carpeta', cita.folderId, err); // el Sheet manda; la carpeta es un extra
    }
  }
  SpreadsheetApp.flush();
}

/** La fecha más antigua de las 2 fotos (de su descripción "fecha:…"); si no tienen, hoy. */
function fechaDeLasFotos_(cita) {
  const fechas = [cita.foto1Id, cita.foto2Id].filter(Boolean).map(id => {
    try {
      const m = String(DriveApp.getFileById(id).getDescription() || '').match(/fecha:(\d{4}-\d{2}-\d{2})/);
      return m ? m[1] : '';
    } catch (err) {
      return '';
    }
  }).filter(Boolean).sort();
  return fechas[0] || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function fechaComoDate_(texto) {
  const [anio, mes, dia] = texto.split('-').map(Number);
  return new Date(anio, mes - 1, dia);
}

/** hecha y fecha tal como las ve la app. */
function estadoCita_(pestana, fila) {
  const [hecha, fecha] = pestana.getRange(fila, COLUMNAS.indexOf('hecha') + 1, 1, 2).getValues()[0];
  return {
    hecha: hecha === true,
    fecha: fecha instanceof Date ? Utilities.formatDate(fecha, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(fecha || ''),
  };
}

function mandarAPapelera_(id) {
  try {
    DriveApp.getFileById(id).setTrashed(true);
  } catch (err) {
    console.warn('No se pudo mandar a la papelera', id, err); // ya no existía: no importa
  }
}
