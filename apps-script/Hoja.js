/**
 * La Sheet de datos: una fila por cita. Las fotos no van aquí, solo sus ids de Drive.
 *
 * crearHoja() se ejecuta a mano en el editor: crea la Sheet dentro de la carpeta
 * de las citas (CARPETA_CITAS, en Config.local.js) y la llena leyendo las subcarpetas
 * "NNN - Nombre" (con ✅ al final si ya está hecha). Se puede volver a ejecutar:
 * solo agrega las carpetas nuevas y actualiza nombres, sin tocar notas ni fotos.
 */

// --- CONFIGURACIÓN ---
const PROP_HOJA = 'SHEET_ID';
const NOMBRE_ARCHIVO = 'Libro de citas · datos';
const NOMBRE_PESTANA = 'Citas';
const COLUMNAS = ['numero', 'nombre', 'hecha', 'fecha', 'nota', 'folderId', 'foto1Id', 'foto2Id'];
const PATRON_CARPETA = /^(\d{1,3})\s*-\s*(.+?)\s*(✅)?\s*$/u;

// --- CONFIGURACIÓN INICIAL (se ejecuta a mano en el editor) ---

function crearHoja() {
  if (typeof CARPETA_CITAS === 'undefined') {
    throw new Error('Falta CARPETA_CITAS en Config.local.js: el id de la carpeta con las citas.');
  }
  const carpeta = DriveApp.getFolderById(CARPETA_CITAS);
  let libro = abrirLibro_();
  if (!libro) {
    libro = SpreadsheetApp.create(NOMBRE_ARCHIVO);
    DriveApp.getFileById(libro.getId()).moveTo(carpeta);
    PropertiesService.getScriptProperties().setProperty(PROP_HOJA, libro.getId());
    const pestana = libro.getSheets()[0].setName(NOMBRE_PESTANA);
    pestana.getRange(1, 1, 1, COLUMNAS.length).setValues([COLUMNAS]).setFontWeight('bold');
    pestana.setFrozenRows(1);
  }
  const pestana = libro.getSheetByName(NOMBRE_PESTANA);

  const filas = leerFilas_(pestana);
  const porNumero = {};
  filas.forEach(f => { porNumero[f.numero] = f; });

  let nuevas = 0;
  const carpetas = carpeta.getFolders();
  while (carpetas.hasNext()) {
    const sub = carpetas.next();
    const m = sub.getName().match(PATRON_CARPETA);
    if (!m) continue;
    const numero = Number(m[1]);
    const existente = porNumero[numero];
    if (existente) {
      existente.nombre = m[2];
      existente.folderId = sub.getId();
    } else {
      // Solo al crear la fila se respeta el ✅ puesto a mano en Drive; después manda la Sheet.
      const fila = { numero, nombre: m[2], hecha: Boolean(m[3]), fecha: '', nota: '',
        folderId: sub.getId(), foto1Id: '', foto2Id: '' };
      filas.push(fila);
      porNumero[numero] = fila;
      nuevas++;
    }
  }

  filas.sort((a, b) => a.numero - b.numero);
  escribirFilas_(pestana, filas);
  SpreadsheetApp.flush();

  const hechas = filas.filter(f => f.hecha).length;
  console.log(`Hoja lista: ${filas.length} citas (${nuevas} nuevas, ${hechas} hechas).\n${libro.getUrl()}`);
}

// --- LECTURA PARA LA API ---

/** Lo que ve la app: sin ids de Drive, solo si cada marco tiene foto. */
function listarCitas_() {
  const pestana = pestanaCitas_();
  return leerFilas_(pestana).map(f => ({
    numero: f.numero,
    nombre: f.nombre,
    hecha: f.hecha,
    fecha: f.fecha,
    nota: f.nota,
    foto1: Boolean(f.foto1Id),
    foto2: Boolean(f.foto2Id),
  }));
}

// --- AYUDANTES PRIVADOS ---

function abrirLibro_() {
  const id = PropertiesService.getScriptProperties().getProperty(PROP_HOJA);
  if (!id) return null;
  try {
    return SpreadsheetApp.openById(id);
  } catch (err) {
    return null; // la borraron: crearHoja() hará una nueva
  }
}

function pestanaCitas_() {
  const libro = abrirLibro_();
  if (!libro) throw new Error('Todavía no hay Sheet: ejecuta crearHoja() en el editor.');
  return libro.getSheetByName(NOMBRE_PESTANA);
}

/** Lee todas las filas de una vez y las convierte en objetos. */
function leerFilas_(pestana) {
  const ultima = pestana.getLastRow();
  if (ultima < 2) return [];
  const zona = Session.getScriptTimeZone();
  return pestana.getRange(2, 1, ultima - 1, COLUMNAS.length).getValues()
    .filter(v => v[0] !== '')
    .map(v => ({
      numero: Number(v[0]),
      nombre: String(v[1]),
      hecha: v[2] === true,
      fecha: v[3] instanceof Date ? Utilities.formatDate(v[3], zona, 'yyyy-MM-dd') : String(v[3] || ''),
      nota: String(v[4] || ''),
      folderId: String(v[5] || ''),
      foto1Id: String(v[6] || ''),
      foto2Id: String(v[7] || ''),
    }));
}

/** Escribe todas las filas de una vez, con casillas en "hecha" y formato de fecha. */
function escribirFilas_(pestana, filas) {
  if (!filas.length) return;
  const valores = filas.map(f => [f.numero, f.nombre, f.hecha, f.fecha, f.nota, f.folderId, f.foto1Id, f.foto2Id]);
  pestana.getRange(2, 1, valores.length, COLUMNAS.length).setValues(valores);
  pestana.getRange(2, 3, valores.length, 1).insertCheckboxes();
  pestana.getRange(2, 4, valores.length, 1).setNumberFormat('yyyy-mm-dd');
}
