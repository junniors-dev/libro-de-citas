// Citas de ejemplo para ver el diseño sin conectar nada.
// Las citas reales se leen de las carpetas de Drive de cada uno, así que no están en el repo.
window.MOCK_CITAS = [
  'Picnic en el parque',
  'Noche de pelis con manta',
  'Cocinar algo que nunca probamos',
  'Ver el atardecer desde un lugar alto',
  'Desayuno sorpresa',
  'Recorrer un mercado',
  'Tarde de juegos de mesa',
  'Escribirnos una carta',
  'Paseo en bicicleta',
  'Visitar un museo',
  'Karaoke en casa',
  'Inventar nuestra propia cita',
].map((nombre, i) => ({
  numero: i + 1,
  nombre,
  hecha: i === 2,
  fecha: '',
  nota: '',
  folderId: '',
  foto1Id: '',
  foto2Id: '',
}));
