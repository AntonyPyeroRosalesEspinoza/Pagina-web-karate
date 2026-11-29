# Panel para que el cliente edite su página (`/admin`)

El cliente entra a `https://TU-DOMINIO/admin`, escribe su contraseña y puede:
- **Textos**: nombre, frase de portada, ciudad, mensualidad y lo que incluye.
- **Torneos**: agregar, editar, borrar, con fecha, lugar, detalles y afiche/foto. Resultados recientes.
- **Tienda**: productos, descripción, tallas con su precio, foto del producto.
- **Galería**: subir y ordenar fotos.

Los cambios se ven al instante (no hace falta GitHub ni volver a publicar).
Si el cliente se equivoca: menú **⋯ → Volver a la versión anterior**.

## Qué hay que configurar una sola vez en Cloudflare (lo haces tú)

1. **Crear el bucket R2** (guarda las imágenes y el contenido):
   Cloudflare → *R2 Object Storage* → *Create bucket* → nombre **`karate-media`**.
   (R2 pide tener un método de pago asociado a la cuenta, pero el uso de esta página entra de sobra en la capa gratuita.)
   Si prefieres otro nombre, cámbialo también en `wrangler.jsonc` (`bucket_name`).
2. **Poner la contraseña del cliente**:
   Cloudflare → *Workers & Pages* → tu proyecto → *Settings* → *Variables and Secrets* → *Add*:
   - `ADMIN_PASSWORD` (tipo **Secret**): la contraseña que le darás al cliente. Usa una larga (12+ caracteres).
   - `SESSION_SECRET` (tipo **Secret**, opcional pero recomendado): un texto largo al azar.
3. **Publicar** (haz merge de esta rama o publica con `npx wrangler deploy`). El Worker queda activo solo en `/api/*` y `/subidas/*`; el resto sigue siendo la página estática de siempre.

> Si el despliegue falla con un error de R2, es porque el bucket del paso 1 aún no existe.

## Cómo funciona
- `worker/index.js`: login, guardado de contenido, subida de imágenes. Todo se guarda en R2.
- `js/mezcla.js`: mezcla lo que el cliente guardó con `js/datos.js`. **Si no hay nada guardado, la página se ve exactamente como en `datos.js`.**
- `admin.html`, `js/admin.js`, `css/admin.css`: el panel.
- Teléfono, WhatsApp, Yape, redes, dirección, horarios y días de clase **no** son editables desde el panel (se siguen cambiando en `js/datos.js`), para que no se rompan los pedidos por WhatsApp.

## Seguridad (ya incluida)
- Contraseña con comparación segura; sesión de 12 h en cookie `HttpOnly`/`Secure`/`SameSite=Strict`.
- Bloqueo de 15 min tras 5 intentos fallidos desde la misma IP.
- Solo acepta cambios desde el mismo sitio (comprobación de origen + cabecera propia).
- Solo JPG/PNG/WebP (se verifica el contenido real, máx. 8 MB; el navegador las reduce a 1600 px antes de subir).
- Todo el contenido se limpia y limita en el servidor antes de guardarse, y las imágenes se sirven aisladas (`sandbox`, `nosniff`).
- Recomendado: en Cloudflare añade una regla de *Rate limiting* o *WAF* para `/api/login` si quieres una capa extra.

## Probarlo en tu PC antes de publicar
```bash
npx wrangler dev --var ADMIN_PASSWORD:prueba123
```
Abre `http://localhost:8787/admin`. En local el bucket R2 es simulado: no toca tu cuenta.
