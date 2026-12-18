/**
 * Fotos de cada cita: se guardan en la carpeta de Drive de esa cita y el Sheet solo
 * apunta su id (foto1Id, foto2Id). La fecha en que se tomó la foto (EXIF, leída en el
 * teléfono) viaja en la descripción del archivo: "fecha:2026-02-14".
 *
 * Seguridad: la app nunca manda ids de Drive. Pide "la foto 1 de la cita 88" y el
 * servidor busca el id en el Sheet; así no se puede leer ni pisar otro archivo.
 */

const BYTES_MAXIMOS_FOTO = 4 * 1024 * 1024; // la app manda ~0,3–0,8 MB; esto es solo un tope
const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** { numero, cual: 1|2, jpeg: base64, fecha?: 'yyyy-MM-dd' } → { numero, cual } */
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

    const carpeta = DriveApp.getFolderById(cita.folderId);
    const nombre = `Foto ${cual} - cita ${String(numero).padStart(3, '0')}.jpg`;
    const archivo = carpeta.createFile(Utilities.newBlob(bytes, 'image/jpeg', nombre));
    if (fecha) archivo.setDescription('fecha:' + fecha);

    // Si el marco ya tenía foto, la vieja va a la papelera (se puede recuperar 30 días).
    const anterior = cita[`foto${cual}Id`];
    pestana.getRange(fila, COLUMNAS.indexOf(`foto${cual}Id`) + 1).setValue(archivo.getId());
    SpreadsheetApp.flush();
    if (anterior) mandarAPapelera_(anterior);

    return { numero, cual };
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

function mandarAPapelera_(id) {
  try {
    DriveApp.getFileById(id).setTrashed(true);
  } catch (err) {
    console.warn('No se pudo mandar a la papelera', id, err); // ya no existía: no importa
  }
}
