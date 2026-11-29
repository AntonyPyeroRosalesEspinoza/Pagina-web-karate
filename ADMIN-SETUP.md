# Panel para que el cliente edite su página (`/admin`)

Desde `https://TU-DOMINIO/admin` el dueño puede cambiar, sin GitHub:
- **Textos**: nombre, frase de portada, ciudad, mensualidad y lo que incluye.
- **WhatsApp y ubicación**: número de WhatsApp, teléfono, Yape, dirección, punto en el mapa y los mensajes que llegan por WhatsApp.
- **Torneos**: próximos torneos con afiche/foto y resultados.
- **Tienda**: productos, foto, tallas y precios.
- **Galería**: subir y ordenar fotos.
- **Seguridad**: cambiar su contraseña y ver quién entró y qué cambió.

Los cambios se ven al instante. Si se equivoca: menú **⋯ → Volver a la versión anterior**.

## Quién puede entrar
Solo **dos cuentas**: el **dueño** y tú (**diseñador**). Se identifican por correo.
- La primera vez cada uno entra con una **contraseña inicial** y el panel le **obliga a crear la suya**. Así nadie más (ni tú) conoce la contraseña del dueño.
- Al cambiar una contraseña se cierran las demás sesiones abiertas de esa cuenta y llega un aviso al correo.

## Configuración en Cloudflare (una sola vez, la haces tú)

### 1. Bucket R2
*R2 Object Storage → Create bucket* → nombre **`karate-media`** (o cambia `bucket_name` en `wrangler.jsonc`).
R2 pide un método de pago en la cuenta, pero este uso entra en la capa gratuita.

### 2. Secretos
*Workers & Pages → tu proyecto → Settings → Variables and Secrets → Add*, **todos como tipo "Secret"**
(el repositorio es público: correos y contraseñas nunca van en el código):

| Nombre | Qué poner |
|---|---|
| `OWNER_EMAIL` | correo del dueño |
| `ADMIN_PASSWORD` | contraseña **inicial** del dueño (se la das; la cambiará al entrar) |
| `DEV_EMAIL` | tu correo |
| `DEV_PASSWORD` | tu contraseña inicial |
| `SESSION_SECRET` | un texto largo al azar (ej. 40 letras y números) |
| `MAIL_FROM` | remitente de los correos, ej. `panel@tudominio.com` (solo si activas el paso 3) |

### 3. Recuperación por correo (recomendado)
Necesitas que el dominio de la página esté en Cloudflare.
1. *Tu dominio → Email → Email Routing* → actívalo.
2. En *Destination addresses* agrega **el correo del dueño y el tuyo** y verifica ambos (les llega un correo de confirmación).
3. En `wrangler.jsonc`, quita las `//` del bloque `send_email` (y pon una coma tras el `]` de `r2_buckets`).
4. Pon el secreto `MAIL_FROM` con una dirección de tu dominio.

Sin este paso el panel funciona igual, pero "¿Olvidaste tu contraseña?" dirá que pida ayuda al diseñador.

### 4. Publicar
Haz merge de esta rama (o `npx wrangler deploy`). Si falla por R2, falta el paso 1.

## Si el dueño olvida su contraseña
1. **Él mismo**: en `/admin` → *¿Olvidaste tu contraseña?* → le llega un enlace (vale 30 minutos, un solo uso).
2. **Tú**: entra con tu cuenta → *Seguridad → Ayudar al dueño* → "Enviar enlace" o "Crear contraseña temporal" (se la dices por llamada; al entrar deberá crear la suya).
3. **Emergencia** (si tú también perdiste el acceso): en R2 borra el archivo `usuarios/dueno.json` (o `usuarios/disenador.json`). Esa cuenta vuelve a usar la contraseña inicial del secreto, que puedes cambiar en Cloudflare.

## Seguridad incluida
- Contraseñas guardadas con PBKDF2 (100 000 iteraciones) y sal; nunca en texto plano.
- Sesión de 8 h en cookie `HttpOnly`, `Secure`, `SameSite=Strict`, limitada a `/api/admin`.
- Bloqueos: 5 intentos fallidos por IP o 8 por cuenta → 15 min de espera. Recuperación: máx. 3 enlaces por hora.
- La recuperación responde igual exista o no el correo (no revela quién tiene cuenta).
- Historial de accesos con lugar aproximado, e intentos fallidos marcados en rojo.
- Solo acepta cambios desde el mismo sitio; contenido limpiado y limitado en el servidor; WhatsApp y coordenadas validados.
- Imágenes: solo JPG/PNG/WebP verificadas por contenido, máx. 8 MB, servidas aisladas.
- Cabeceras de seguridad en toda la página (`_headers`): sin iframes ajenos, `nosniff`, HSTS; el panel no se indexa ni se guarda en caché.

### Capa extra opcional: Cloudflare Access (gratis, sin código)
Hace que, **antes** de ver el panel, Cloudflare pida un código que llega al correo. Solo tú y el dueño lo reciben.
*Zero Trust → Access → Applications → Add → Self-hosted*:
- Dominio: `TU-DOMINIO`, rutas `admin` y `api/admin/*`.
- Política: *Allow* → *Emails* → el correo del dueño y el tuyo. Método: *One-time PIN*.

No protejas `/api/contenido.js` ni `/subidas/*`: los usa la página pública.

## Probarlo en tu PC
```bash
npx wrangler dev --var OWNER_EMAIL:dueno@ejemplo.com --var ADMIN_PASSWORD:inicial-1234 --var DEV_EMAIL:yo@ejemplo.com --var DEV_PASSWORD:inicial-5678
```
Abre `http://localhost:8787/admin`. En local R2 es simulado: no toca tu cuenta.

## Archivos
- `worker/index.js`: cuentas, sesiones, recuperación, guardado e imágenes (todo en R2).
- `js/mezcla.js`: mezcla lo editado con `js/datos.js`. Sin contenido guardado, la página se ve igual que en `datos.js`.
- `admin.html`, `js/admin.js`, `css/admin.css`: el panel.
- `_headers`: cabeceras de seguridad.
