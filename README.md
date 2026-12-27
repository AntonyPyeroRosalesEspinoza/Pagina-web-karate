# Página web de Karate – Tarma

Sitio web para academia de karate (HTML + CSS + JS) publicado en **Cloudflare Workers**, con base de datos **Cloudflare D1** separada en la carpeta `datos/`, subida optimizada de imágenes en **Cloudinary** y **Modo Edición interactivo** protegido con cuenta privada.

## Estructura (UI separada de la base de datos)
| Carpeta / Archivo | Qué hace |
|---|---|
| `index.html`, `js/app.js` | Portada (Matrícula / Tienda), mensualidad y días, horarios, ficha por WhatsApp, torneos, resultados, galería y contacto |
| `tienda.html`, `js/tienda.js` | Catálogo por tallas/colores, **sistema de recomendación de talla y equipo**, carrito y pedido por WhatsApp |
| `js/editor.js`, `css/editor.css` | **Modo Edición interactivo en vivo** sobre Inicio y Tienda con compresión automática a WebP |
| `paneldekarate.html`, `js/paneldekarate.js` | **Acceso privado único** (una sola cuenta y contraseña en Cloudflare D1) con dos apartados:<br>1. **Alumnos y avisos:** lista sincronizada en D1 (celular y PC), vencimientos, pagos, Excel y avisos por WhatsApp.<br>2. **Editar página web:** acceso al editor interactivo, estado de Cloudinary, respaldos automáticos y cambio de credenciales. |
| `datos/` | **Base de datos y backend (separado de la UI):** `schema.sql` (D1), `worker.js`, `auth.js`, `cloudinary.js`, `defaults.js` y `README-BD.md`. Bloqueado como archivo estático en `.assetsignore`. |

## Cómo activar la base de datos D1 y Cloudinary en Cloudflare
Consulta la guía paso a paso en **[datos/README-BD.md](datos/README-BD.md)**.

Resumen rápido (solo se hace 1 vez):
1. Crea la base de datos D1 (`npx wrangler d1 create karate-tarma-db`) y pega su `database_id` en `wrangler.jsonc`.
2. Agrega en **Cloudflare → Workers & Pages → `pagina-web-karate` → Settings → Variables and Secrets** los siguientes **Secrets**:
   - `ADMIN_USER` y `ADMIN_PASS` (cuenta privada del cliente para editar la web)
   - `SESSION_SECRET` (texto largo aleatorio)
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` y `CLOUDINARY_API_SECRET`
3. Haz `git push` a GitHub (o `npm run deploy`).

## Seguridad
- **Acceso único privado (`paneldekarate.html`):** una sola cuenta (usuario + contraseña privada) con hash PBKDF2-SHA256, cookie `HttpOnly` firmada y límite de intentos fallidos en D1. Protege tanto la lista de alumnos como el editor de la página web.
- **Imágenes:** el navegador optimiza y convierte automáticamente las fotos a **WebP liviano** (~150–250 KB) antes de enviarlas al Worker y a Cloudinary, evitando que fotos pesadas del celular lentifiquen la web.
