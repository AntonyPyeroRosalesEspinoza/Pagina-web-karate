/* Worker de Cloudflare: panel de edición para el dueño de la tienda.
 *
 * Rutas (todo lo demás lo sirve la carpeta estática de la página):
 *   GET  /api/contenido.js   contenido editado, como script (público)
 *   GET  /subidas/<archivo>  imágenes subidas (público)
 *   GET  /api/sesion         ¿hay sesión iniciada?
 *   POST /api/login          entra con contraseña
 *   POST /api/logout         sale
 *   PUT  /api/contenido      guarda textos, torneos y tienda   (requiere sesión)
 *   POST /api/imagen         sube una imagen                   (requiere sesión)
 *   POST /api/restaurar      vuelve a la versión anterior / original (requiere sesión)
 *
 * Variables que se configuran en Cloudflare (ver ADMIN-SETUP.md):
 *   ADMIN_PASSWORD  contraseña del panel (secreto)
 *   SESSION_SECRET  texto largo al azar para firmar sesiones (secreto, opcional)
 *   MEDIA           bucket R2 donde se guardan contenido e imágenes
 */

const ENC = new TextEncoder();
const SESION_SEG = 12 * 3600;
const MAX_JSON = 200_000;
const MAX_IMG = 8 * 1024 * 1024;
const COOKIE = "kt_admin";
const KEY_CONTENIDO = "contenido.json";
const KEY_ANTERIOR = "contenido.anterior.json";

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p === "/api/contenido.js" && req.method === "GET") return await contenidoJS(env);
      if (p.startsWith("/subidas/") && req.method === "GET") return await verImagen(env, p.slice(9));
      if (p === "/api/sesion" && req.method === "GET") return json({ ok: await haySesion(req, env) });
      if (p === "/api/login" && req.method === "POST") return await login(req, env, url);
      if (p === "/api/logout" && req.method === "POST") return json({ ok: true }, 200, { "set-cookie": cookie("", 0) });

      if (p === "/api/contenido" && req.method === "PUT") return await protegido(req, env, url, guardar);
      if (p === "/api/imagen" && req.method === "POST") return await protegido(req, env, url, subirImagen);
      if (p === "/api/restaurar" && req.method === "POST") return await protegido(req, env, url, restaurar);

      if (p.startsWith("/api/")) return json({ error: "No existe" }, 404);
    } catch (e) {
      return json({ error: "Error interno" }, 500);
    }
    return env.ASSETS.fetch(req);
  },
};

