/* Autenticación privada del Panel de Karate (2 cuentas independientes):
   1) Cuenta del Técnico (soporte/desarrollador): TECH_USER + TECH_PASS (o TECH_PASS_HASH)
      Siempre se valida contra los Secrets de Cloudflare para que nunca pierdas acceso.
   2) Cuenta del Sensei (cliente): ADMIN_USER + ADMIN_PASS (o ADMIN_PASS_HASH) como clave inicial,
      y si el cliente (o el técnico) actualiza su contraseña desde el panel, se guarda en D1.

   Usa Web Crypto API (PBKDF2-SHA256 100 000 iteraciones + HMAC-SHA256) sin dependencias externas. */

const enc = new TextEncoder();
const dec = new TextDecoder();
const COOKIE_NAME = "kt_admin_ses";
const SESSION_TTL_SEC = 60 * 60 * 12; // 12 horas
const PBKDF2_ITER = 100000;

function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function fromBase64(str) {
  return Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
}

function toBase64Url(bytes) {
  return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(str) {
  const pad = "=".repeat((4 - (str.length % 4)) % 4);
  return fromBase64(str.replace(/-/g, "+").replace(/_/g, "/") + pad);
}

function timingSafeEqual(aBytes, bBytes) {
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) diff |= aBytes[i] ^ bBytes[i];
  return diff === 0;
}

export async function crearHashPassword(password, saltBytes = null, iter = PBKDF2_ITER) {
  const salt = saltBytes || crypto.getRandomValues(new Uint8Array(16));
  const baseKey = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" },
    baseKey,
    256
  );
  return {
    hash: toBase64(new Uint8Array(bits)),
    salt: toBase64(salt),
    iter
  };
}

async function verificarHashPBKDF2(password, hashB64, saltB64, iter) {
  const safeIter = Math.min(PBKDF2_ITER, Math.max(10000, Number(iter) || PBKDF2_ITER));
  const { hash } = await crearHashPassword(password, fromBase64(saltB64), safeIter);
  return timingSafeEqual(enc.encode(hash), enc.encode(hashB64));
}

async function validarContraSecret(password, envPass, envHash) {
  if (envHash && envHash.startsWith("pbkdf2$")) {
    const [, it, salt, hash] = envHash.split("$");
    if (salt && hash) return verificarHashPBKDF2(password, hash, salt, Number(it));
  }
  if (envPass) {
    return timingSafeEqual(enc.encode(password), enc.encode(envPass));
  }
  return false;
}

async function obtenerClaveSesion(env) {
  const base =
    env.SESSION_SECRET ||
    env.TECH_PASS_HASH ||
    env.TECH_PASS ||
    env.ADMIN_PASS_HASH ||
    env.ADMIN_PASS ||
    "kt-dev-local-only-secret";
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(`kt-ses-v1:${base}`));
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function crearTokenSesion(usuario, rol, env) {
  const now = Math.floor(Date.now() / 1000);
  const payload = { u: usuario, r: rol || "sensei", iat: now, exp: now + SESSION_TTL_SEC };
  const payloadB64 = toBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await obtenerClaveSesion(env);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payloadB64));
  return `${payloadB64}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function leerSesion(request, env) {
  const cookieHeader = request.headers.get("Cookie") || "";
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
  if (!match) return null;

  const parts = match[1].split(".");
  if (parts.length !== 2) return null;

  try {
    const [payloadB64, sigB64] = parts;
    const key = await obtenerClaveSesion(env);
    const sigBytes = fromBase64Url(sigB64);
    const ok = await crypto.subtle.verify("HMAC", key, sigBytes, enc.encode(payloadB64));
    if (!ok) return null;

    const payload = JSON.parse(dec.decode(fromBase64Url(payloadB64)));
    const now = Math.floor(Date.now() / 1000);
    if (!payload.u || !payload.exp || payload.exp < now) return null;

    return { usuario: String(payload.u), rol: payload.r === "tecnico" ? "tecnico" : "sensei", exp: payload.exp };
  } catch {
    return null;
  }
}

export function construirCookieSesion(token, request) {
  const isHttps = new URL(request.url).protocol === "https:";
  const secure = isHttps ? "; Secure" : "";
  return `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_SEC}${secure}`;
}

export function construirCookieLogout(request) {
  const isHttps = new URL(request.url).protocol === "https:";
  const secure = isHttps ? "; Secure" : "";
  return `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
}

export function esHostLocal(request) {
  const h = new URL(request.url).hostname;
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
}

/** Verifica credenciales contra:
    1) Cuenta del Técnico (TECH_USER / TECH_PASS en Secrets — siempre disponible)
    2) Cuenta del Sensei en D1 (si ya cambió su contraseña desde el panel)
    3) Cuenta inicial del Sensei (ADMIN_USER / ADMIN_PASS en Secrets)
    4) Cuentas de prueba solo en localhost si no hay Secrets configurados */
