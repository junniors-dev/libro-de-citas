// Red de seguridad del arranque (script clásico, se carga antes que app.js).
// Si app.js no llega a arrancar —un archivo que no se pudo descargar, un error de código o
// algo que se cuelga— se ofrece recargar en vez de dejar "Abriendo el libro…" para siempre.
// Va en un archivo aparte, y no dentro del HTML, para que la CSP pueda prohibir el código en línea.
(function () {
  function noArranco() {
    if (window.libroArranco) return;
    var estado = document.getElementById('estado');
    if (!estado) return;
    estado.hidden = false;
    estado.innerHTML = 'No se pudo abrir el libro. <a href="./?recargar=' + Date.now() + '">Toca aquí para recargar</a>.';
  }
  // En fase de captura llegan también los errores de carga de un <script> (o de un import),
  // que no suben hasta window. Los de imágenes o fuentes no cuentan.
  window.addEventListener('error', function (e) {
    if (e.target === window || e.target instanceof HTMLScriptElement) noArranco();
  }, true);
  setTimeout(noArranco, 8000); // por si se cuelga cargando
})();
