/* ============================================================
   Cloudflare Worker - Backend de base de datos (D1) + Cloudinary
   Ubicado en /datos para mantener separada la BD de la UI.
   ============================================================ */

import { DATOS_POR_DEFECTO, fusionarConDefecto } from "./defaults.js";
import {
  crearHashPassword,
  crearTokenSesion,
  leerSesion,
  construirCookieSesion,
  construirCookieLogout,
  verificarCredenciales,
  revisarRateLimit,
  registrarFalloLogin,
  limpiarFallosLogin,
  esHostLocal
} from "./auth.js";
import { cloudinaryConfigurado, subirACloudinary, borrarDeCloudinary } from "./cloudinary.js";

const MAX_CONTENIDO_BYTES = 512 * 1024; // 512 KB de JSON
const MAX_IMAGEN_BYTES = 4 * 1024 * 1024; // 4 MB (el navegador comprime a ~150-250 KB WebP)
const MAX_LOCAL_D1_IMG_BYTES = 850 * 1024; // Límite seguro por fila en D1 para pruebas locales
const MIME_PERMITIDOS = new Set(["image/webp", "image/jpeg", "image/png", "image/avif"]);

let esquemaListo = false;

function jsonResp(data, status = 200, headersExtra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headersExtra
    }
  });
}

/** Auto-crea las tablas en D1 si aún no existen para evitar errores al primer despliegue. */
async function asegurarEsquema(env) {
  if (esquemaListo || !env.DB) return;
  await env.DB.batch([
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS contenido (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, actualizado_en TEXT NOT NULL, actualizado_por TEXT NOT NULL DEFAULT 'sistema')"
    ),
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS contenido_historial (id INTEGER PRIMARY KEY AUTOINCREMENT, json TEXT NOT NULL, guardado_en TEXT NOT NULL, guardado_por TEXT NOT NULL DEFAULT 'admin', nota TEXT NOT NULL DEFAULT '')"
    ),
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS admin_credenciales (id INTEGER PRIMARY KEY CHECK (id = 1), usuario TEXT NOT NULL, pass_hash TEXT NOT NULL, salt TEXT NOT NULL, iter INTEGER NOT NULL DEFAULT 100000, actualizado_en TEXT NOT NULL)"
    ),
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS intentos_login (ip TEXT PRIMARY KEY, fallos INTEGER NOT NULL DEFAULT 0, bloqueado_hasta INTEGER NOT NULL DEFAULT 0)"
    ),
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS imagenes_local (id TEXT PRIMARY KEY, mime TEXT NOT NULL, data BLOB NOT NULL, creado_en TEXT NOT NULL)"
    ),
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS alumnos (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, datos_json TEXT NOT NULL, actualizado_en TEXT NOT NULL)"
    ),
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS alumnos_config (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, actualizado_en TEXT NOT NULL)"
    )
  ]);
  esquemaListo = true;
}