export async function verificarCredenciales(usuarioIngresado, passwordIngresada, env, request) {
  const userNorm = String(usuarioIngresado || "").trim().toLowerCase();
  const pass = String(passwordIngresada || "").trim();
  if (!userNorm || !pass) return { ok: false, motivo: "Completa usuario y contraseña." };

  // 1) Cuenta del Técnico (Cloudflare Secrets: TECH_USER + TECH_PASS / TECH_PASS_HASH)
  const techUser = String(env.TECH_USER || "").trim();
  const techPass = String(env.TECH_PASS || "").trim();
  const techHash = String(env.TECH_PASS_HASH || "").trim();
  const hayTech = Boolean(techUser && (techPass || techHash));

  if (hayTech && timingSafeEqual(enc.encode(userNorm), enc.encode(techUser.toLowerCase()))) {
    const passOk = await validarContraSecret(pass, techPass, techHash);
    if (passOk) return { ok: true, usuario: techUser, rol: "tecnico", origen: "secrets_tech" };
    return { ok: false, motivo: "Usuario o contraseña incorrectos." };
  }

  // En pruebas locales sin .dev.vars, permite siempre la cuenta técnica local
  if (!hayTech && esHostLocal(request) && timingSafeEqual(enc.encode(userNorm), enc.encode("tecnico"))) {
    if (timingSafeEqual(enc.encode(pass), enc.encode("soporte2026"))) {
      return { ok: true, usuario: "tecnico", rol: "tecnico", origen: "dev_local" };
    }
    return { ok: false, motivo: "Usuario o contraseña incorrectos." };
  }

  // 2) Cuenta del Sensei guardada en D1 (si el sensei o el técnico la actualizó desde el panel)
  let haySenseiD1 = false;
  if (env.DB) {
    const fila = await env.DB.prepare(
      "SELECT usuario, pass_hash, salt, iter FROM admin_credenciales WHERE id = 1"
    ).first();
    if (fila) {
      haySenseiD1 = true;
      const userOk = timingSafeEqual(enc.encode(userNorm), enc.encode(String(fila.usuario).trim().toLowerCase()));
      if (userOk) {
        const passOk = await verificarHashPBKDF2(pass, fila.pass_hash, fila.salt, fila.iter);
        if (passOk) return { ok: true, usuario: fila.usuario, rol: "sensei", origen: "d1" };
      }
      return { ok: false, motivo: "Usuario o contraseña incorrectos." };
    }
  }

  // 3) Cuenta inicial del Sensei desde Cloudflare Secrets (ADMIN_USER + ADMIN_PASS / ADMIN_PASS_HASH)
  const adminUser = String(env.ADMIN_USER || "").trim();
  const adminPass = String(env.ADMIN_PASS || "").trim();
  const adminHash = String(env.ADMIN_PASS_HASH || "").trim();
  const hayAdmin = Boolean(adminUser && (adminPass || adminHash));

  if (hayAdmin) {
    if (timingSafeEqual(enc.encode(userNorm), enc.encode(adminUser.toLowerCase()))) {
      const passOk = await validarContraSecret(pass, adminPass, adminHash);
      if (passOk) return { ok: true, usuario: adminUser, rol: "sensei", origen: "secrets_admin" };
    }
    return { ok: false, motivo: "Usuario o contraseña incorrectos." };
  }

  // Si solo se configuró TECH_USER pero no ADMIN_USER
  if (hayTech || haySenseiD1) {
    return { ok: false, motivo: "Usuario o contraseña incorrectos." };
  }

  // 4) Solo en localhost si todavía no se creó .dev.vars
  if (esHostLocal(request)) {
    if (timingSafeEqual(enc.encode(userNorm), enc.encode("tecnico")) && timingSafeEqual(enc.encode(pass), enc.encode("soporte2026"))) {
      return { ok: true, usuario: "tecnico", rol: "tecnico", origen: "dev_local" };
    }
    if (timingSafeEqual(enc.encode(userNorm), enc.encode("sensei")) && timingSafeEqual(enc.encode(pass), enc.encode("karate2026"))) {
      return { ok: true, usuario: "sensei", rol: "sensei", origen: "dev_local" };
    }
    return { ok: false, motivo: "Usuario o contraseña incorrectos." };
  }

  return {
    ok: false,
    configuracionPendiente: true,
    motivo: "Acceso aún no configurado en Cloudflare. Agrega TECH_USER/TECH_PASS y ADMIN_USER/ADMIN_PASS en Secrets."
  };
}

/** Control de intentos fallidos en D1 para frenar ataques de fuerza bruta. */
export async function revisarRateLimit(ip, env) {
  if (!env.DB) return { bloqueado: false };
  const fila = await env.DB.prepare("SELECT fallos, bloqueado_hasta FROM intentos_login WHERE ip = ?").bind(ip).first();
  if (!fila) return { bloqueado: false };
  const ahora = Math.floor(Date.now() / 1000);
  if (fila.bloqueado_hasta > ahora) {
    return { bloqueado: true, esperaSeg: fila.bloqueado_hasta - ahora };
  }
  return { bloqueado: false, fallos: fila.fallos };
}

export async function registrarFalloLogin(ip, env) {
  if (!env.DB) return 0;
  const ahora = Math.floor(Date.now() / 1000);
  const fila = await env.DB.prepare("SELECT fallos FROM intentos_login WHERE ip = ?").bind(ip).first();
  const fallos = (fila ? Number(fila.fallos) : 0) + 1;
  const espera = fallos >= 5 ? Math.min(900, 30 * 2 ** (fallos - 5)) : 0;
  const bloqueadoHasta = espera ? ahora + espera : 0;
  await env.DB.prepare(
    "INSERT INTO intentos_login (ip, fallos, bloqueado_hasta) VALUES (?, ?, ?) ON CONFLICT(ip) DO UPDATE SET fallos = excluded.fallos, bloqueado_hasta = excluded.bloqueado_hasta"
  ).bind(ip, fallos, bloqueadoHasta).run();
  return espera;
}

export async function limpiarFallosLogin(ip, env) {
  if (!env.DB) return;
  await env.DB.prepare("DELETE FROM intentos_login WHERE ip = ?").bind(ip).run();
}
