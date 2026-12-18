# Libro de citas

Una app para el celular que copia un librito de citas en pareja. Cada cita tiene dos marcos de fotos: cuando los
dos tienen foto, la cita queda hecha con su fecha y su corazón se rellena.

- **Funciona sin señal**: se instala en el iPhone (Compartir → Añadir a pantalla de inicio). Las fotos que sacas
  sin conexión esperan en el teléfono y se suben solas cuando vuelve la señal.
- **Tus fotos siguen siendo tuyas**: van a tu Google Drive, una carpeta por cita, y los datos a una Google Sheet tuya.
  Este repo solo tiene el código.
- **Gratis**: la app se sirve desde GitHub Pages y el backend es Google Apps Script.

> 🚧 En construcción. El plan por fases está en [PLAN.md](PLAN.md).

## Cómo está hecho

| Carpeta | Qué es |
|---|---|
| `web/` | La PWA (HTML, CSS y JS sin dependencias), publicada en GitHub Pages |
| `apps-script/` | La API en Google Apps Script, que se sube con [clasp](https://github.com/google/clasp) |

## Verla en local

```sh
python -m http.server 5173 --directory web
```

Abre `http://localhost:5173`. Sin conexión con una API, la app muestra las citas de ejemplo de `web/dev/mock.ejemplo.js`.

## Montarla con tu propio Drive

1. Crea en Drive una carpeta por cita, con nombres como `001 - Picnic en el parque`.
2. `npm install -g @google/clasp`, `clasp login` y activa la API de Apps Script en
   <https://script.google.com/home/usersettings>.
3. `clasp create --type standalone --title "Libro de citas" --rootDir apps-script`, y luego `clasp push`.
4. Cambia `URL_PWA` en `apps-script/Api.js` por la URL de tu GitHub Pages.
5. `clasp create-deployment` publica la aplicación web (ejecutar como: yo; acceso: cualquier usuario). Copia
   `Config.local.ejemplo.js` como `apps-script/Config.local.js` con la URL `/exec` que te dé y haz `clasp push`.
   Para los cambios siguientes usa `clasp update-deployment <id>`, así la URL no cambia.
6. En el editor (`clasp open-script`), ejecuta `configurar`. El registro muestra el enlace para vincular cada
   teléfono: es secreto.

## Licencia

MIT
