# Carpeta `datos/` — Base de datos (Cloudflare D1) + Cloudinary + Acceso privado

Esta carpeta está separada de la interfaz (`index.html`, `tienda.html`, `panel.html`, `css/`, `js/`) para evitar conflictos entre el diseño visual y los datos/backend. Además, `.assetsignore` y `datos/worker.js` impiden que estos archivos se muestren públicamente en el navegador.

## Archivos dentro de `datos/`
- **`schema.sql`**: estructura de las tablas de Cloudflare D1 (`contenido`, `contenido_historial`, `admin_credenciales`, `intentos_login`, `imagenes_local`, `alumnos`, `alumnos_config`).
- **`defaults.js`**: contenido base inicial (respaldo si la BD está vacía).
- **`auth.js`**: login privado con PBKDF2-SHA256, cookie `HttpOnly` firmada y bloqueo contra fuerza bruta.
- **`cloudinary.js`**: subida y borrado firmado de imágenes en Cloudinary sin exponer tus claves en el navegador.
- **`worker.js`**: API del servidor bajo `/api/*` + entrega de archivos estáticos de la UI.

---

## Paso a paso para activar en Cloudflare (solo se hace 1 vez)

### 1. Crear la base de datos D1
En tu terminal (con `npx wrangler login` ya iniciado) o desde el panel web de Cloudflare → **Storage & Databases → D1 SQL Database**:
```powershell
npx wrangler d1 create karate-tarma-db
```
Copia el `database_id` que te devuelve y pégalo en `wrangler.jsonc` donde dice `"REEMPLAZAR_CON_TU_D1_ID"`.

*(Opcional)* Puedes crear las tablas de inmediato (aunque el Worker también las crea automáticamente en la primera petición):
```powershell
npx wrangler d1 execute karate-tarma-db --remote --file=datos/schema.sql
```

### 2. Configurar las 2 cuentas privadas (Técnico + Sensei) y Cloudinary (Secrets de Cloudflare)
Como el repositorio de GitHub es **público**, **nunca** escribas contraseñas ni claves en los archivos del repositorio. Agrégalas en Cloudflare → **Workers & Pages → `pagina-web-karate` → Settings → Variables and Secrets** (tipo **Secret**):

| Variable (Secret) | Qué poner |
|---|---|
| `TECH_USER` | Tu usuario privado de **técnico/soporte** (ej. `antony_tech`) |
| `TECH_PASS` | Tu contraseña privada de **técnico** (siempre funciona aunque el sensei cambie la suya) |
| `ADMIN_USER` | Usuario privado inicial del **Sensei / cliente** (ej. `sensei_tarma`) |
| `ADMIN_PASS` | Contraseña privada inicial del **Sensei** (mínimo 8 caracteres; luego puede cambiarla desde el panel) |
| `SESSION_SECRET` | Texto largo aleatorio (ej. 32+ caracteres al azar para firmar cookies) |
| `CLOUDINARY_CLOUD_NAME` | Tu **Cloud Name** del Dashboard de Cloudinary |
| `CLOUDINARY_API_KEY` | Tu **API Key** de Cloudinary |
| `CLOUDINARY_API_SECRET` | Tu **API Secret** de Cloudinary |

### 3. Pruebas en local
Crea un archivo `.dev.vars` en la raíz del proyecto (ya está ignorado en `.gitignore` y `.assetsignore`):
```ini
ADMIN_USER=sensei
ADMIN_PASS=karate2026
SESSION_SECRET=clave-secreta-local-de-prueba
# Opcional para probar Cloudinary en local:
# CLOUDINARY_CLOUD_NAME=tu_cloud
# CLOUDINARY_API_KEY=tu_key
# CLOUDINARY_API_SECRET=tu_secret
```
Luego ejecuta:
```powershell
npm run dev
```
Si no pones claves de Cloudinary en `.dev.vars`, las imágenes subidas en pruebas locales se guardan temporalmente en el SQLite local de Wrangler para que puedas probar todo el flujo antes de conectar Cloudinary.
