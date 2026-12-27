-- ============================================================
-- Base de datos Cloudflare D1 - Karate Dojo Tarma
-- Carpeta separada de la UI (/datos) para evitar conflictos.
-- ============================================================

-- 1. Contenido vivo de la página (1 fila principal con el JSON completo)
CREATE TABLE IF NOT EXISTS contenido (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  json TEXT NOT NULL,
  actualizado_en TEXT NOT NULL,
  actualizado_por TEXT NOT NULL DEFAULT 'sistema'
);

-- 2. Historial automático de versiones (respaldo para restaurar cambios)
CREATE TABLE IF NOT EXISTS contenido_historial (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  json TEXT NOT NULL,
  guardado_en TEXT NOT NULL,
  guardado_por TEXT NOT NULL DEFAULT 'admin',
  nota TEXT NOT NULL DEFAULT ''
);

-- 3. Credenciales privadas del administrador de la página web
--    Si esta tabla está vacía, el Worker usa ADMIN_USER y ADMIN_PASS / ADMIN_PASS_HASH
--    definidos en los Secrets de Cloudflare. Cuando el cliente cambia su contraseña
--    desde el panel privado, el nuevo hash PBKDF2-SHA256 se guarda aquí.
CREATE TABLE IF NOT EXISTS admin_credenciales (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  usuario TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  iter INTEGER NOT NULL DEFAULT 100000,
  actualizado_en TEXT NOT NULL
);

-- 4. Protección contra intentos repetidos de acceso (rate limit por IP)
CREATE TABLE IF NOT EXISTS intentos_login (
  ip TEXT PRIMARY KEY,
  fallos INTEGER NOT NULL DEFAULT 0,
  bloqueado_hasta INTEGER NOT NULL DEFAULT 0
);

-- 5. Almacenamiento temporal local (solo se usa para pruebas si aún no
--    están configuradas las claves de Cloudinary en Cloudflare Secrets)
CREATE TABLE IF NOT EXISTS imagenes_local (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  creado_en TEXT NOT NULL
);

-- 6. Alumnos del dojo (solo accesible con sesión privada autenticada)
CREATE TABLE IF NOT EXISTS alumnos (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  datos_json TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);

-- 7. Configuración de avisos por WhatsApp y mensualidad por defecto
CREATE TABLE IF NOT EXISTS alumnos_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  json TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
);