/** Verifica firma mágica real de imagen (WebP, JPEG, PNG, AVIF). */
function validarCabeceraImagen(bytes, mime) {
  if (!bytes || bytes.length < 12) return false;
  // JPEG: FF D8 FF
  if (mime === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  // PNG: 89 50 4E 47
  if (mime === "image/png") return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  // WebP: RIFF....WEBP
  if (mime === "image/webp") {
    return (
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    );
  }
  // AVIF: ....ftyp
  if (mime === "image/avif") {
    return bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
  }
  return false;
}

function validarEstructuraDatos(datos) {
  if (!datos || typeof datos !== "object") return "Formato de datos inválido.";
  if (!datos.club || !datos.club.nombre) return "Falta el nombre del club.";
  if (!datos.clases || !Array.isArray(datos.clases.dias) || !datos.clases.dias.length) {
    return "Debe haber al menos un día de clases.";
  }
  if (!Array.isArray(datos.clases.horarios)) return "Horarios inválidos.";
  if (!datos.tienda || !Array.isArray(datos.tienda.productos)) return "Productos inválidos.";
  if (!Array.isArray(datos.torneos) || !Array.isArray(datos.resultados) || !Array.isArray(datos.galeria)) {
    return "Torneos, resultados o galería inválidos.";
  }
  return null;
}

function obtenerIp(request) {
  return request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "local";
}

async function leerContenidoActual(env) {
  if (!env.DB) {
    return { datos: structuredClone(DATOS_POR_DEFECTO), actualizadoEn: null, actualizadoPor: "defecto", d1: false };
  }
  await asegurarEsquema(env);
  const fila = await env.DB.prepare("SELECT json, actualizado_en, actualizado_por FROM contenido WHERE id = 1").first();
  if (!fila) {
    return { datos: structuredClone(DATOS_POR_DEFECTO), actualizadoEn: null, actualizadoPor: "inicial", d1: true };
  }
  try {
    return {
      datos: fusionarConDefecto(JSON.parse(fila.json)),
      actualizadoEn: fila.actualizado_en,
      actualizadoPor: fila.actualizado_por,
      d1: true
    };
  } catch {
    return { datos: structuredClone(DATOS_POR_DEFECTO), actualizadoEn: null, actualizadoPor: "recuperado", d1: true };
  }
}

async function borrarImagenPorPublicId(publicId, env) {
  const pid = String(publicId || "").trim();
  if (!pid) return;
  if (pid.startsWith("local:") && env.DB) {
    const id = pid.slice("local:".length);
    await env.DB.prepare("DELETE FROM imagenes_local WHERE id = ?").bind(id).run();
    return;
  }
  if (pid.startsWith("karate-tarma/")) {
    await borrarDeCloudinary(pid, env).catch(() => {});
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    // Bloquea cualquier intento de acceso directo a /datos/* desde el navegador
    if (pathname === "/datos" || pathname.startsWith("/datos/")) {
      return new Response("No encontrado", { status: 404 });
    }

    // Rutas de la API del backend
    if (pathname.startsWith("/api/")) {
      try {
        if (env.DB) await asegurarEsquema(env);

        // 1) GET /api/contenido (público: lo lee index.html, tienda.html y panel.html)
        if (pathname === "/api/contenido" && request.method === "GET") {
          const res = await leerContenidoActual(env);
          return jsonResp({
            ok: true,
            datos: res.datos,
            actualizadoEn: res.actualizadoEn,
            d1Conectado: res.d1
          }, 200, { "Cache-Control": "no-cache" });
        }

        // 2) GET /api/img/:id (sirve imágenes de prueba local cuando Cloudinary aún no está activo)
        if (pathname.startsWith("/api/img/") && request.method === "GET") {
          if (!env.DB) return new Response("No encontrado", { status: 404 });
          const id = pathname.slice("/api/img/".length).replace(/[^a-zA-Z0-9_-]/g, "");
          if (!id) return new Response("No encontrado", { status: 404 });
          const fila = await env.DB.prepare("SELECT mime, data FROM imagenes_local WHERE id = ?").bind(id).first();
          if (!fila) return new Response("No encontrado", { status: 404 });
          const cuerpo = fila.data instanceof Uint8Array ? fila.data : new Uint8Array(fila.data);
          return new Response(cuerpo, {
            status: 200,
            headers: {
              "Content-Type": fila.mime || "image/webp",
              "Cache-Control": "public, max-age=31536000, immutable"
            }
          });
        }

        // 3) GET /api/sesion (verifica si el cliente o el técnico tiene sesión activa)
        if (pathname === "/api/sesion" && request.method === "GET") {
          const ses = await leerSesion(request, env);
          const actual = await leerContenidoActual(env);
          return jsonResp({
            ok: true,
            autenticado: Boolean(ses),
            usuario: ses ? ses.usuario : null,
            rol: ses ? ses.rol : null,
            almacenamiento: cloudinaryConfigurado(env) ? "cloudinary" : "local_temporal",
            d1Conectado: Boolean(env.DB),
            esLocal: esHostLocal(request),
            actualizadoEn: actual.actualizadoEn
          });
        }

        // 4) POST /api/login (cuenta del Técnico o cuenta del Sensei)
        if (pathname === "/api/login" && request.method === "POST") {
          const ip = obtenerIp(request);
          const rl = await revisarRateLimit(ip, env);
          if (rl.bloqueado) {
            return jsonResp(
              { ok: false, error: `Demasiados intentos fallidos. Espera ${rl.esperaSeg} s.` },
              429
            );
          }

          let body;
          try {
            body = await request.json();
          } catch {
            return jsonResp({ ok: false, error: "Solicitud inválida." }, 400);
          }

          const check = await verificarCredenciales(body.usuario, body.password, env, request);
          if (!check.ok) {
            const espera = check.configuracionPendiente ? 0 : await registrarFalloLogin(ip, env);
            const msg = espera ? `${check.motivo} Espera ${espera} s.` : check.motivo;
            return jsonResp({ ok: false, error: msg }, check.configuracionPendiente ? 503 : 401);
          }

          await limpiarFallosLogin(ip, env);
          const token = await crearTokenSesion(check.usuario, check.rol, env);
          return jsonResp(
            {
              ok: true,
              usuario: check.usuario,
              rol: check.rol,
              almacenamiento: cloudinaryConfigurado(env) ? "cloudinary" : "local_temporal",
              d1Conectado: Boolean(env.DB)
            },
            200,
            { "Set-Cookie": construirCookieSesion(token, request) }
          );
        }

        // 5) POST /api/logout
        if (pathname === "/api/logout" && request.method === "POST") {
          return jsonResp({ ok: true }, 200, { "Set-Cookie": construirCookieLogout(request) });
        }

        // === A partir de aquí todas las rutas exigen sesión privada autenticada ===
        const ses = await leerSesion(request, env);
        if (!ses) {
          return jsonResp({ ok: false, error: "Sesión no iniciada o expirada. Vuelve a iniciar sesión." }, 401);
        }

        // 6) PUT /api/contenido (guardar cambios de la página en D1 + respaldo en historial)
        if (pathname === "/api/contenido" && request.method === "PUT") {
          if (!env.DB) {
            return jsonResp({ ok: false, error: "Base de datos D1 no vinculada en Cloudflare." }, 503);
          }

          const textoCrudo = await request.text();
          if (textoCrudo.length > MAX_CONTENIDO_BYTES) {
            return jsonResp({ ok: false, error: "El contenido supera el tamaño permitido." }, 413);
          }

          let body;
          try {
            body = JSON.parse(textoCrudo);
          } catch {
            return jsonResp({ ok: false, error: "JSON inválido." }, 400);
          }

          const datosLimpios = fusionarConDefecto(body.datos || body);
          const errVal = validarEstructuraDatos(datosLimpios);
          if (errVal) return jsonResp({ ok: false, error: errVal }, 400);

          const ahora = new Date().toISOString();
          const nota = String(body.nota || "Edición desde la web").slice(0, 120);
          const jsonStr = JSON.stringify(datosLimpios);

          // Guarda copia de la versión anterior antes de sobrescribir
          const previo = await env.DB.prepare("SELECT json, actualizado_en, actualizado_por FROM contenido WHERE id = 1").first();
          const ops = [];
          if (previo && previo.json !== jsonStr) {
            ops.push(
              env.DB.prepare(
                "INSERT INTO contenido_historial (json, guardado_en, guardado_por, nota) VALUES (?, ?, ?, ?)"
              ).bind(previo.json, previo.actualizado_en, previo.actualizado_por, "Copia automática previa")
            );
          }

          ops.push(
            env.DB.prepare(
              "INSERT INTO contenido (id, json, actualizado_en, actualizado_por) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, actualizado_en = excluded.actualizado_en, actualizado_por = excluded.actualizado_por"
            ).bind(jsonStr, ahora, ses.usuario)
          );

          // Mantiene máximo las últimas 20 versiones en historial
          ops.push(
            env.DB.prepare(
              "DELETE FROM contenido_historial WHERE id NOT IN (SELECT id FROM contenido_historial ORDER BY id DESC LIMIT 20)"
            )
          );

          await env.DB.batch(ops);

          // Si el editor indicó imágenes eliminadas o reemplazadas, las borra de Cloudinary/local
          if (Array.isArray(body.imagenesEliminadas)) {
            for (const pid of body.imagenesEliminadas.slice(0, 20)) {
              await borrarImagenPorPublicId(pid, env);
            }
          }

          return jsonResp({ ok: true, datos: datosLimpios, actualizadoEn: ahora, nota });
        }

        // 7) GET /api/historial (lista respaldos automáticos)
        if (pathname === "/api/historial" && request.method === "GET") {
          if (!env.DB) return jsonResp({ ok: true, historial: [] });
          const res = await env.DB.prepare(
            "SELECT id, guardado_en, guardado_por, nota FROM contenido_historial ORDER BY id DESC LIMIT 15"
          ).all();
          return jsonResp({ ok: true, historial: res.results || [] });
        }

        // 8) POST /api/restaurar (restaura una copia anterior del historial)
        if (pathname === "/api/restaurar" && request.method === "POST") {
          if (!env.DB) return jsonResp({ ok: false, error: "D1 no conectado." }, 503);
          const body = await request.json().catch(() => ({}));
          const id = Number(body.id);
          if (!id) return jsonResp({ ok: false, error: "ID de copia inválido." }, 400);

          const copia = await env.DB.prepare("SELECT json FROM contenido_historial WHERE id = ?").bind(id).first();
          if (!copia) return jsonResp({ ok: false, error: "Copia no encontrada." }, 404);

          const ahora = new Date().toISOString();
          const actual = await env.DB.prepare("SELECT json, actualizado_en, actualizado_por FROM contenido WHERE id = 1").first();
          const ops = [];
          if (actual) {
            ops.push(
              env.DB.prepare(
                "INSERT INTO contenido_historial (json, guardado_en, guardado_por, nota) VALUES (?, ?, ?, ?)"
              ).bind(actual.json, actual.actualizado_en, actual.actualizado_por, "Antes de restaurar")
            );
          }
          ops.push(
            env.DB.prepare(
              "INSERT INTO contenido (id, json, actualizado_en, actualizado_por) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, actualizado_en = excluded.actualizado_en, actualizado_por = excluded.actualizado_por"
            ).bind(copia.json, ahora, ses.usuario)
          );
          await env.DB.batch(ops);

          return jsonResp({ ok: true, datos: fusionarConDefecto(JSON.parse(copia.json)), actualizadoEn: ahora });
        }

        // 9) POST /api/cambiar-clave (actualiza la cuenta del Sensei en D1; la cuenta Técnica sigue intacta en Secrets)
        if (pathname === "/api/cambiar-clave" && request.method === "POST") {
          if (!env.DB) return jsonResp({ ok: false, error: "Falta conectar la base de datos D1 en Cloudflare." }, 503);
          const body = await request.json().catch(() => ({}));
          const actualPass = String(body.passwordActual || "");
          const nuevoUsuario = String(body.nuevoUsuario || (ses.rol === "sensei" ? ses.usuario : "")).trim();
          const nuevaPass = String(body.nuevaPassword || "");

          if (nuevoUsuario.length < 3 || nuevoUsuario.length > 40) {
            return jsonResp({ ok: false, error: "El usuario del Sensei debe tener entre 3 y 40 caracteres." }, 400);
          }
          if (env.TECH_USER && nuevoUsuario.toLowerCase() === String(env.TECH_USER).trim().toLowerCase()) {
            return jsonResp({ ok: false, error: "Ese usuario está reservado para el soporte técnico." }, 400);
          }
          if (nuevaPass.length < 8 || nuevaPass.length > 72) {
            return jsonResp({ ok: false, error: "La nueva contraseña debe tener entre 8 y 72 caracteres." }, 400);
          }

          const check = await verificarCredenciales(ses.usuario, actualPass, env, request);
          if (!check.ok) {
            return jsonResp({ ok: false, error: "Tu contraseña actual no coincide." }, 401);
          }

          const { hash, salt, iter } = await crearHashPassword(nuevaPass);
          const ahora = new Date().toISOString();
          await env.DB.prepare(
            "INSERT INTO admin_credenciales (id, usuario, pass_hash, salt, iter, actualizado_en) VALUES (1, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET usuario = excluded.usuario, pass_hash = excluded.pass_hash, salt = excluded.salt, iter = excluded.iter, actualizado_en = excluded.actualizado_en"
          ).bind(nuevoUsuario, hash, salt, iter, ahora).run();

          // Si entró el sensei, refresca su cookie con el nuevo nombre; si entró el técnico, mantiene su sesión técnica
          const usuarioSesion = ses.rol === "tecnico" ? ses.usuario : nuevoUsuario;
          const nuevoToken = await crearTokenSesion(usuarioSesion, ses.rol, env);
          return jsonResp(
            { ok: true, usuario: usuarioSesion, senseiUsuario: nuevoUsuario, rol: ses.rol },
            200,
            { "Set-Cookie": construirCookieSesion(nuevoToken, request) }
          );
        }

        // 10) POST /api/imagen (sube imagen ya optimizada a Cloudinary o fallback local)
        if (pathname === "/api/imagen" && request.method === "POST") {
          let form;
          try {
            form = await request.formData();
          } catch {
            return jsonResp({ ok: false, error: "Envía la imagen como formulario." }, 400);
          }

          const archivo = form.get("file");
          const carpeta = String(form.get("carpeta") || "galeria");
          if (!archivo || typeof archivo.arrayBuffer !== "function") {
            return jsonResp({ ok: false, error: "No se recibió ninguna imagen." }, 400);
          }

          const mime = archivo.type || "image/webp";
          if (!MIME_PERMITIDOS.has(mime)) {
            return jsonResp({ ok: false, error: "Solo se permiten imágenes WebP, JPG, PNG o AVIF." }, 400);
          }
          if (archivo.size > MAX_IMAGEN_BYTES) {
            return jsonResp({ ok: false, error: "La imagen supera los 4 MB permitidos." }, 413);
          }

          const bytes = new Uint8Array(await archivo.arrayBuffer());
          if (!validarCabeceraImagen(bytes, mime)) {
            return jsonResp({ ok: false, error: "El archivo no parece ser una imagen válida." }, 400);
          }

          // Ruta principal: Cloudinary
          if (cloudinaryConfigurado(env)) {
            const subido = await subirACloudinary(
              new Blob([bytes], { type: mime }),
              archivo.name || "foto.webp",
              carpeta,
              env
            );
            return jsonResp({ ok: true, ...subido });
          }

          // Ruta de prueba local (cuando aún no se pusieron claves de Cloudinary)
          if (!env.DB) {
            return jsonResp({ ok: false, error: "Configura Cloudinary en Cloudflare Secrets para subir imágenes." }, 503);
          }
          if (bytes.length > MAX_LOCAL_D1_IMG_BYTES) {
            return jsonResp(
              { ok: false, error: "En modo temporal sin Cloudinary el máximo por foto es 850 KB. Configura Cloudinary." },
              413
            );
          }

          const id = `${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 8)}`;
          await env.DB.prepare(
            "INSERT INTO imagenes_local (id, mime, data, creado_en) VALUES (?, ?, ?, ?)"
          ).bind(id, mime, bytes, new Date().toISOString()).run();

          return jsonResp({
            ok: true,
            url: `/api/img/${id}`,
            publicId: `local:${id}`,
            bytes: bytes.length,
            proveedor: "local_temporal"
          });
        }

        // 11) POST /api/imagen/borrar
        if (pathname === "/api/imagen/borrar" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          await borrarImagenPorPublicId(body.publicId, env);
          return jsonResp({ ok: true });
        }

        // 12) GET /api/alumnos (protegido: lista alumnos y config de avisos desde D1)
        if (pathname === "/api/alumnos" && request.method === "GET") {
          if (!env.DB) {
            return jsonResp({ ok: true, alumnos: [], cfg: null, d1Conectado: false, actualizadoEn: null });
          }
          const [resAl, filaCfg] = await Promise.all([
            env.DB.prepare("SELECT datos_json FROM alumnos ORDER BY nombre COLLATE NOCASE ASC").all(),
            env.DB.prepare("SELECT json, actualizado_en FROM alumnos_config WHERE id = 1").first()
          ]);
          const alumnos = (resAl.results || [])
            .map((r) => {
              try {
                return JSON.parse(r.datos_json);
              } catch {
                return null;
              }
            })
            .filter(Boolean);
          let cfg = null;
          if (filaCfg) {
            try {
              cfg = JSON.parse(filaCfg.json);
            } catch {}
          }
          return jsonResp({
            ok: true,
            alumnos,
            cfg,
            actualizadoEn: filaCfg ? filaCfg.actualizado_en : null
          });
        }

        // 13) PUT /api/alumnos (protegido: guarda alumnos y config de avisos en D1)
        if (pathname === "/api/alumnos" && request.method === "PUT") {
          if (!env.DB) return jsonResp({ ok: false, error: "D1 no conectado." }, 503);
          const textoCrudo = await request.text();
          if (textoCrudo.length > 2 * 1024 * 1024) {
            return jsonResp({ ok: false, error: "Demasiados datos para guardar de una vez." }, 413);
          }
          let body;
          try {
            body = JSON.parse(textoCrudo);
          } catch {
            return jsonResp({ ok: false, error: "JSON inválido." }, 400);
          }

          const lista = Array.isArray(body.alumnos) ? body.alumnos : null;
          const cfg = body.cfg && typeof body.cfg === "object" ? body.cfg : null;
          const ahora = new Date().toISOString();
          const ops = [];

          if (lista) {
            ops.push(env.DB.prepare("DELETE FROM alumnos"));
            for (const a of lista) {
              if (!a || !a.id || !a.nombre) continue;
              ops.push(
                env.DB.prepare(
                  "INSERT INTO alumnos (id, nombre, datos_json, actualizado_en) VALUES (?, ?, ?, ?)"
                ).bind(String(a.id).slice(0, 64), String(a.nombre).slice(0, 120), JSON.stringify(a), ahora)
              );
            }
          }
          if (cfg) {
            ops.push(
              env.DB.prepare(
                "INSERT INTO alumnos_config (id, json, actualizado_en) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, actualizado_en = excluded.actualizado_en"
              ).bind(JSON.stringify(cfg), ahora)
            );
          }

          if (ops.length) await env.DB.batch(ops);
          return jsonResp({ ok: true, total: lista ? lista.length : undefined, actualizadoEn: ahora });
        }

        // 14) GET /api/buscar-lugar?q=... (protegido: busca ubicación para el mapa del dojo vía OpenStreetMap)
        if (pathname === "/api/buscar-lugar" && request.method === "GET") {
          const q = String(url.searchParams.get("q") || "").trim().slice(0, 120);
          if (q.length < 3) return jsonResp({ ok: false, error: "Escribe al menos 3 letras del lugar." }, 400);
          const apiUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=0&q=${encodeURIComponent(q)}`;
          const r = await fetch(apiUrl, {
            headers: {
              "User-Agent": "KarateDojoTarmaWeb/1.0 (panel-ubicacion)",
              "Accept-Language": "es"
            }
          });
          if (!r.ok) return jsonResp({ ok: false, error: "No se pudo consultar el mapa." }, 502);
          const lista = await r.json();
          const lugares = (Array.isArray(lista) ? lista : []).map((x) => ({
            nombre: String(x.display_name || ""),
            lat: Number(x.lat),
            lon: Number(x.lon)
          }));
          return jsonResp({ ok: true, lugares });
        }

        // 15) POST /api/contenido/plantilla (aplica los datos oficiales del Club Hayashi Tarma y los 5 turnos preservando fotos y productos)
        if (pathname === "/api/contenido/plantilla" && request.method === "POST") {
          if (!env.DB) return jsonResp({ ok: false, error: "D1 no conectado." }, 503);
          const actual = await leerContenidoActual(env);
          const base = structuredClone(DATOS_POR_DEFECTO);
          const combinado = {
            ...actual.datos,
            club: {
              ...base.club,
              logoTexto: actual.datos.club?.logoTexto || base.club.logoTexto,
              logoImg: actual.datos.club?.logoImg || "",
              logoPublicId: actual.datos.club?.logoPublicId || ""
            },
            contacto: { ...base.contacto },
            clases: {
              ...base.clases,
              portadaImg: actual.datos.clases?.portadaImg || "",
              portadaPublicId: actual.datos.clases?.portadaPublicId || ""
            },
            ficha: { ...base.ficha }
          };

          const ahora = new Date().toISOString();
          const previo = await env.DB.prepare("SELECT json, actualizado_en, actualizado_por FROM contenido WHERE id = 1").first();
          const ops = [];
          if (previo) {
            ops.push(
              env.DB.prepare(
                "INSERT INTO contenido_historial (json, guardado_en, guardado_por, nota) VALUES (?, ?, ?, ?)"
              ).bind(previo.json, previo.actualizado_en, previo.actualizado_por, "Antes de aplicar datos Club Hayashi")
            );
          }
          ops.push(
            env.DB.prepare(
              "INSERT INTO contenido (id, json, actualizado_en, actualizado_por) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, actualizado_en = excluded.actualizado_en, actualizado_por = excluded.actualizado_por"
            ).bind(JSON.stringify(combinado), ahora, ses.usuario)
          );
          await env.DB.batch(ops);
          return jsonResp({ ok: true, datos: combinado, actualizadoEn: ahora });
        }

        return jsonResp({ ok: false, error: "Endpoint no encontrado." }, 404);
      } catch (err) {
        return jsonResp({ ok: false, error: err?.message || "Error interno en el servidor." }, 500);
      }
    }

    // Archivos estáticos de la UI
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("Worker activo", { status: 200 });
  }
};
