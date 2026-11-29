/* Worker de Cloudflare: panel de edición /admin.
 *
 * Públicas (las usa la página):
 *   GET  /api/contenido.js        contenido editado, como script
 *   GET  /subidas/<archivo>       imágenes subidas
 *
 * Panel (todas bajo /api/admin/ para poder protegerlas también con Cloudflare Access):
 *   GET  sesion        ¿quién está dentro?
 *   POST login         correo + contraseña
 *   POST logout
 *   POST recuperar     envía enlace de recuperación al correo
 *   POST restablecer   nueva contraseña con el enlace
 *   POST clave         cambiar mi contraseña                 (sesión)
 *   GET  actividad     historial de accesos y cambios        (sesión)
 *   PUT  contenido     guardar                               (sesión)
 *   POST imagen        subir imagen                          (sesión)
 *   POST restaurar     versión anterior / original           (sesión)
 *   POST usuario       ayudar al dueño con su contraseña     (solo diseñador)
 *
 * Configuración (Cloudflare → Settings → Variables and Secrets, todo como "Secret"):
 *   OWNER_EMAIL, ADMIN_PASSWORD   correo y contraseña INICIAL del dueño
 *   DEV_EMAIL,   DEV_PASSWORD     correo y contraseña INICIAL del diseñador
 *   SESSION_SECRET                texto largo al azar (firma las sesiones)
 *   MAIL_FROM                     remitente de los correos (ej. panel@tudominio.com), opcional
 * Bindings (wrangler.jsonc): MEDIA (R2) y, opcional, EMAIL (send_email).
 */
import { EmailMessage } from "cloudflare:email";

const ENC = new TextEncoder();
const SESION_SEG = 8 * 3600;
const MAX_JSON = 200_000;
const MAX_IMG = 8 * 1024 * 1024;
const MIN_CLAVE = 10;
const COOKIE = "kt_admin";
const KEY_CONTENIDO = "contenido.json";
const KEY_ANTERIOR = "contenido.anterior.json";
const KEY_REGISTRO = "registro.json";
const ROLES = {
  dueno: { nombre: "Dueño", email: "OWNER_EMAIL", clave: "ADMIN_PASSWORD" },
  disenador: { nombre: "Diseñador", email: "DEV_EMAIL", clave: "DEV_PASSWORD" },
};
const MIN = 60 * 1000;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname, m = req.method;
    try {
      if (p === "/api/contenido.js" && m === "GET") return await contenidoJS(env);
      if (p.startsWith("/subidas/") && m === "GET") return await verImagen(env, p.slice(9));
      if (p.startsWith("/api/admin/")) return await admin(req, env, url, p.slice(11), m);
      if (p.startsWith("/api/")) return json({ error: "No existe" }, 404);
    } catch (e) {
      return json({ error: "Error interno. Intenta otra vez." }, 500);
    }
    return env.ASSETS.fetch(req);
  },
};

async function admin(req, env, url, ruta, m) {
  if (!configurado(env)) return json({ error: "El panel aún no está configurado (faltan correos o contraseñas en Cloudflare)." }, 503);
  // Escrituras: solo desde este mismo sitio y con la cabecera del panel
  if (m !== "GET") {
    const origen = req.headers.get("origin");
    if (origen && origen !== url.origin) return json({ error: "Origen no permitido" }, 403);
    if (req.headers.get("x-admin") !== "1") return json({ error: "Solicitud no válida" }, 400);
  }
  const R = (r, metodo) => ruta === r && m === metodo;
  if (R("login", "POST")) return login(req, env);
  if (R("logout", "POST")) return json({ ok: true }, 200, { "set-cookie": cookie("", 0) });
  if (R("recuperar", "POST")) return recuperar(req, env, url);
  if (R("restablecer", "POST")) return restablecer(req, env);

  const ses = await sesion(req, env);
  if (R("sesion", "GET")) return json(ses ? { ok: true, rol: ses.rol, nombre: ROLES[ses.rol].nombre, email: emailDe(env, ses.rol), temporal: ses.temporal, correo: correoActivo(env) } : { ok: false });
  if (!ses) return json({ error: "Tu sesión terminó. Entra otra vez." }, 401);
  if (R("clave", "POST")) return cambiarClave(req, env, ses);
  if (ses.temporal) return json({ error: "Primero cambia tu contraseña temporal." }, 403);
  if (R("actividad", "GET")) return json({ ok: true, registro: await leerJSON(env, KEY_REGISTRO, []) });
  if (R("contenido", "PUT")) return guardar(req, env, ses);
  if (R("imagen", "POST")) return subirImagen(req, env);
  if (R("restaurar", "POST")) return restaurar(req, env, ses);
  if (R("usuario", "POST")) return ses.rol === "disenador" ? ayudarDueno(req, env, url) : json({ error: "No permitido." }, 403);
  return json({ error: "No existe" }, 404);
}