/* ---------- utilidades ---------- */
function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function hmac(env, texto) {
  const clave = await crypto.subtle.importKey("raw", ENC.encode(env.SESSION_SECRET || "kt|" + env.ADMIN_PASSWORD),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", clave, ENC.encode(texto)));
}
function iguales(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
const cookie = (valor, seg) => `${COOKIE}=${valor}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${seg}`;

async function haySesion(req, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return false;
  const [exp, firma] = m[1].split(".");
  if (!exp || !firma || !(Number(exp) > Date.now() / 1000)) return false;
  return iguales(firma, await hmac(env, "sesion|" + exp));
}

/* Solo con sesión, desde nuestro propio sitio y con la cabecera X-Admin */
async function protegido(req, env, url, fn) {
  const origen = req.headers.get("origin");
  if (origen && new URL(origen).host !== url.host) return json({ error: "Origen no permitido" }, 403);
  if (req.headers.get("x-admin") !== "1") return json({ error: "Solicitud no válida" }, 400);
  if (!(await haySesion(req, env))) return json({ error: "Sesión vencida. Entra otra vez." }, 401);
  return fn(req, env);
}

/* ---------- login con límite de intentos ---------- */
async function login(req, env, url) {
  if (!env.ADMIN_PASSWORD) return json({ error: "El panel aún no está configurado (falta ADMIN_PASSWORD)." }, 503);
  const origen = req.headers.get("origin");
  if (origen && new URL(origen).host !== url.host) return json({ error: "Origen no permitido" }, 403);

  const ip = req.headers.get("cf-connecting-ip") || "local";
  const llave = "intentos/" + (await hmac(env, "ip|" + ip)).slice(0, 24);
  const previo = await env.MEDIA.get(llave);
  let reg = previo ? await previo.json() : { n: 0, t: 0 };
  const ahora = Date.now();
  if (ahora - reg.t > 15 * 60 * 1000) reg = { n: 0, t: ahora };
  if (reg.n >= 5) return json({ error: "Demasiados intentos. Espera 15 minutos." }, 429);

  let clave = "";
  try { clave = String((await req.json()).password ?? ""); } catch { /* vacío */ }
  const ok = iguales(await hmac(env, "pw|" + clave), await hmac(env, "pw|" + env.ADMIN_PASSWORD));
  if (!ok) {
    await env.MEDIA.put(llave, JSON.stringify({ n: reg.n + 1, t: reg.t || ahora }));
    return json({ error: "Contraseña incorrecta" }, 401);
  }
  if (previo) await env.MEDIA.delete(llave);
  const exp = String(Math.floor(ahora / 1000) + SESION_SEG);
  const token = exp + "." + (await hmac(env, "sesion|" + exp));
  return json({ ok: true }, 200, { "set-cookie": cookie(token, SESION_SEG) });
}

/* ---------- contenido ---------- */
async function contenidoJS(env) {
  const o = await env.MEDIA.get(KEY_CONTENIDO);
  const txt = o ? await o.text() : "null";
  return new Response(`window.CONTENIDO=${txt};`, {
    headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "public, max-age=15" },
  });
}

const s = (v, n = 300) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n < 100000 ? Math.round(n * 100) / 100 : 0; };
const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : "");
const ruta = (v) => { v = String(v ?? ""); return /^(img\/[\w\-./]+|\/subidas\/[\w\-.]+)$/.test(v) && !v.includes("..") ? v : ""; };
const lista = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const ICONOS = ["gi", "belt", "glove", "shin", "chest", "mouth"];

function limpiar(b) {
  const out = {};
  if (b.club) out.club = { nombre: s(b.club.nombre, 60), lema: s(b.club.lema, 120), ciudad: s(b.club.ciudad, 80) };
  if (b.clases) out.clases = {
    precio: num(b.clases.precio),
    nota: s(b.clases.nota, 300),
    incluye: lista(b.clases.incluye, 12).map((x) => s(x, 120)).filter(Boolean),
  };
  if (b.tienda) {
    const usados = new Set();
    out.tienda = {
      nota: s(b.tienda.nota, 300),
      productos: lista(b.tienda.productos, 60).map((p, i) => {
        let id = s(p.id || p.nombre, 40).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "producto";
        while (usados.has(id)) id += "-" + (i + 1);
        usados.add(id);
        const variantes = lista(p.variantes, 20).map((v) => [s(v?.[0], 20), num(v?.[1])]).filter((v) => v[0]);
        const prod = {
          id, nombre: s(p.nombre, 80) || "Producto", desc: s(p.desc, 240),
          icono: ICONOS.includes(p.icono) ? p.icono : "gi",
          opcion: s(p.opcion, 20) || "Talla",
          variantes: variantes.length ? variantes : [["Único", 0]],
        };
        const badge = s(p.badge, 24); if (badge) prod.badge = badge;
        const img = ruta(p.img); if (img) prod.img = img;
        const colores = lista(p.colores, 8).map((c) => s(c, 20)).filter(Boolean); if (colores.length) prod.colores = colores;
        return prod;
      }),
    };
  }
  if (b.torneos) out.torneos = lista(b.torneos, 40).map((t) => ({
    fecha: fecha(t.fecha), nombre: s(t.nombre, 100), lugar: s(t.lugar, 120), categoria: s(t.categoria, 100),
    detalle: s(t.detalle, 300), img: ruta(t.img),
  })).filter((t) => t.fecha && t.nombre);
  if (b.resultados) out.resultados = lista(b.resultados, 40).map((r) => ({
    fecha: fecha(r.fecha), nombre: s(r.nombre, 100), resultado: s(r.resultado, 120),
  })).filter((r) => r.fecha && r.nombre);
  if (b.galeria) out.galeria = lista(b.galeria, 40).map((g) => ({ src: ruta(g.src), titulo: s(g.titulo, 80) }));
  return out;
}

