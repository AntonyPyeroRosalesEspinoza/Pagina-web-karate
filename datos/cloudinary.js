/* Integración con Cloudinary desde el Worker (sin exponer claves en el navegador).
   Usa firmas SHA-1 nativas con Web Crypto API. */

const enc = new TextEncoder();

async function sha1Hex(texto) {
  const buf = await crypto.subtle.digest("SHA-1", enc.encode(texto));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function cloudinaryConfigurado(env) {
  return Boolean(
    env.CLOUDINARY_CLOUD_NAME &&
    env.CLOUDINARY_API_KEY &&
    env.CLOUDINARY_API_SECRET
  );
}

/** Sube un Blob/File de imagen a Cloudinary en una carpeta organizada. */
export async function subirACloudinary(blob, nombreArchivo, subcarpeta, env) {
  const cloud = String(env.CLOUDINARY_CLOUD_NAME).trim();
  const apiKey = String(env.CLOUDINARY_API_KEY).trim();
  const apiSecret = String(env.CLOUDINARY_API_SECRET).trim();

  const carpetaSegura = String(subcarpeta || "general").replace(/[^a-z0-9_-]/gi, "").slice(0, 30) || "general";
  const folder = `karate-tarma/${carpetaSegura}`;
  const publicId = `${folder}/${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 8)}`;
  const timestamp = Math.floor(Date.now() / 1000);

  // Parámetros ordenados alfabéticamente para la firma de Cloudinary (compatible con Dynamic folders)
  const cadenaFirma = `asset_folder=${folder}&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const signature = await sha1Hex(cadenaFirma);

  const form = new FormData();
  form.append("file", blob, nombreArchivo || "imagen.webp");
  form.append("api_key", apiKey);
  form.append("timestamp", String(timestamp));
  form.append("asset_folder", folder);
  form.append("public_id", publicId);
  form.append("signature", signature);

  const resp = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/image/upload`, {
    method: "POST",
    body: form
  });

  const data = await resp.json();
  if (!resp.ok || !data.secure_url) {
    throw new Error(data?.error?.message || "Cloudinary rechazó la imagen.");
  }

  return {
    url: data.secure_url,
    publicId: data.public_id,
    bytes: data.bytes || blob.size,
    ancho: data.width || 0,
    alto: data.height || 0,
    proveedor: "cloudinary"
  };
}

/** Borra una imagen en Cloudinary cuando el cliente la reemplaza o elimina. */
export async function borrarDeCloudinary(publicId, env) {
  const pid = String(publicId || "").trim();
  if (!pid || !pid.startsWith("karate-tarma/") || !cloudinaryConfigurado(env)) return false;

  const cloud = String(env.CLOUDINARY_CLOUD_NAME).trim();
  const apiKey = String(env.CLOUDINARY_API_KEY).trim();
  const apiSecret = String(env.CLOUDINARY_API_SECRET).trim();
  const timestamp = Math.floor(Date.now() / 1000);

  const cadenaFirma = `public_id=${pid}&timestamp=${timestamp}${apiSecret}`;
  const signature = await sha1Hex(cadenaFirma);

  const form = new FormData();
  form.append("public_id", pid);
  form.append("api_key", apiKey);
  form.append("timestamp", String(timestamp));
  form.append("signature", signature);

  const resp = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/image/destroy`, {
    method: "POST",
    body: form
  });
  return resp.ok;
}
