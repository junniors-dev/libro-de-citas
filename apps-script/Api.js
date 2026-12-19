/**
 * Libro de citas: API para la PWA.
 *
 * La PWA (GitHub Pages) llama a doPost con fetch y un cuerpo JSON en text/plain
 * (sin preflight de CORS). Cada petición lleva el token guardado en las
 * propiedades del script; sin él no se hace nada.
 *
 * INSTALACIÓN: clasp push → en el editor ejecuta configurar() una vez →
 * implementa como aplicación web (ejecutar como: yo; acceso: cualquier usuario).
 */

// --- CONFIGURACIÓN ---
const PROP_TOKEN = 'TOKEN';
const URL_PWA = 'https://junniors-dev.github.io/libro-de-citas/';

// --- PUNTO DE ENTRADA ---

/** Única función pública que se expone: todo lo demás termina en _ . */
function doPost(e) {
  let peticion;
  try {
    peticion = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return responder_({ ok: false, error: 'json_invalido' });
  }

  if (!tokenValido_(peticion.token)) {
    return responder_({ ok: false, error: 'no_autorizado' });
  }

  const accion = ACCIONES_[peticion.accion];
  if (!accion) {
    return responder_({ ok: false, error: 'accion_desconocida' });
  }

  try {
    return responder_({ ok: true, datos: accion(peticion.datos || {}) });
  } catch (err) {
    console.error(peticion.accion, err);
    return responder_({ ok: false, error: 'error_interno', detalle: String(err.message || err) });
  }
}

/** Abrir la URL de la API en el navegador no muestra nada útil: lleva a la PWA. */
function doGet() {
  return HtmlService.createHtmlOutput(
    '<p>Esta es la API del Libro de citas. La app está en <a href="' + URL_PWA + '">' + URL_PWA + '</a>.</p>');
}

// --- ACCIONES ---

const ACCIONES_ = {
  /** Prueba de conexión de la fase 2. */
  ping: () => ({ servidor: 'libro-de-citas', hora: new Date().toISOString() }),
  /** Todas las citas, para el índice. */
  listar: () => ({ citas: listarCitas_() }),
  /** Nota corta de una cita: { numero, nota }. */
  guardarNota: datos => guardarNota_(datos),
  /** Foto de un marco: { numero, cual: 1|2, jpeg: base64, fecha? }. */
  subirFoto: datos => subirFoto_(datos),
  /** Foto de un marco para verla en el teléfono: { numero, cual } → { jpeg }. */
  obtenerFoto: datos => obtenerFoto_(datos),
  /** Quita la foto de un marco (a la papelera): { numero, cual }. */
  quitarFoto: datos => quitarFoto_(datos),
};

// --- CONFIGURACIÓN INICIAL (se ejecuta a mano en el editor) ---

/**
 * Crea el token si no existe y escribe en el registro el enlace para vincular
 * cada teléfono. La URL /exec sale de Config.local.js (que no está en el repo).
 */
function configurar() {
  if (typeof URL_EXEC === 'undefined') {
    throw new Error('Falta Config.local.js con la URL /exec: cópialo de Config.local.ejemplo.js y haz clasp push.');
  }
  const props = PropertiesService.getScriptProperties();
  let token = props.getProperty(PROP_TOKEN);
  if (!token) {
    token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty(PROP_TOKEN, token);
  }
  const url = URL_EXEC;
  console.log('Enlace para vincular cada teléfono (no lo compartas). Ábrelo en Safari, no en modo privado:\n' +
    URL_PWA + '#vincular=' + encodeURIComponent(url) + '&token=' + token);
}

/** Cambia el token: los teléfonos vinculados dejan de funcionar hasta volver a vincularlos. */
function rotarToken() {
  PropertiesService.getScriptProperties().deleteProperty(PROP_TOKEN);
  configurar();
}

// --- AYUDANTES PRIVADOS ---

function responder_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Comparación en tiempo constante para no filtrar el token por tiempos de respuesta. */
function tokenValido_(recibido) {
  const esperado = PropertiesService.getScriptProperties().getProperty(PROP_TOKEN);
  if (!esperado || typeof recibido !== 'string' || recibido.length !== esperado.length) return false;
  let diferencia = 0;
  for (let i = 0; i < esperado.length; i++) {
    diferencia |= esperado.charCodeAt(i) ^ recibido.charCodeAt(i);
  }
  return diferencia === 0;
}
