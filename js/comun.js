/* Funciones compartidas por index.html y tienda.html
   Conecta la UI con los datos vivos de /api/contenido (Cloudflare D1)
   manteniendo js/datos.js como respaldo instantáneo. */
window.KT = (function () {
  const D = DATOS;
  const $ = (s) => document.querySelector(s);
  const esc = (t) =>
    String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sol = (n) => "S/ " + (+n || 0);
  const wa = (txt) => `https://wa.me/${String(D.contacto.whatsapp || "").replace(/\D/g, "")}?text=${encodeURIComponent(txt)}`;
  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem(k);
        return v ? JSON.parse(v) : d;
      } catch {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch {}
    }
  };
  const toast = (m) => {
    const t = $("#toast");
    if (!t) return;
    t.textContent = m;
    t.classList.add("show");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.remove("show"), 2400);
  };

  function refrescarComun() {
    document.querySelectorAll(".club-name").forEach((e) => (e.textContent = D.club.nombre));
    const foot = $("#foot");
    if (foot) foot.textContent = `© ${new Date().getFullYear()} ${D.club.nombre} · ${D.club.ciudad}`;
    const wf = $("#waFloat");
    if (wf) wf.href = wa("Hola, quiero información sobre la academia de karate.");
  }

  function aplicarDatos(nuevo) {
    if (!nuevo || typeof nuevo !== "object") return D;
    if (nuevo.club) D.club = { ...D.club, ...nuevo.club };
    if (nuevo.contacto) {
      D.contacto = {
        ...D.contacto,
        ...nuevo.contacto,
        mapa: { ...(D.contacto.mapa || {}), ...(nuevo.contacto.mapa || {}) }
      };
    }
    if (nuevo.clases) {
      D.clases = {
        ...D.clases,
        ...nuevo.clases,
        dias: Array.isArray(nuevo.clases.dias) ? nuevo.clases.dias : D.clases.dias,
        horarios: Array.isArray(nuevo.clases.horarios) ? nuevo.clases.horarios : D.clases.horarios,
        incluye: Array.isArray(nuevo.clases.incluye) ? nuevo.clases.incluye : D.clases.incluye
      };
    }
    if (nuevo.tienda) {
      D.tienda = {
        ...D.tienda,
        ...nuevo.tienda,
        productos: Array.isArray(nuevo.tienda.productos) ? nuevo.tienda.productos : D.tienda.productos,
        guiaTallas: Array.isArray(nuevo.tienda.guiaTallas) ? nuevo.tienda.guiaTallas : D.tienda.guiaTallas,
        recomendaciones: {
          ...(D.tienda.recomendaciones || {}),
          ...(nuevo.tienda.recomendaciones || {})
        }
      };
    }
    if (Array.isArray(nuevo.torneos)) D.torneos = nuevo.torneos;
    if (Array.isArray(nuevo.resultados)) D.resultados = nuevo.resultados;
    if (Array.isArray(nuevo.galeria)) D.galeria = nuevo.galeria;
    refrescarComun();
    return D;
  }

  // menú móvil
  const menu = $("#menu"),
    bg = $("#burger");
  if (menu && bg) {
    bg.onclick = () => {
      const o = menu.classList.toggle("open");
      bg.setAttribute("aria-expanded", o);
    };
    menu.addEventListener("click", (e) => {
      if (e.target.tagName === "A") {
        menu.classList.remove("open");
        bg.setAttribute("aria-expanded", false);
      }
    });
  }

  // animación al aparecer
  function reveal() {
    if (!("IntersectionObserver" in window)) {
      document.querySelectorAll(".rv").forEach((el) => el.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((x) => {
          if (x.isIntersecting) {
            x.target.classList.add("in");
            io.unobserve(x.target);
          }
        }),
      { threshold: 0.05 }
    );
    document.querySelectorAll(".rv:not(.in)").forEach((el) => io.observe(el));
  }

  // Hooks de re-renderizado para que el editor actualice la UI al instante
  const renderers = [];
  const afterRenderers = [];
  function onRender(fn) {
    renderers.push(fn);
  }
  function onAfterRender(fn) {
    afterRenderers.push(fn);
  }
  function rerender() {
    refrescarComun();
    renderers.forEach((fn) => {
      try {
        fn();
      } catch (e) {
        console.error(e);
      }
    });
    afterRenderers.forEach((fn) => {
      try {
        fn();
      } catch (e) {
        console.error(e);
      }
    });
    reveal();
  }

  // Carga los datos guardados en Cloudflare D1 (si el Worker está activo)
  let cargaPromesa = null;
  function cargarDatosVivos() {
    if (!cargaPromesa) {
      cargaPromesa = fetch("/api/contenido", { credentials: "same-origin" })
        .then((r) => (r.ok ? r.json() : null))
        .then((res) => {
          if (res && res.ok && res.datos) {
            aplicarDatos(res.datos);
            rerender();
          }
          return D;
        })
        .catch(() => D);
    }
    return cargaPromesa;
  }

  /** Comprime y redimensiona cualquier foto en el navegador a WebP antes de subirla.
      Protege contra fotos pesadas de celular (ej. 8 MB -> ~180 KB). */
  async function comprimirImagen(file, maxLado = 1500) {
    if (!file || !file.type.startsWith("image/")) {
      throw new Error("Selecciona un archivo de imagen válido.");
    }
    const bytesAntes = file.size;

    const img = await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const im = new Image();
      im.onload = () => {
        URL.revokeObjectURL(url);
        resolve(im);
      };
      im.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("No se pudo leer la imagen seleccionada."));
      };
      im.src = url;
    });

    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (w > maxLado || h > maxLado) {
      if (w >= h) {
        h = Math.round((h * maxLado) / w);
        w = maxLado;
      } else {
        w = Math.round((w * maxLado) / h);
        h = maxLado;
      }
    }

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);

    const aBlob = (tipo, calidad) =>
      new Promise((res) => canvas.toBlob((b) => res(b), tipo, calidad));

    let blob = await aBlob("image/webp", 0.82);
    if (!blob || blob.type !== "image/webp") {
      blob = await aBlob("image/jpeg", 0.82);
    } else if (blob.size > 550 * 1024) {
      const masLiviana = await aBlob("image/webp", 0.7);
      if (masLiviana && masLiviana.size < blob.size) blob = masLiviana;
    }

    if (!blob) throw new Error("No se pudo optimizar la imagen.");
    const ext = blob.type === "image/webp" ? "webp" : "jpg";
    const baseName = (file.name || "foto").replace(/\.[^.]+$/, "").replace(/[^a-z0-9_-]/gi, "_").slice(0, 32);
    return {
      blob,
      nombre: `${baseName || "foto"}.${ext}`,
      bytesAntes,
      bytesDespues: blob.size,
      ancho: w,
      alto: h
    };
  }

  function fmtBytes(n) {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  refrescarComun();

  return {
    D,
    $,
    esc,
    sol,
    wa,
    store,
    toast,
    reveal,
    refrescarComun,
    aplicarDatos,
    onRender,
    onAfterRender,
    rerender,
    cargarDatosVivos,
    comprimirImagen,
    fmtBytes
  };
})();
