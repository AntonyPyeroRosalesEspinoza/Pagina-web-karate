/* Funciones compartidas por index.html y tienda.html
   Conecta la UI con los datos vivos de /api/contenido (Cloudflare D1),
   aplica tema (colores, fondos, kanjis, logo y favicon) y comprime imágenes. */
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

  function ajustarColor(hex, delta) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
    if (!m) return hex || "#d4af37";
    const num = parseInt(m[1], 16);
    const clamp = (v) => Math.max(0, Math.min(255, v));
    const r = clamp((num >> 16) + delta);
    const g = clamp(((num >> 8) & 0xff) + delta);
    const b = clamp((num & 0xff) + delta);
    return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
  }

  function aplicarTema() {
    const t = D.tema || {};
    const root = document.documentElement.style;
    const bg = t.colorFondo || "#09090a";
    const bg2 = t.colorSecundario || "#111113";
    const acento = t.colorAcento || "#d4af37";
    const claro = ajustarColor(acento, 34);
    const oscuro = ajustarColor(acento, -42);

    root.setProperty("--bg", bg);
    root.setProperty("--bg2", bg2);
    root.setProperty("--gold", acento);
    root.setProperty("--gold2", claro);
    root.setProperty("--gold3", oscuro);
    root.setProperty("--grad", `linear-gradient(135deg,${claro} 0%,${acento} 45%,${oscuro} 100%)`);

    // Imagen de fondo global opcional
    let capa = $("#globalBgLayer");
    if (t.fondoGlobalImg) {
      if (!capa) {
        capa = document.createElement("div");
        capa.id = "globalBgLayer";
        capa.className = "global-bg-layer";
        capa.setAttribute("aria-hidden", "true");
        document.body.prepend(capa);
      }
      const op = Math.max(0.05, Math.min(0.65, Number(t.fondoOpacidad) || 0.2));
      capa.style.backgroundImage = `url("${t.fondoGlobalImg.replace(/"/g, '\\"')}")`;
      capa.style.opacity = String(op);
      document.body.classList.add("has-global-bg");
    } else {
      if (capa) capa.remove();
      document.body.classList.remove("has-global-bg");
    }
  }

  function actualizarFavicon() {
    let link = document.querySelector('link[rel="icon"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    if (D.club.logoImg) {
      link.href = D.club.logoImg;
      return;
    }
    const txt = String(D.club.logoTexto || "空").slice(0, 3);
    const col = (D.tema && D.tema.colorAcento) || "#d4af37";
    const fs = txt.length > 1 ? 42 : 60;
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' rx='22' fill='${col}'/><text x='50' y='68' font-size='${fs}' font-family='sans-serif' font-weight='bold' text-anchor='middle' fill='#111'>${txt.replace(/[<>&'"]/g, "")}</text></svg>`;
    link.href = "data:image/svg+xml," + encodeURIComponent(svg);
  }

  function renderKanji(el, texto, imgUrl) {
    if (!el) return;
    if (imgUrl) {
      el.innerHTML = `<img class="door-k-img" src="${esc(imgUrl)}" alt="">`;
      el.classList.add("has-img");
    } else {
      el.textContent = texto || "";
      el.classList.remove("has-img");
    }
  }

  function refrescarComun() {
    aplicarTema();
    actualizarFavicon();
    document.querySelectorAll(".club-name").forEach((e) => (e.textContent = D.club.nombre));
    document.querySelectorAll(".nav .logo").forEach((el) => {
      if (D.club.logoImg) {
        el.innerHTML = `<img class="logo-img" src="${esc(D.club.logoImg)}" alt="${esc(D.club.nombre)}">`;
        el.classList.add("has-img");
      } else {
        el.textContent = D.club.logoTexto || "空";
        el.classList.remove("has-img");
      }
    });
    const foot = $("#foot");
    if (foot) {
      foot.textContent = D.club.piePagina
        ? D.club.piePagina
        : `© ${new Date().getFullYear()} ${D.club.nombre} · ${D.club.ciudad}`;
    }
    const wf = $("#waFloat");
    if (wf) wf.href = wa("Hola, quiero información sobre la academia de karate.");
  }

  function aplicarDatos(nuevo) {
    if (!nuevo || typeof nuevo !== "object") return D;
    if (nuevo.club) D.club = { ...D.club, ...nuevo.club };
    if (nuevo.tema) D.tema = { ...(D.tema || {}), ...nuevo.tema };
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
    if (nuevo.ficha) {
      D.ficha = {
        ...(D.ficha || {}),
        ...nuevo.ficha,
        experiencias: Array.isArray(nuevo.ficha.experiencias)
          ? nuevo.ficha.experiencias
          : (D.ficha && D.ficha.experiencias) || []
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

  // animación al aparecer (en Modo Edición muestra todo al instante sin parpadeo)
  function reveal() {
    if (document.body.classList.contains("ed-on") || !("IntersectionObserver" in window)) {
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

  /** Comprime y redimensiona cualquier foto en el navegador a WebP antes de subirla. */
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

    const aBlob = (tipo, calidad) => new Promise((res) => canvas.toBlob((b) => res(b), tipo, calidad));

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
    renderKanji,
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