/* ---------- utilidades ---------- */
function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...extra },
  });
}
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const azar = (n = 32) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const leerCuerpo = async (req) => { try { return await req.json(); } catch { return {}; } };
async function leerJSON(env, key, def) { const o = await env.MEDIA.get(key); return o ? o.json() : def; }
const ponerJSON = (env, key, v) => env.MEDIA.put(key, JSON.stringify(v), { httpMetadata: { contentType: "application/json" } });

const configurado = (env) => Object.keys(ROLES).some((r) => emailDe(env, r) && env[ROLES[r].clave]) && env.MEDIA;
const correoActivo = (env) => !!(env.EMAIL && env.MAIL_FROM);
const emailDe = (env, rol) => String(env[ROLES[rol].email] || "").trim().toLowerCase();
const rolPorEmail = (env, email) => {
  email = String(email || "").trim().toLowerCase();
  return email ? Object.keys(ROLES).find((r) => emailDe(env, r) === email) || null : null;
};
const secreto = (env) => env.SESSION_SECRET || `kt|${env.ADMIN_PASSWORD || ""}|${env.DEV_PASSWORD || ""}`;

async function hmac(env, texto) {
  const k = await crypto.subtle.importKey("raw", ENC.encode(secreto(env)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", k, ENC.encode(texto)));
}
function iguales(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function pbkdf2(clave, sal) {
  const k = await crypto.subtle.importKey("raw", ENC.encode(clave), "PBKDF2", false, ["deriveBits"]);
  return b64u(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: ENC.encode(sal), iterations: 100000 }, k, 256));
}
const sha = async (t) => b64u(await crypto.subtle.digest("SHA-256", ENC.encode(t)));
const cookie = (v, seg) => `${COOKIE}=${v}; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${seg}`;
const lugar = (req) => [req.cf?.city, req.cf?.country].filter(Boolean).join(", ") || "lugar desconocido";

/* ---------- usuarios ---------- */
// Si el usuario aún no tiene contraseña propia en R2, vale la inicial (secreto de Cloudflare) y queda "temporal".
const leerUsuario = (env, rol) => leerJSON(env, `usuarios/${rol}.json`, null);
async function verificar(env, rol, clave) {
  const u = await leerUsuario(env, rol);
  if (u) return iguales(await pbkdf2(clave, u.sal), u.hash) ? { ok: true, temporal: !!u.temporal, v: u.v } : { ok: false };
  const inicial = env[ROLES[rol].clave];
  if (!inicial) return { ok: false };
  return iguales(await hmac(env, "pw|" + clave), await hmac(env, "pw|" + inicial)) ? { ok: true, temporal: true, v: 0 } : { ok: false };
}
async function ponerClave(env, rol, clave, temporal) {
  const previo = await leerUsuario(env, rol);
  const sal = azar(16);
  const u = { hash: await pbkdf2(clave, sal), sal, v: (previo?.v || 0) + 1, temporal, cambiado: new Date().toISOString() };
  await ponerJSON(env, `usuarios/${rol}.json`, u);
  return u;
}
async function emitirSesion(env, rol, v) {
  const exp = Math.floor(Date.now() / 1000) + SESION_SEG;
  return cookie(`${rol}.${exp}.${v}.${await hmac(env, `sesion|${rol}|${exp}|${v}`)}`, SESION_SEG);
}
async function sesion(req, env) {
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return null;
  const [rol, exp, v, firma] = m[1].split(".");
  if (!ROLES[rol] || !emailDe(env, rol) || !(Number(exp) > Date.now() / 1000) || !firma) return null;
  if (!iguales(firma, await hmac(env, `sesion|${rol}|${exp}|${v}`))) return null;
  const u = await leerUsuario(env, rol);
  if (String(u?.v || 0) !== v) return null; // la contraseña cambió: sesiones viejas fuera
  return { rol, temporal: u ? !!u.temporal : true };
}
const claveValida = (c) => typeof c === "string" && c.length >= MIN_CLAVE && c.length <= 200;

/* ---------- límites de intentos (guardados en R2) ---------- */
async function contador(env, nombre, ventana) {
  const key = "limites/" + (await hmac(env, nombre)).slice(0, 32);
  let r = await leerJSON(env, key, null);
  if (!r || Date.now() - r.t > ventana) r = { n: 0, t: Date.now() };
  return { n: r.n, sumar: () => ponerJSON(env, key, { n: r.n + 1, t: r.t }), borrar: () => env.MEDIA.delete(key) };
}

/* ---------- registro de actividad ---------- */
async function registrar(env, rol, accion, req) {
  const lista = await leerJSON(env, KEY_REGISTRO, []);
  lista.unshift({ t: new Date().toISOString(), quien: rol ? ROLES[rol].nombre : "Desconocido", accion, desde: req ? lugar(req) : "" });
  await ponerJSON(env, KEY_REGISTRO, lista.slice(0, 80));
}

/* ---------- correo (Cloudflare Email Routing) ---------- */
async function enviarCorreo(env, para, asunto, texto) {
  if (!correoActivo(env) || !para) return false;
  const b64 = (s) => btoa(String.fromCharCode(...ENC.encode(s)));
  const dominio = env.MAIL_FROM.split("@")[1] || "localhost";
  const raw = [
    `From: Panel de la página <${env.MAIL_FROM}>`, `To: <${para}>`, `Subject: =?UTF-8?B?${b64(asunto)}?=`,
    `Message-ID: <${crypto.randomUUID()}@${dominio}>`, `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "",
    b64(texto).replace(/.{76}/g, "$&\r\n"),
  ].join("\r\n");
  try { await env.EMAIL.send(new EmailMessage(env.MAIL_FROM, para, raw)); return true; } catch { return false; }
}
const avisoCambio = (env, rol, req, como) => enviarCorreo(env, emailDe(env, rol), "Tu contraseña del panel cambió",
  `Hola,\n\nLa contraseña de tu cuenta del panel (${ROLES[rol].nombre}) se cambió ${como}.\nFecha: ${new Date().toLocaleString("es-PE", { timeZone: "America/Lima" })}\nDesde: ${lugar(req)}\n\nSi no fuiste tú, avisa de inmediato al diseñador de la página.`);

/* ---------- login ---------- */
async function login(req, env) {
  const ip = req.headers.get("cf-connecting-ip") || "local";
  const { email, password } = await leerCuerpo(req);
  const rol = rolPorEmail(env, email);
  const porIp = await contador(env, "login-ip|" + ip, 15 * MIN);
  const porCuenta = await contador(env, "login-cuenta|" + (rol || "x"), 15 * MIN);
  if (porIp.n >= 5 || (rol && porCuenta.n >= 8)) return json({ error: "Demasiados intentos. Espera 15 minutos." }, 429);

  const r = rol ? await verificar(env, rol, String(password ?? "")) : (await hmac(env, "pw|x"), { ok: false });
  if (!r.ok) {
    await porIp.sumar();
    if (rol) { await porCuenta.sumar(); await registrar(env, rol, "Intento de entrada con contraseña incorrecta", req); }
    return json({ error: "Correo o contraseña incorrectos." }, 401);
  }
  await porIp.borrar(); await porCuenta.borrar();
  await registrar(env, rol, "Entró al panel", req);
  return json({ ok: true, temporal: r.temporal }, 200, { "set-cookie": await emitirSesion(env, rol, r.v) });
}

async function cambiarClave(req, env, ses) {
  const { actual, nueva } = await leerCuerpo(req);
  if (!claveValida(nueva)) return json({ error: `La nueva contraseña debe tener al menos ${MIN_CLAVE} caracteres.` }, 400);
  if (actual === nueva) return json({ error: "La nueva contraseña debe ser distinta a la actual." }, 400);
  const lim = await contador(env, "clave|" + ses.rol, 15 * MIN);
  if (lim.n >= 5) return json({ error: "Demasiados intentos. Espera 15 minutos." }, 429);
  if (!(await verificar(env, ses.rol, String(actual ?? ""))).ok) { await lim.sumar(); return json({ error: "La contraseña actual no es correcta." }, 400); }
  const u = await ponerClave(env, ses.rol, nueva, false);
  await registrar(env, ses.rol, "Cambió su contraseña", req);
  await avisoCambio(env, ses.rol, req, "desde el panel");
  return json({ ok: true }, 200, { "set-cookie": await emitirSesion(env, ses.rol, u.v) });
}

/* ---------- recuperación ---------- */
async function crearEnlace(env, rol, url) {
  const token = azar(32);
  await ponerJSON(env, "recuperar/" + (await sha(token)), { rol, exp: Date.now() + 30 * MIN });
  const enlace = `${url.origin}/admin#recuperar=${token}`;
  return enviarCorreo(env, emailDe(env, rol), "Recupera tu contraseña del panel",
    `Hola,\n\nAlguien pidió cambiar la contraseña del panel de la página.\nSi fuiste tú, abre este enlace (vale 30 minutos y sirve una sola vez):\n\n${enlace}\n\nSi no fuiste tú, ignora este correo: tu contraseña no ha cambiado.`);
}
async function recuperar(req, env, url) {
  if (!correoActivo(env)) return json({ error: "La recuperación por correo no está activada. Pide ayuda al diseñador de la página." }, 503);
  const ip = req.headers.get("cf-connecting-ip") || "local";
  const { email } = await leerCuerpo(req);
  const rol = rolPorEmail(env, email);
  const porIp = await contador(env, "recuperar-ip|" + ip, 60 * MIN);
  if (porIp.n >= 3) return json({ error: "Ya pediste varios enlaces. Espera una hora o revisa tu correo (también la carpeta de spam)." }, 429);
  await porIp.sumar();
  if (rol) {
    const porCuenta = await contador(env, "recuperar-cuenta|" + rol, 60 * MIN);
    if (porCuenta.n < 3) { await porCuenta.sumar(); await crearEnlace(env, rol, url); await registrar(env, rol, "Pidió un enlace de recuperación", req); }
  }
  // Misma respuesta exista o no el correo: así nadie puede averiguar qué correos tienen cuenta.
  return json({ ok: true, mensaje: "Si el correo tiene cuenta, en unos minutos te llegará un enlace. Revisa también la carpeta de spam." });
}
async function restablecer(req, env) {
  const { token, nueva } = await leerCuerpo(req);
  if (!claveValida(nueva)) return json({ error: `La nueva contraseña debe tener al menos ${MIN_CLAVE} caracteres.` }, 400);
  if (typeof token !== "string" || token.length < 20) return json({ error: "Enlace no válido." }, 400);
  const key = "recuperar/" + (await sha(token));
  const r = await leerJSON(env, key, null);
  if (!r || r.exp < Date.now() || !ROLES[r.rol]) return json({ error: "El enlace venció o ya se usó. Pide uno nuevo." }, 400);
  await env.MEDIA.delete(key);
  await ponerClave(env, r.rol, nueva, false);
  await registrar(env, r.rol, "Cambió su contraseña con el enlace de recuperación", req);
  await avisoCambio(env, r.rol, req, "con un enlace de recuperación");
  return json({ ok: true });
}
async function ayudarDueno(req, env, url) {
  const { accion } = await leerCuerpo(req);
  if (!emailDe(env, "dueno")) return json({ error: "El dueño no tiene correo configurado." }, 400);
  if (accion === "enlace") {
    if (!(await crearEnlace(env, "dueno", url))) return json({ error: "No se pudo enviar el correo (¿está activada la recuperación por correo?)." }, 503);
    await registrar(env, "disenador", "Envió un enlace de recuperación al dueño", req);
    return json({ ok: true });
  }
  if (accion === "temporal") {
    const abc = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const clave = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => abc[b % abc.length]).join("");
    await ponerClave(env, "dueno", clave, true);
    await registrar(env, "disenador", "Creó una contraseña temporal para el dueño", req);
    return json({ ok: true, clave });
  }
  return json({ error: "Opción no válida." }, 400);
}

/* ---------- contenido ---------- */
async function contenidoJS(env) {
  const o = await env.MEDIA.get(KEY_CONTENIDO);
  return new Response(`window.CONTENIDO=${o ? await o.text() : "null"};`, {
    headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "public, max-age=15", "x-content-type-options": "nosniff" },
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
    precio: num(b.clases.precio), nota: s(b.clases.nota, 300),
    incluye: lista(b.clases.incluye, 12).map((x) => s(x, 120)).filter(Boolean),
  };
  if (b.contacto) {
    const c = b.contacto;
    let w = String(c.whatsapp ?? "").replace(/\D/g, "");
    if (/^9\d{8}$/.test(w)) w = "51" + w; // celular peruano sin código de país
    const tel = (v) => s(v, 30).replace(/[^\d+\s()-]/g, "");
    out.contacto = { whatsapp: /^\d{8,15}$/.test(w) ? w : "", telefono: tel(c.telefono), yape: tel(c.yape), direccion: s(c.direccion, 160) };
    const lat = Number(c.mapa?.lat), lon = Number(c.mapa?.lon);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon)) out.contacto.mapa = { lat, lon };
  }
  if (b.mensajes) out.mensajes = {
    general: s(b.mensajes.general, 300), matricula: s(b.mensajes.matricula, 200),
    pedido: s(b.mensajes.pedido, 200), pedidoCierre: s(b.mensajes.pedidoCierre, 200),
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
          icono: ICONOS.includes(p.icono) ? p.icono : "gi", opcion: s(p.opcion, 20) || "Talla",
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

async function guardar(req, env, ses) {
  const txt = await req.text();
  if (txt.length > MAX_JSON) return json({ error: "Demasiado contenido." }, 413);
  let body;
  try { body = JSON.parse(txt); } catch { return json({ error: "Datos no válidos." }, 400); }
  if (!body || typeof body !== "object") return json({ error: "Datos no válidos." }, 400);
  const limpio = limpiar(body);
  if (body.contacto?.whatsapp && !limpio.contacto?.whatsapp) return json({ error: "El número de WhatsApp no es válido. Escribe los 9 dígitos del celular." }, 400);
  const actual = await env.MEDIA.get(KEY_CONTENIDO);
  if (actual) await env.MEDIA.put(KEY_ANTERIOR, await actual.text(), { httpMetadata: { contentType: "application/json" } });
  await ponerJSON(env, KEY_CONTENIDO, limpio);
  await registrar(env, ses.rol, "Guardó cambios en la página", req);
  return json({ ok: true });
}

async function restaurar(req, env, ses) {
  const { a } = await leerCuerpo(req);
  const actual = await env.MEDIA.get(KEY_CONTENIDO);
  const actualTxt = actual ? await actual.text() : null;
  if (a === "original") {
    if (actualTxt) await env.MEDIA.put(KEY_ANTERIOR, actualTxt);
    await env.MEDIA.delete(KEY_CONTENIDO);
    await registrar(env, ses.rol, "Borró los cambios (página como se entregó)", req);
    return json({ ok: true });
  }
  if (a === "anterior") {
    const prev = await env.MEDIA.get(KEY_ANTERIOR);
    if (!prev) return json({ error: "No hay una versión anterior guardada." }, 404);
    const txt = await prev.text();
    if (actualTxt) await env.MEDIA.put(KEY_ANTERIOR, actualTxt);
    await env.MEDIA.put(KEY_CONTENIDO, txt, { httpMetadata: { contentType: "application/json" } });
    await registrar(env, ses.rol, "Volvió a la versión anterior", req);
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
  if (Number(req.headers.get("content-length") || 0) > MAX_IMG) return json({ error: "La imagen pesa demasiado (máximo 8 MB)." }, 413);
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