async function guardar(req, env) {
  const txt = await req.text();
  if (txt.length > MAX_JSON) return json({ error: "Demasiado contenido." }, 413);
  let body;
  try { body = JSON.parse(txt); } catch { return json({ error: "Datos no válidos." }, 400); }
  if (!body || typeof body !== "object") return json({ error: "Datos no válidos." }, 400);
  const limpio = limpiar(body);
  const actual = await env.MEDIA.get(KEY_CONTENIDO);
  if (actual) await env.MEDIA.put(KEY_ANTERIOR, await actual.text(), { httpMetadata: { contentType: "application/json" } });
  await env.MEDIA.put(KEY_CONTENIDO, JSON.stringify(limpio), { httpMetadata: { contentType: "application/json" } });
  return json({ ok: true });
}

async function restaurar(req, env) {
  let a = "";
  try { a = (await req.json()).a; } catch { /* nada */ }
  if (a === "original") {
    const actual = await env.MEDIA.get(KEY_CONTENIDO);
    if (actual) await env.MEDIA.put(KEY_ANTERIOR, await actual.text());
    await env.MEDIA.delete(KEY_CONTENIDO);
    return json({ ok: true });
  }
  if (a === "anterior") {
    const prev = await env.MEDIA.get(KEY_ANTERIOR);
    if (!prev) return json({ error: "No hay una versión anterior guardada." }, 404);
    const actual = await env.MEDIA.get(KEY_CONTENIDO);
    const txt = await prev.text();
    if (actual) await env.MEDIA.put(KEY_ANTERIOR, await actual.text());
    await env.MEDIA.put(KEY_CONTENIDO, txt, { httpMetadata: { contentType: "application/json" } });
    return json({ ok: true });
  }
  return json({ error: "Opción no válida." }, 400);
}

/* ---------- imágenes ---------- */
function tipoReal(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ["image/jpeg", "jpg"];
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ["image/png", "png"];
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return ["image/webp", "webp"];
  return null;
}

async function subirImagen(req, env) {
  const largo = Number(req.headers.get("content-length") || 0);
  if (largo > MAX_IMG) return json({ error: "La imagen pesa demasiado (máximo 8 MB)." }, 413);
  const datos = await req.arrayBuffer();
  if (datos.byteLength === 0 || datos.byteLength > MAX_IMG) return json({ error: "Imagen no válida o demasiado pesada." }, 413);
  const cab = new Uint8Array(12); cab.set(new Uint8Array(datos.slice(0, 12)));
  const tipo = tipoReal(cab);
  if (!tipo) return json({ error: "Solo se aceptan imágenes JPG, PNG o WebP." }, 415);
  const nombre = `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}.${tipo[1]}`;
  await env.MEDIA.put("subidas/" + nombre, datos, { httpMetadata: { contentType: tipo[0] } });
  return json({ ok: true, url: "/subidas/" + nombre });
}

async function verImagen(env, nombre) {
  if (!/^[\w\-]+\.(jpg|png|webp)$/.test(nombre)) return new Response("No encontrado", { status: 404 });
  const o = await env.MEDIA.get("subidas/" + nombre);
  if (!o) return new Response("No encontrado", { status: 404 });
  return new Response(o.body, {
    headers: {
      "content-type": o.httpMetadata?.contentType || "application/octet-stream",
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}
