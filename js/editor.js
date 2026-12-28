/* ============================================================
   Modo Edición Interactivo (Inicio + Tienda)
   - Solo se activa con sesión privada autenticada en /api/sesion.
   - Optimiza automáticamente cada foto a WebP en el navegador antes
     de subirla a Cloudinary (o modo temporal local).
   - Permite editar TODO: logo/ícono, colores, fondos, kanjis,
     portadas, matrícula, ficha, torneos, galería, tienda y mapa.
   ============================================================ */
(function () {
  const { D, $, esc, toast, rerender, onAfterRender, aplicarDatos, comprimirImagen, fmtBytes } = KT;
  const PAGE = document.body.dataset.page || "inicio";
  const DIAS_SEMANA = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  const COLORES_LISTA = ["Rojo", "Azul", "Blanco", "Amarillo", "Naranja", "Verde", "Morado", "Marrón", "Negro"];
  const ICONOS_TIENDA = [
    ["gi", "Karategi (Uniforme)"],
    ["belt", "Cinturón"],
    ["glove", "Guantines"],
    ["shin", "Espinilleras"],
    ["chest", "Protector de pecho (Peto)"],
    ["mouth", "Protector bucal"]
  ];

  const estado = {
    activo: false,
    autenticado: false,
    usuario: null,
    almacenamiento: "cloudinary",
    d1Conectado: true,
    sucio: false,
    copiaOriginal: null,
    pendientesBorrar: [],
    subidasSinGuardar: []
  };

  const snap = () => JSON.parse(JSON.stringify(D));

  function marcarSucio() {
    estado.sucio = true;
    actualizarBarra();
    rerender();
  }

  function crearDialogo(titulo, cuerpoHtml, pieHtml) {
    let dlg = $("#edModal");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "edModal";
      dlg.className = "ed-dlg";
      document.body.appendChild(dlg);
    }
    dlg.innerHTML = `<form method="dialog" id="edModalForm">
      <div class="ed-dlg-head"><h3>${esc(titulo)}</h3><button type="button" class="ed-dlg-x" data-ed-close>×</button></div>
      <div class="ed-dlg-body">${cuerpoHtml}</div>
      <div class="ed-dlg-foot">${pieHtml || `<button type="button" class="ed-btn ed-btn-ghost" data-ed-close>Cancelar</button><button type="submit" class="ed-btn ed-btn-save">Aplicar</button>`}</div>
    </form>`;
    dlg.querySelectorAll("[data-ed-close]").forEach((b) => (b.onclick = () => dlg.close()));
    dlg.showModal();
    return dlg;
  }

  async function subirImagenInteractiva(file, carpeta, maxLado) {
    toast("Optimizando imagen…");
    const opt = await comprimirImagen(file, maxLado);
    toast(`Optimizada: ${fmtBytes(opt.bytesAntes)} → ${fmtBytes(opt.bytesDespues)} · Subiendo…`);

    const fd = new FormData();
    fd.append("file", opt.blob, opt.nombre);
    fd.append("carpeta", carpeta);

    const resp = await fetch("/api/imagen", {
      method: "POST",
      body: fd,
      credentials: "same-origin"
    });
    const res = await resp.json().catch(() => ({}));
    if (!resp.ok || !res.ok) {
      throw new Error(res.error || "No se pudo subir la imagen.");
    }
    if (res.publicId) estado.subidasSinGuardar.push(res.publicId);
    toast(`✓ Foto subida (${fmtBytes(opt.bytesDespues)})`);
    return res;
  }

  function elegirArchivo(multiple = false) {
    return new Promise((resolve) => {
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = "image/*";
      inp.multiple = multiple;
      inp.onchange = () => resolve(Array.from(inp.files || []));
      inp.click();
    });
  }

  // ---------- Barra superior del Modo Edición ----------
  function crearBarra() {
    if ($("#edBar")) return;
    const bar = document.createElement("div");
    bar.id = "edBar";
    bar.className = "ed-bar";
    bar.hidden = true;
    document.body.prepend(bar);
  }

  function actualizarBarra() {
    crearBarra();
    const bar = $("#edBar");
    if (!estado.activo) {
      bar.hidden = true;
      document.body.classList.remove("ed-on");
      return;
    }
    document.body.classList.add("ed-on");
    bar.hidden = false;

    const dotImg =
      estado.almacenamiento === "cloudinary"
        ? `<span class="ed-dot ok" title="Imágenes en la nube activas" aria-label="Imágenes en la nube activas"></span>`
        : `<span class="ed-dot warn" title="Modo temporal local de imágenes" aria-label="Modo temporal local"></span>`;

    const otroLink =
      PAGE === "inicio"
        ? `<a class="ed-btn ed-btn-ghost" href="tienda.html?editar=1" id="edGoOther">🛍️ Editar Tienda</a>`
        : `<a class="ed-btn ed-btn-ghost" href="index.html?editar=1" id="edGoOther">🏠 Editar Inicio</a>`;

    bar.innerHTML = `
      <div class="ed-bar-left">
        <span class="ed-tag">✏️ Modo Edición</span>
        <span class="ed-pill">👤 ${esc(estado.usuario || "Admin")}</span>
        ${dotImg}
        ${estado.sucio ? `<span class="ed-dirty">● Cambios sin guardar</span>` : ""}
      </div>
      <div class="ed-bar-right">
        <button type="button" class="ed-btn" id="edTemaBtn">🎨 Fondo y Kanjis</button>
        <button type="button" class="ed-btn ed-btn-save" id="edSaveBtn" ${estado.sucio ? "" : "disabled"}>💾 Guardar y publicar</button>
        <button type="button" class="ed-btn ed-btn-ghost" id="edDiscardBtn" ${estado.sucio ? "" : "disabled"}>↩️ Descartar</button>
        ${otroLink}
        <a class="ed-btn ed-btn-ghost" href="paneldekarate.html#web">📋 Panel</a>
        <button type="button" class="ed-btn ed-btn-danger" id="edLogoutBtn">🔒 Salir</button>
      </div>`;

    $("#edTemaBtn").onclick = modalFondoYKanjis;
    $("#edSaveBtn").onclick = guardarTodo;
    $("#edDiscardBtn").onclick = descartarCambios;
    $("#edLogoutBtn").onclick = cerrarSesion;
    const goOther = $("#edGoOther");
    if (goOther) {
      goOther.onclick = (e) => {
        if (estado.sucio && !confirm("Tienes cambios sin guardar en esta página. ¿Salir sin guardar?")) {
          e.preventDefault();
        }
      };
    }
  }

  async function guardarTodo() {
    const btn = $("#edSaveBtn");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Guardando…";
    }
    try {
      const resp = await fetch("/api/contenido", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          datos: D,
          imagenesEliminadas: estado.pendientesBorrar,
          nota: PAGE === "tienda" ? "Edición de tienda" : "Edición de inicio"
        })
      });
      const res = await resp.json().catch(() => ({}));
      if (!resp.ok || !res.ok) throw new Error(res.error || "Error al guardar.");
      aplicarDatos(res.datos);
      estado.copiaOriginal = snap();
      estado.pendientesBorrar = [];
      estado.subidasSinGuardar = [];
      estado.sucio = false;
      actualizarBarra();
      rerender();
      toast("✓ Cambios guardados y publicados en vivo");
    } catch (err) {
      toast("⚠️ " + (err.message || "No se pudo guardar"));
      actualizarBarra();
    }
  }

  async function descartarCambios() {
    if (!confirm("¿Descartar todos los cambios no guardados?")) return;
    for (const pid of estado.subidasSinGuardar) {
      fetch("/api/imagen/borrar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ publicId: pid })
      }).catch(() => {});
    }
    estado.subidasSinGuardar = [];
    estado.pendientesBorrar = [];
    if (estado.copiaOriginal) aplicarDatos(JSON.parse(JSON.stringify(estado.copiaOriginal)));
    estado.sucio = false;
    actualizarBarra();
    rerender();
    toast("Cambios descartados");
  }

  async function cerrarSesion() {
    if (estado.sucio && !confirm("Tienes cambios sin guardar. ¿Cerrar sesión de todas formas?")) return;
    await fetch("/api/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
    estado.activo = false;
    estado.autenticado = false;
    estado.usuario = null;
    estado.sucio = false;
    actualizarBarra();
    rerender();
    const u = new URL(location.href);
    u.searchParams.delete("editar");
    history.replaceState(null, "", u.pathname + u.hash);
    toast("🔒 Sesión de edición cerrada");
  }

  // ---------- Modal de Login Privado ----------
  function abrirLoginPrivado() {
    const dlg = crearDialogo(
      "🔐 Acceso privado — Editar página web",
      `<p class="ed-hint">Ingrese su usuario y contraseña Sensei.</p>
       <label>Usuario<input type="text" name="usuario" required autocomplete="username"></label>
       <label>Contraseña<input type="password" name="password" required autocomplete="current-password"></label>
       <p class="ed-err" id="edLoginErr"></p>`,
      `<button type="button" class="ed-btn ed-btn-ghost" data-ed-close>Cancelar</button>
       <button type="submit" class="ed-btn ed-btn-save" id="edLoginGo">Entrar al editor</button>`
    );
    const form = $("#edModalForm");
    form.onsubmit = async (e) => {
      e.preventDefault();
      const btn = $("#edLoginGo"),
        err = $("#edLoginErr");
      btn.disabled = true;
      err.textContent = "Verificando…";
      try {
        const fd = new FormData(form);
        const resp = await fetch("/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ usuario: fd.get("usuario"), password: fd.get("password") })
        });
        const res = await resp.json().catch(() => ({}));
        if (!resp.ok || !res.ok) throw new Error(res.error || "Credenciales inválidas.");
        estado.autenticado = true;
        estado.usuario = res.usuario;
        estado.almacenamiento = res.almacenamiento || "cloudinary";
        estado.d1Conectado = Boolean(res.d1Conectado);
        estado.activo = true;
        estado.copiaOriginal = snap();
        dlg.close();
        actualizarBarra();
        rerender();
        toast("✓ Modo Edición activado");
      } catch (ex) {
        err.textContent = ex.message || "Error al iniciar sesión.";
      } finally {
        btn.disabled = false;
      }
    };
  }

  // ============================================================
  // MODALES GLOBALES — LOGO/ÍCONO Y FONDOS/KANJIS
  // ============================================================

  function modalClubYLogo() {
    let tempImg = D.club.logoImg || "";
    let tempPid = D.club.logoPublicId || "";
    const origPid = D.club.logoPublicId || "";

    const prevHtml = () =>
      tempImg
        ? `<img src="${esc(tempImg)}" alt="">`
        : `<div style="width:64px;height:64px;display:grid;place-items:center;background:var(--grad);color:#111;border-radius:12px;font-size:1.8rem;font-weight:900">${esc(D.club.logoTexto || "空")}</div>`;

    const dlg = crearDialogo(
      "Editar ícono, logo y nombre del dojo",
      `<div class="ed-img-prev">
         <div id="edLogoPrev">${prevHtml()}</div>
         <div style="display:grid;gap:.4rem">
           <div style="display:flex;gap:.4rem;flex-wrap:wrap">
             <button type="button" class="ed-btn" id="edLogoUp">📷 Subir imagen / escudo</button>
             <button type="button" class="ed-btn ed-btn-ghost" id="edLogoClr" ${tempImg ? "" : "hidden"}>Usar letras</button>
           </div>
           <p class="ed-hint">Se muestra al lado del nombre y también como ícono en la pestaña del navegador.</p>
         </div>
       </div>
       <div class="ed-grid2">
         <label>Nombre al lado del ícono<input type="text" name="nombre" value="${esc(D.club.nombre)}" required maxlength="80"></label>
         <label>Letras/símbolo del ícono (si no usa foto)<input type="text" name="logoTexto" value="${esc(D.club.logoTexto || "空")}" maxlength="4" placeholder="Ej. 空 o KT"></label>
       </div>
       <label>Ciudad / ubicación corta<input type="text" name="ciudad" value="${esc(D.club.ciudad)}" maxlength="80"></label>
       <label>Lema de la portada<textarea name="lema" rows="2" maxlength="160">${esc(D.club.lema)}</textarea></label>
       <label>Texto del pie de página (déjalo vacío para usar el automático)<input type="text" name="piePagina" value="${esc(D.club.piePagina || "")}" maxlength="120" placeholder="© 2026 Karate Dojo Tarma · Tarma, Junín"></label>`
    );

    $("#edLogoUp").onclick = async () => {
      const files = await elegirArchivo(false);
      if (!files.length) return;
      try {
        const sub = await subirImagenInteractiva(files[0], "marca", 512);
        if (tempPid && tempPid !== origPid) estado.pendientesBorrar.push(tempPid);
        tempImg = sub.url;
        tempPid = sub.publicId || "";
        $("#edLogoPrev").innerHTML = prevHtml();
        $("#edLogoClr").hidden = false;
      } catch (err) {
        toast("⚠️ " + err.message);
      }
    };
    $("#edLogoClr").onclick = () => {
      tempImg = "";
      tempPid = "";
      $("#edLogoPrev").innerHTML = prevHtml();
      $("#edLogoClr").hidden = true;
    };

    $("#edModalForm").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      if (origPid && origPid !== tempPid) estado.pendientesBorrar.push(origPid);
      D.club.nombre = String(f.get("nombre") || "").trim() || D.club.nombre;
      D.club.logoTexto = String(f.get("logoTexto") || "").trim() || "空";
      D.club.logoImg = tempImg;
      D.club.logoPublicId = tempPid;
      D.club.ciudad = String(f.get("ciudad") || "").trim();
      D.club.lema = String(f.get("lema") || "").trim();
      D.club.piePagina = String(f.get("piePagina") || "").trim();
      dlg.close();
      marcarSucio();
    };
  }

  function modalFondoYKanjis() {
    D.tema = D.tema || {};
    const t = D.tema;
    const temp = {
      fondoGlobalImg: t.fondoGlobalImg || "",
      fondoGlobalPublicId: t.fondoGlobalPublicId || "",
      heroBgImg: t.heroBgImg || "",
      heroBgPublicId: t.heroBgPublicId || "",
      shopBgImg: t.shopBgImg || "",
      shopBgPublicId: t.shopBgPublicId || "",
      kanjiMatriculaImg: t.kanjiMatriculaImg || "",
      kanjiMatriculaPublicId: t.kanjiMatriculaPublicId || "",
      kanjiTiendaImg: t.kanjiTiendaImg || "",
      kanjiTiendaPublicId: t.kanjiTiendaPublicId || ""
    };
    const origPids = { ...temp };

    const bloqueImg = (clave, pidClave, titulo, maxLado) => `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:.6rem;flex-wrap:wrap;background:#0b0b0f;border:1px solid #26252f;border-radius:10px;padding:.55rem .7rem">
        <div style="display:flex;align-items:center;gap:.6rem">
          <div id="prev_${clave}">${temp[clave] ? `<img src="${esc(temp[clave])}" style="width:46px;height:46px;object-fit:cover;border-radius:8px" alt="">` : `<span style="font-size:1.4rem;opacity:.6">🖼️</span>`}</div>
          <div><b style="font-size:.84rem">${titulo}</b><div class="ed-hint" id="st_${clave}">${temp[clave] ? "Imagen personalizada" : "Sin imagen"}</div></div>
        </div>
        <div style="display:flex;gap:.35rem">
          <button type="button" class="ed-btn" data-up="${clave}" data-pid="${pidClave}" data-max="${maxLado}">📷 Subir</button>
          <button type="button" class="ed-btn ed-btn-ghost" data-clr="${clave}" data-pid="${pidClave}" ${temp[clave] ? "" : "hidden"}>Quitar</button>
        </div>
      </div>`;

    const dlg = crearDialogo(
      "🎨 Editar fondo, colores y Kanjis",
      `<div class="ed-sec-box">
         <div style="display:flex;justify-content:space-between;align-items:center;gap:.5rem;flex-wrap:wrap">
           <h4>Colores del tema</h4>
           <button type="button" class="ed-btn ed-btn-ghost" id="edResetTema">↺ Restaurar negro y dorado</button>
         </div>
         <div class="ed-grid2">
           <label>Color de fondo principal<div class="ed-color-row"><input type="color" name="colorFondo" value="${esc(t.colorFondo || "#09090a")}"><span class="ed-hint">Fondo base</span></div></label>
           <label>Color de secciones alternas<div class="ed-color-row"><input type="color" name="colorSecundario" value="${esc(t.colorSecundario || "#111113")}"><span class="ed-hint">Tarjetas / franjas</span></div></label>
           <label>Color de acento (botones y títulos)<div class="ed-color-row"><input type="color" name="colorAcento" value="${esc(t.colorAcento || "#d4af37")}"><span class="ed-hint">Dorado / principal</span></div></label>
           <label>Visibilidad del fondo global (${Math.round((Number(t.fondoOpacidad) || 0.2) * 100)}%)<input type="range" name="fondoOpacidad" min="0.08" max="0.6" step="0.04" value="${Number(t.fondoOpacidad) || 0.2}"></label>
         </div>
       </div>

       <div class="ed-sec-box">
         <h4>Imágenes de fondo</h4>
         ${bloqueImg("fondoGlobalImg", "fondoGlobalPublicId", "Fondo global de toda la página", 1800)}
         ${bloqueImg("heroBgImg", "heroBgPublicId", "Fondo de portada principal (Inicio)", 1800)}
         ${bloqueImg("shopBgImg", "shopBgPublicId", "Fondo de portada Tienda Oficial", 1800)}
       </div>

       <div class="ed-sec-box">
         <h4>Kanjis decorativos (puedes usar texto o subir una imagen)</h4>
         <div class="ed-grid2">
           <label>Kanji / texto Matrícula<input type="text" name="kanjiMatricula" value="${esc(t.kanjiMatricula ?? "道場")}" maxlength="10" placeholder="Ej. 道場"></label>
           <label>Kanji / texto Tienda<input type="text" name="kanjiTienda" value="${esc(t.kanjiTienda ?? "道具")}" maxlength="10" placeholder="Ej. 道具"></label>
         </div>
         ${bloqueImg("kanjiMatriculaImg", "kanjiMatriculaPublicId", "Imagen para el Kanji de Matrícula (reemplaza 道場)", 900)}
         ${bloqueImg("kanjiTiendaImg", "kanjiTiendaPublicId", "Imagen para el Kanji de Tienda (reemplaza 道具)", 900)}
       </div>`
    );

    const form = $("#edModalForm");
    $("#edResetTema").onclick = () => {
      form.elements.colorFondo.value = "#09090a";
      form.elements.colorSecundario.value = "#111113";
      form.elements.colorAcento.value = "#d4af37";
    };

    form.addEventListener("click", async (e) => {
      const up = e.target.closest("[data-up]");
      if (up) {
        const clave = up.dataset.up,
          pidClave = up.dataset.pid,
          maxLado = Number(up.dataset.max) || 1600;
        const files = await elegirArchivo(false);
        if (!files.length) return;
        try {
          const sub = await subirImagenInteractiva(files[0], "fondos", maxLado);
          if (temp[pidClave] && temp[pidClave] !== origPids[pidClave]) {
            estado.pendientesBorrar.push(temp[pidClave]);
          }
          temp[clave] = sub.url;
          temp[pidClave] = sub.publicId || "";
          $(`#prev_${clave}`).innerHTML = `<img src="${esc(sub.url)}" style="width:46px;height:46px;object-fit:cover;border-radius:8px" alt="">`;
          $(`#st_${clave}`).textContent = "Imagen lista";
          form.querySelector(`[data-clr="${clave}"]`).hidden = false;
        } catch (err) {
          toast("⚠️ " + err.message);
        }
        return;
      }
      const clr = e.target.closest("[data-clr]");
      if (clr) {
        const clave = clr.dataset.clr,
          pidClave = clr.dataset.pid;
        temp[clave] = "";
        temp[pidClave] = "";
        $(`#prev_${clave}`).innerHTML = `<span style="font-size:1.4rem;opacity:.6">🖼️</span>`;
        $(`#st_${clave}`).textContent = "Sin imagen";
        clr.hidden = true;
      }
    });

    form.onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(form);
      for (const pidK of ["fondoGlobalPublicId", "heroBgPublicId", "shopBgPublicId", "kanjiMatriculaPublicId", "kanjiTiendaPublicId"]) {
        if (origPids[pidK] && origPids[pidK] !== temp[pidK]) estado.pendientesBorrar.push(origPids[pidK]);
      }
      D.tema = {
        ...D.tema,
        colorFondo: String(f.get("colorFondo") || "#09090a"),
        colorSecundario: String(f.get("colorSecundario") || "#111113"),
        colorAcento: String(f.get("colorAcento") || "#d4af37"),
        fondoOpacidad: Number(f.get("fondoOpacidad")) || 0.2,
        kanjiMatricula: String(f.get("kanjiMatricula") ?? "").trim(),
        kanjiTienda: String(f.get("kanjiTienda") ?? "").trim(),
        ...temp
      };
      dlg.close();
      marcarSucio();
    };
  }

  // ============================================================
  // MODALES DE EDICIÓN — INICIO
  // ============================================================

  function modalPuertaMatricula() {
    const dlg = crearDialogo(
      "Editar tarjeta Matrícula (Entrena con nosotros)",
      `<label>Etiqueta superior<input type="text" name="portadaEtiqueta" value="${esc(D.clases.portadaEtiqueta || "Matrícula")}" maxlength="40"></label>
       <label>Título principal<input type="text" name="portadaTitulo" value="${esc(D.clases.portadaTitulo || "Entrena con nosotros")}" required maxlength="60"></label>
       <label>Texto del botón<input type="text" name="portadaBoton" value="${esc(D.clases.portadaBoton || "Matricúlate")}" maxlength="40"></label>`
    );
    $("#edModalForm").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      D.clases.portadaEtiqueta = String(f.get("portadaEtiqueta") || "").trim() || "Matrícula";
      D.clases.portadaTitulo = String(f.get("portadaTitulo") || "").trim() || "Entrena con nosotros";
      D.clases.portadaBoton = String(f.get("portadaBoton") || "").trim() || "Matricúlate";
      dlg.close();
      marcarSucio();
    };
  }

  async function cambiarImagenPortadaMatricula() {
    const files = await elegirArchivo(false);
    if (!files.length) return;
    try {
      const sub = await subirImagenInteractiva(files[0], "portada", 1000);
      if (D.clases.portadaPublicId) estado.pendientesBorrar.push(D.clases.portadaPublicId);
      D.clases.portadaImg = sub.url;
      D.clases.portadaPublicId = sub.publicId || "";
      marcarSucio();
    } catch (err) {
      toast("⚠️ " + err.message);
    }
  }

  function modalTiendaOficial() {
    const T = D.tienda;
    const dlg = crearDialogo(
      "Editar portada de Tienda Oficial",
      `<div class="ed-grid2">
         <label>Etiqueta en Tienda Oficial<input type="text" name="heroEyebrow" value="${esc(T.heroEyebrow || "Tienda oficial")}" maxlength="40"></label>
         <label>Etiqueta en tarjeta de Inicio<input type="text" name="portadaEtiqueta" value="${esc(T.portadaEtiqueta || "Tienda")}" maxlength="40"></label>
       </div>
       <div class="ed-grid2">
         <label>Título principal<input type="text" name="portadaTitulo" value="${esc(T.portadaTitulo || "Equípate para ganar")}" required maxlength="60"></label>
         <label>Texto del botón (Inicio)<input type="text" name="portadaBoton" value="${esc(T.portadaBoton || "Ver productos")}" maxlength="40"></label>
       </div>
       <label>Descripción corta (tarjeta en Inicio)<textarea name="portadaDesc" rows="2" maxlength="180">${esc(T.portadaDesc || "")}</textarea></label>
       <label>Descripción completa (cabecera de Tienda Oficial)<textarea name="heroSubtitulo" rows="3" maxlength="300">${esc(T.heroSubtitulo || "")}</textarea></label>`
    );
    $("#edModalForm").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      T.heroEyebrow = String(f.get("heroEyebrow") || "").trim() || "Tienda oficial";
      T.portadaEtiqueta = String(f.get("portadaEtiqueta") || "").trim() || "Tienda";
      T.portadaTitulo = String(f.get("portadaTitulo") || "").trim() || "Equípate para ganar";
      T.portadaBoton = String(f.get("portadaBoton") || "").trim() || "Ver productos";
      T.portadaDesc = String(f.get("portadaDesc") || "").trim();
      T.heroSubtitulo = String(f.get("heroSubtitulo") || "").trim();
      dlg.close();
      marcarSucio();
    };
  }

  async function cambiarImagenPortadaTienda() {
    const files = await elegirArchivo(false);
    if (!files.length) return;
    try {
      const sub = await subirImagenInteractiva(files[0], "tienda", 1000);
      if (D.tienda.portadaPublicId) estado.pendientesBorrar.push(D.tienda.portadaPublicId);
      D.tienda.portadaImg = sub.url;
      D.tienda.portadaPublicId = sub.publicId || "";
      marcarSucio();
    } catch (err) {
      toast("⚠️ " + err.message);
    }
  }

  function modalPlanYPrecio() {
    const C = D.clases;
    const dlg = crearDialogo(
      "Editar sección Matrícula, títulos y precio",
      `<div class="ed-grid2">
         <label>Subtítulo superior<input type="text" name="subtituloSeccion" value="${esc(C.subtituloSeccion || "Matrícula")}" maxlength="40"></label>
         <label>Etiqueta de la tarjeta<input type="text" name="etiquetaPlan" value="${esc(C.etiquetaPlan || "Mensualidad")}" maxlength="40"></label>
       </div>
       <label>Título de la sección<input type="text" name="tituloSeccion" value="${esc(C.tituloSeccion || "Una mensualidad, todo incluido")}" required maxlength="90"></label>
       <div class="ed-grid2">
         <label>Mensualidad (S/)<input type="number" name="precio" min="0" step="1" value="${Number(C.precio) || 0}" required></label>
         <label>Matrícula única (S/, 0 = ocultar)<input type="number" name="matricula" min="0" step="1" value="${Number(C.matricula) || 0}"></label>
       </div>
       <div class="ed-grid2">
         <label>Título de horarios<input type="text" name="tituloHorarios" value="${esc(C.tituloHorarios || "Horarios por grupo")}" maxlength="60"></label>
         <label>Título de formas de pago<input type="text" name="tituloPagos" value="${esc(C.tituloPagos || "Formas de pago")}" maxlength="60"></label>
       </div>
       <label>Texto pago en efectivo<input type="text" name="pagoEfectivo" value="${esc(C.pagoEfectivo || "Efectivo en el dojo")}" maxlength="80"></label>`
    );
    $("#edModalForm").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      C.subtituloSeccion = String(f.get("subtituloSeccion") || "").trim() || "Matrícula";
      C.etiquetaPlan = String(f.get("etiquetaPlan") || "").trim() || "Mensualidad";
      C.tituloSeccion = String(f.get("tituloSeccion") || "").trim() || "Una mensualidad, todo incluido";
      C.precio = Math.max(0, Number(f.get("precio")) || 0);
      C.matricula = Math.max(0, Number(f.get("matricula")) || 0);
      C.tituloHorarios = String(f.get("tituloHorarios") || "").trim() || "Horarios por grupo";
      C.tituloPagos = String(f.get("tituloPagos") || "").trim() || "Formas de pago";
      C.pagoEfectivo = String(f.get("pagoEfectivo") || "").trim() || "Efectivo en el dojo";
      dlg.close();
      marcarSucio();
    };
  }

  function modalDiasClase() {
    const actuales = new Set(D.clases.dias || []);
    const checks = DIAS_SEMANA.map(
      (d) => `<label class="ed-day-opt"><input type="checkbox" name="dias" value="${d}" ${actuales.has(d) ? "checked" : ""}> ${d}</label>`
    ).join("");
    const dlg = crearDialogo(
      "Seleccionar días de entrenamiento",
      `<p class="ed-hint">Marca todos los días en los que hay clases. Se actualizarán en la portada, matrícula y contacto.</p>
       <div class="ed-days-pick">${checks}</div>`
    );
    $("#edModalForm").onsubmit = (e) => {
      e.preventDefault();
      const elegidos = new FormData(e.target).getAll("dias");
      if (!elegidos.length) {
        toast("Elige al menos un día de clases");
        return;
      }
      D.clases.dias = DIAS_SEMANA.filter((d) => elegidos.includes(d));
      dlg.close();
      marcarSucio();
    };
  }

  function modalBeneficiosYNota() {
    const dlg = crearDialogo(
      "Editar beneficios incluidos y nota",
      `<label>Qué incluye la mensualidad (una línea por punto)<textarea name="incluye" rows="6">${esc((D.clases.incluye || []).join("\n"))}</textarea></label>
       <label>Nota al pie de la tarjeta<textarea name="nota" rows="2">${esc(D.clases.nota || "")}</textarea></label>`
    );
    $("#edModalForm").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      D.clases.incluye = String(f.get("incluye") || "")
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean);
      D.clases.nota = String(f.get("nota") || "").trim();
      dlg.close();
      marcarSucio();
    };
  }

  function modalFichaMatricula() {
    D.ficha = D.ficha || {};
    const F = D.ficha;
    const dlg = crearDialogo(
      "Editar Ficha de Matrícula",
      `<label>Título de la ficha<input type="text" name="titulo" value="${esc(F.titulo || "Ficha de matrícula")}" required maxlength="70"></label>
       <label>Descripción / indicaciones<textarea name="descripcion" rows="2" maxlength="220">${esc(F.descripcion || "")}</textarea></label>
       <label>Opciones del campo «Experiencia» (una por línea)<textarea name="experiencias" rows="4">${esc((F.experiencias || []).join("\n"))}</textarea></label>
       <div class="ed-grid2">
         <label>Texto de ayuda en Comentario<input type="text" name="comentarioPlaceholder" value="${esc(F.comentarioPlaceholder || "Algo extra para tener en cuenta…")}" maxlength="100"></label>
         <label>Texto del botón enviar<input type="text" name="botonTexto" value="${esc(F.botonTexto || "Enviar ficha por WhatsApp")}" maxlength="60"></label>
       </div>`
    );
    $("#edModalForm").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      F.titulo = String(f.get("titulo") || "").trim() || "Ficha de matrícula";
      F.descripcion = String(f.get("descripcion") || "").trim();
      const exps = String(f.get("experiencias") || "")
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean);
      F.experiencias = exps.length ? exps : ["Nunca he practicado"];
      F.comentarioPlaceholder = String(f.get("comentarioPlaceholder") || "").trim();
      F.botonTexto = String(f.get("botonTexto") || "").trim() || "Enviar ficha por WhatsApp";
      dlg.close();
      marcarSucio();
    };
  }

  function modalHorario(idx = null) {
    const h = idx !== null ? D.clases.horarios[idx] : { grupo: "", edad: "", hora: "" };
    const dlg = crearDialogo(
      idx !== null ? "Editar turno y horario" : "Agregar nuevo turno y horario",
      `<label>Nombre del turno<input type="text" name="grupo" value="${esc(h.grupo)}" required placeholder="Ej. 1er. Turno o 6to. Turno" maxlength="40"></label>
       <div class="ed-grid2">
         <label>Nivel / edades<input type="text" name="edad" value="${esc(h.edad)}" required placeholder="Ej. Principiantes y avanzados · 7 años a más" maxlength="70"></label>
         <label>Horario<input type="text" name="hora" value="${esc(h.hora)}" required placeholder="Ej. 9:00 – 10:00 am" maxlength="40"></label>
       </div>`
    );
    $("#edModalForm").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const item = {
        grupo: String(f.get("grupo") || "").trim(),
        edad: String(f.get("edad") || "").trim(),
        hora: String(f.get("hora") || "").trim()
      };
      if (!item.grupo) return;
      if (idx !== null) D.clases.horarios[idx] = item;
      else D.clases.horarios.push(item);
      dlg.close();
      marcarSucio();
    };
  }

  function extraerCoordsGoogleMaps(texto) {
    const s = String(texto || "");
    const patrones = [
      /@(-?\d+\.\d+),(-?\d+\.\d+)/,
      /[?&]q=(-?\d+\.\d+),(-?\d+\.\d+)/,
      /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
      /(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/
    ];
    for (const re of patrones) {
      const m = s.match(re);
      if (m) return { lat: Number(m[1]), lon: Number(m[2]) };
    }
    return null;
  }

  function modalContactoYPagos() {
    const c = D.contacto;
    const dlg = crearDialogo(
      "Editar contacto, pagos, redes y ubicación del dojo",
      `<div class="ed-grid2">
         <label>Subtítulo de sección<input type="text" name="eyebrow" value="${esc(c.eyebrow || "Hablemos")}" maxlength="40"></label>
         <label>Título de sección<input type="text" name="titulo" value="${esc(c.titulo || "Contacto")}" maxlength="40"></label>
         <label>Yape / Plin<input type="text" name="yape" value="${esc(c.yape)}" placeholder="900 000 000"></label>
         <label>WhatsApp (con 51 delante, sin +)<input type="text" name="whatsapp" value="${esc(c.whatsapp)}" placeholder="51900000000"></label>
         <label>Teléfono visible<input type="text" name="telefono" value="${esc(c.telefono)}" placeholder="+51 900 000 000"></label>
         <label>Correo electrónico<input type="email" name="email" value="${esc(c.email)}"></label>
       </div>
       <div class="ed-grid2">
         <label>Dirección del dojo<input type="text" name="direccion" value="${esc(c.direccion)}"></label>
         <label>Referencia / lugar del karate<input type="text" name="lugarMapa" value="${esc(c.lugarMapa || "")}" placeholder="Ej. Tarma, Junín"></label>
       </div>

       <div class="ed-sec-box">
         <h4>📍 Ubicación en el mapa del dojo</h4>
         <div style="display:flex;gap:.45rem">
           <input type="text" id="edMapSearch" placeholder="Busca un lugar (ej. Coliseo Tarma, Jr. Lima Tarma)…" style="flex:1">
           <button type="button" class="ed-btn" id="edMapSearchBtn">🔎 Buscar</button>
         </div>
         <div class="ed-map-res" id="edMapRes"></div>
         <div style="display:flex;gap:.45rem;margin-top:.2rem">
           <input type="text" id="edGmapsUrl" placeholder="O pega un enlace de Google Maps (ej. https://maps.google.com/...)" style="flex:1">
           <button type="button" class="ed-btn ed-btn-ghost" id="edGmapsBtn">Usar enlace</button>
         </div>
         <div class="ed-grid2">
           <label>Latitud<input type="number" step="any" name="lat" id="edLat" value="${c.mapa?.lat ?? -11.4189}"></label>
           <label>Longitud<input type="number" step="any" name="lon" id="edLon" value="${c.mapa?.lon ?? -75.6903}"></label>
         </div>
       </div>

       <div class="ed-grid2">
         <label>Facebook (URL)<input type="url" name="facebook" value="${esc(c.facebook || "")}" placeholder="https://facebook.com/..."></label>
         <label>Instagram (URL)<input type="url" name="instagram" value="${esc(c.instagram || "")}" placeholder="https://instagram.com/..."></label>
         <label>TikTok (URL)<input type="url" name="tiktok" value="${esc(c.tiktok || "")}" placeholder="https://tiktok.com/..."></label>
         <label>Pie de página (opcional)<input type="text" name="piePagina" value="${esc(D.club.piePagina || "")}" placeholder="Automático si está vacío"></label>
       </div>`
    );

    $("#edGmapsBtn").onclick = () => {
      const coords = extraerCoordsGoogleMaps($("#edGmapsUrl").value);
      if (!coords) {
        toast("No encontré coordenadas en ese enlace (copia el enlace completo con @lat,lon)");
        return;
      }
      $("#edLat").value = coords.lat;
      $("#edLon").value = coords.lon;
      toast("✓ Coordenadas extraídas para el mapa");
    };

    $("#edMapSearchBtn").onclick = async () => {
      const q = $("#edMapSearch").value.trim();
      const box = $("#edMapRes");
      if (q.length < 3) {
        toast("Escribe al menos 3 letras del lugar");
        return;
      }
      box.innerHTML = `<p class="ed-hint">Buscando ubicación…</p>`;
      try {
        const resp = await fetch(`/api/buscar-lugar?q=${encodeURIComponent(q)}`, { credentials: "same-origin" });
        const res = await resp.json().catch(() => ({}));
        if (!resp.ok || !res.ok) throw new Error(res.error || "Sin resultados");
        const lista = res.lugares || [];
        if (!lista.length) {
          box.innerHTML = `<p class="ed-hint">No se encontraron lugares con ese nombre. Prueba agregando la ciudad (ej. «Tarma, Perú»).</p>`;
          return;
        }
        box.innerHTML = lista
          .map(
            (l) =>
              `<button type="button" class="ed-map-item" data-lat="${l.lat}" data-lon="${l.lon}" data-nom="${esc(l.nombre)}">📍 ${esc(l.nombre)}</button>`
          )
          .join("");
      } catch (err) {
        box.innerHTML = `<p class="ed-err">${esc(err.message)}</p>`;
      }
    };

    $("#edMapRes").addEventListener("click", (e) => {
      const b = e.target.closest(".ed-map-item");
      if (!b) return;
      $("#edLat").value = b.dataset.lat;
      $("#edLon").value = b.dataset.lon;
      const corto = b.dataset.nom.split(",").slice(0, 2).join(",").trim();
      if (corto) $("#edModalForm").elements.lugarMapa.value = corto;
      $("#edMapRes").innerHTML = `<p class="ed-hint" style="color:#6ee7b7">✓ Ubicación seleccionada: ${esc(corto)}</p>`;
    });

    $("#edModalForm").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      c.eyebrow = String(f.get("eyebrow") || "").trim() || "Hablemos";
      c.titulo = String(f.get("titulo") || "").trim() || "Contacto";
      c.yape = String(f.get("yape") || "").trim();
      c.whatsapp = String(f.get("whatsapp") || "").replace(/\D/g, "");
      c.telefono = String(f.get("telefono") || "").trim();
      c.email = String(f.get("email") || "").trim();
      c.direccion = String(f.get("direccion") || "").trim();
      c.lugarMapa = String(f.get("lugarMapa") || "").trim();
      c.facebook = String(f.get("facebook") || "").trim();
      c.instagram = String(f.get("instagram") || "").trim();
      c.tiktok = String(f.get("tiktok") || "").trim();
      c.mapa = { lat: Number(f.get("lat")) || -11.4189, lon: Number(f.get("lon")) || -75.6903 };
      D.club.piePagina = String(f.get("piePagina") || "").trim();
      dlg.close();
      marcarSucio();
    };
  }

  function modalTorneo(idx = null) {
    const t = idx !== null ? D.torneos[idx] : { fecha: new Date().toISOString().slice(0, 10), nombre: "", lugar: "", categoria: "", detalle: "" };
    const dlg = crearDialogo(
      idx !== null ? "Editar torneo" : "Agregar próximo torneo",
      `<div class="ed-grid2">
         <label>Fecha del torneo<input type="date" name="fecha" value="${esc(t.fecha)}" required></label>
         <label>Ciudad / lugar<input type="text" name="lugar" value="${esc(t.lugar)}" required placeholder="Ej. Huancayo"></label>
       </div>
       <label>Nombre del torneo<input type="text" name="nombre" value="${esc(t.nombre)}" required placeholder="Ej. Torneo Regional Junín"></label>
       <label>Categoría / etiqueta<input type="text" name="categoria" value="${esc(t.categoria)}" placeholder="Ej. Kata y kumite"></label>
       <label>Detalle / nota<textarea name="detalle" rows="2" placeholder="Ej. Salida en grupo desde Tarma.">${esc(t.detalle)}</textarea></label>`
    );
    $("#edModalForm").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const item = {
        fecha: String(f.get("fecha") || "").trim(),
        nombre: String(f.get("nombre") || "").trim(),
        lugar: String(f.get("lugar") || "").trim(),
        categoria: String(f.get("categoria") || "").trim(),
        detalle: String(f.get("detalle") || "").trim()
      };
      if (!item.nombre || !item.fecha) return;
      if (idx !== null) D.torneos[idx] = item;
      else D.torneos.push(item);
      dlg.close();
      marcarSucio();
    };
  }

  function modalResultado(origen = "resultado", idx = null) {
    let r = { fecha: new Date().toISOString().slice(0, 10), nombre: "", resultado: "" };
    if (idx !== null && origen === "resultado") r = D.resultados[idx];
    if (idx !== null && origen === "torneo") {
      const t = D.torneos[idx];
      r = { fecha: t.fecha, nombre: t.nombre, resultado: "Finalizado" };
    }
    const dlg = crearDialogo(
      idx !== null ? "Editar resultado reciente" : "Agregar resultado reciente",
      `<div class="ed-grid2">
         <label>Fecha<input type="date" name="fecha" value="${esc(r.fecha)}" required></label>
         <label>Resultado / medallas<input type="text" name="resultado" value="${esc(r.resultado)}" required placeholder="Ej. 3 oros · 5 platas · 4 bronces"></label>
       </div>
       <label>Nombre del torneo<input type="text" name="nombre" value="${esc(r.nombre)}" required placeholder="Ej. Open Valle del Mantaro"></label>`
    );
    $("#edModalForm").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const item = {
        fecha: String(f.get("fecha") || "").trim(),
        nombre: String(f.get("nombre") || "").trim(),
        resultado: String(f.get("resultado") || "").trim()
      };
      if (!item.nombre || !item.fecha) return;
      if (idx !== null && origen === "resultado") {
        D.resultados[idx] = item;
      } else if (idx !== null && origen === "torneo") {
        D.torneos.splice(idx, 1);
        D.resultados.push(item);
      } else {
        D.resultados.push(item);
      }
      dlg.close();
      marcarSucio();
    };
  }

  async function agregarFotosGaleria() {
    const files = await elegirArchivo(true);
    if (!files.length) return;
    for (const file of files) {
      try {
        const sub = await subirImagenInteractiva(file, "galeria", 1600);
        const tituloDef = (file.name || "Momento en el dojo").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
        D.galeria.push({ src: sub.url, publicId: sub.publicId || "", titulo: tituloDef || "Momento en el dojo" });
        marcarSucio();
      } catch (err) {
        toast("⚠️ " + err.message);
      }
    }
  }

  async function cambiarFotoGaleria(idx) {
    const files = await elegirArchivo(false);
    if (!files.length) return;
    try {
      const sub = await subirImagenInteractiva(files[0], "galeria", 1600);
      const prev = D.galeria[idx];
      if (prev.publicId) estado.pendientesBorrar.push(prev.publicId);
      prev.src = sub.url;
      prev.publicId = sub.publicId || "";
      marcarSucio();
    } catch (err) {
      toast("⚠️ " + err.message);
    }
  }

  function modalTituloGaleria(idx) {
    const g = D.galeria[idx];
    const dlg = crearDialogo(
      "Editar título de la foto",
      `<label>Título visible<input type="text" name="titulo" value="${esc(g.titulo)}" required maxlength="80"></label>`
    );
    $("#edModalForm").onsubmit = (e) => {
      e.preventDefault();
      g.titulo = String(new FormData(e.target).get("titulo") || "").trim() || g.titulo;
      dlg.close();
      marcarSucio();
    };
  }

  // ============================================================
  // MODALES DE EDICIÓN — TIENDA Y RECOMENDADOR
  // ============================================================

  function modalProducto(idx = null) {
    const esNuevo = idx === null;
    const orig = esNuevo
      ? {
          id: "prod-" + Date.now().toString(36),
          nombre: "",
          icono: "gi",
          badge: "",
          recomendado: false,
          agotado: false,
          desc: "",
          opcion: "Talla",
          colores: [],
          variantes: [["Único", 50]],
          img: "",
          publicId: ""
        }
      : JSON.parse(JSON.stringify(D.tienda.productos[idx]));

    let tempImg = orig.img || "";
    let tempPublicId = orig.publicId || "";
    const vars = Array.isArray(orig.variantes) && orig.variantes.length ? orig.variantes : [["Único", 50]];
    const colsSel = new Set(orig.colores || []);

    const filaVarHtml = (v = ["", 0]) =>
      `<div class="ed-var-row">
         <input type="text" class="v-nom" value="${esc(v[0])}" placeholder="Ej. Talla 2 o Único" required>
         <input type="number" class="v-pre" value="${Number(v[1]) || 0}" min="0" step="1" placeholder="Precio S/" required>
         <button type="button" class="ed-btn ed-btn-danger ed-btn-ic" data-del-var>×</button>
       </div>`;

    const dlg = crearDialogo(
      esNuevo ? "Agregar nuevo producto" : `Editar: ${orig.nombre}`,
      `<div class="ed-img-prev">
         <div id="edProdPrev">${tempImg ? `<img src="${esc(tempImg)}" alt="">` : `<div style="width:84px;height:84px;display:grid;place-items:center;background:#1a1920;border-radius:10px;font-size:2rem">🥋</div>`}</div>
         <div style="display:grid;gap:.4rem">
           <div style="display:flex;gap:.4rem;flex-wrap:wrap">
             <button type="button" class="ed-btn" id="edProdUpload">📷 Subir foto real</button>
             <button type="button" class="ed-btn ed-btn-ghost" id="edProdClearImg" ${tempImg ? "" : "hidden"}>Usar dibujo</button>
           </div>
           <p class="ed-hint">Se optimiza sola a WebP liviano antes de subir.</p>
         </div>
       </div>
       <div class="ed-grid2">
         <label>Nombre del producto<input type="text" name="nombre" value="${esc(orig.nombre)}" required maxlength="80" placeholder="Ej. Karategi de entrenamiento"></label>
         <label>Categoría / dibujo base<select name="icono">${ICONOS_TIENDA.map(([k, t]) => `<option value="${k}" ${orig.icono === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>
       </div>
       <label>Descripción corta<textarea name="desc" rows="2" maxlength="180" placeholder="Material, uso, qué incluye…">${esc(orig.desc || "")}</textarea></label>
       <div class="ed-grid2">
         <label>Etiqueta opcional<input type="text" name="badge" value="${esc(orig.badge || "")}" placeholder="Ej. Más vendido, Nuevo, Kumite"></label>
         <label>Nombre de la opción<input type="text" name="opcion" value="${esc(orig.opcion || "Talla")}" placeholder="Talla o Color"></label>
       </div>
       <div style="display:flex;gap:1.2rem;flex-wrap:wrap">
         <label class="ed-chk"><input type="checkbox" name="recomendado" ${orig.recomendado ? "checked" : ""}> ⭐ Destacar en Recomendados</label>
         <label class="ed-chk"><input type="checkbox" name="agotado" ${orig.agotado ? "checked" : ""}> 🚫 Marcar como Agotado</label>
       </div>
       <div>
         <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.4rem">
           <label style="margin:0">Variantes (talla/opción y precio en S/)</label>
           <button type="button" class="ed-btn" id="edAddVar">+ Agregar opción</button>
         </div>
         <div class="ed-var-list" id="edVarList">${vars.map(filaVarHtml).join("")}</div>
         <p class="ed-hint" style="margin-top:.3rem">Si tiene un solo precio, deja una única fila (ej. «Único»).</p>
       </div>
       <div>
         <label style="margin-bottom:.4rem">Colores opcionales (deja vacío si no aplica)</label>
         <div class="ed-colors-pick">${COLORES_LISTA.map((c) => `<label class="ed-color-opt"><input type="checkbox" name="colores" value="${c}" ${colsSel.has(c) ? "checked" : ""}> ${c}</label>`).join("")}</div>
       </div>`
    );

    const varList = $("#edVarList");
    $("#edAddVar").onclick = () => varList.insertAdjacentHTML("beforeend", filaVarHtml(["", 50]));
    varList.addEventListener("click", (e) => {
      const b = e.target.closest("[data-del-var]");
      if (!b) return;
      if (varList.children.length <= 1) {
        toast("Debe haber al menos una opción con precio");
        return;
      }
      b.closest(".ed-var-row").remove();
    });

    $("#edProdUpload").onclick = async () => {
      const files = await elegirArchivo(false);
      if (!files.length) return;
      try {
        const sub = await subirImagenInteractiva(files[0], "tienda", 1000);
        if (tempPublicId && tempPublicId !== orig.publicId) {
          estado.pendientesBorrar.push(tempPublicId);
        }
        tempImg = sub.url;
        tempPublicId = sub.publicId || "";
        $("#edProdPrev").innerHTML = `<img src="${esc(tempImg)}" alt="">`;
        $("#edProdClearImg").hidden = false;
      } catch (err) {
        toast("⚠️ " + err.message);
      }
    };
    $("#edProdClearImg").onclick = () => {
      tempImg = "";
      tempPublicId = "";
      $("#edProdPrev").innerHTML = `<div style="width:84px;height:84px;display:grid;place-items:center;background:#1a1920;border-radius:10px;font-size:2rem">🥋</div>`;
      $("#edProdClearImg").hidden = true;
    };

    $("#edModalForm").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const nuevasVars = [...varList.querySelectorAll(".ed-var-row")]
        .map((r) => [r.querySelector(".v-nom").value.trim(), Math.max(0, Number(r.querySelector(".v-pre").value) || 0)])
        .filter((v) => v[0]);
      if (!nuevasVars.length) {
        toast("Agrega al menos una talla/opción");
        return;
      }
      const colores = f.getAll("colores");
      if (orig.publicId && orig.publicId !== tempPublicId) {
        estado.pendientesBorrar.push(orig.publicId);
      }

      const prod = {
        id: orig.id,
        nombre: String(f.get("nombre") || "").trim(),
        icono: String(f.get("icono") || "gi"),
        badge: String(f.get("badge") || "").trim(),
        recomendado: Boolean(f.get("recomendado")),
        agotado: Boolean(f.get("agotado")),
        desc: String(f.get("desc") || "").trim(),
        opcion: String(f.get("opcion") || "Talla").trim() || "Talla",
        variantes: nuevasVars
      };
      if (colores.length) prod.colores = colores;
      if (tempImg) {
        prod.img = tempImg;
        if (tempPublicId) prod.publicId = tempPublicId;
      }

      if (esNuevo) D.tienda.productos.push(prod);
      else D.tienda.productos[idx] = prod;
      dlg.close();
      marcarSucio();
    };
  }

  function modalGuiaYRecomendaciones() {
    const guia = D.tienda.guiaTallas || [];
    const recs = D.tienda.recomendaciones || { principiante: [], intermedio: [], competencia: [] };
    const prods = D.tienda.productos || [];

    const filaTallaHtml = (r = ["", "", ""]) =>
      `<div class="ed-talla-row">
         <input type="text" class="t-talla" value="${esc(r[0])}" placeholder="Talla" required>
         <input type="text" class="t-est" value="${esc(r[1])}" placeholder="130 – 140 cm" required>
         <input type="text" class="t-edad" value="${esc(r[2])}" placeholder="8 – 9 años">
         <button type="button" class="ed-btn ed-btn-danger ed-btn-ic" data-del-talla>×</button>
       </div>`;

    const grupoRec = (clave, titulo) => {
      const sel = new Set(recs[clave] || []);
      return `<div class="ed-rec-group">
        <h4>Nivel ${titulo}</h4>
        <div class="ed-rec-checks">
          ${prods.map((p) => `<label class="ed-chk"><input type="checkbox" name="rec_${clave}" value="${esc(p.id)}" ${sel.has(p.id) ? "checked" : ""}> ${esc(p.nombre)}</label>`).join("")}
        </div>
      </div>`;
    };

    const dlg = crearDialogo(
      "Editar sistema de recomendación y guía de tallas",
      `<div>
         <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.4rem">
           <label style="margin:0">Tabla de tallas (el recomendador usa estos rangos en cm)</label>
           <button type="button" class="ed-btn" id="edAddTalla">+ Agregar talla</button>
         </div>
         <div class="ed-var-list" id="edTallasList">${guia.map(filaTallaHtml).join("")}</div>
       </div>
       <div style="display:grid;gap:.6rem">
         <label style="margin:0">Productos sugeridos según nivel del alumno</label>
         ${grupoRec("principiante", "Principiante")}
         ${grupoRec("intermedio", "Intermedio")}
         ${grupoRec("competencia", "Competencia")}
       </div>
       <label>Nota al pie de la tienda<textarea name="nota" rows="2">${esc(D.tienda.nota || "")}</textarea></label>`
    );

    const tList = $("#edTallasList");
    $("#edAddTalla").onclick = () => tList.insertAdjacentHTML("beforeend", filaTallaHtml(["", "", ""]));
    tList.addEventListener("click", (e) => {
      const b = e.target.closest("[data-del-talla]");
      if (b) b.closest(".ed-talla-row").remove();
    });

    $("#edModalForm").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      D.tienda.guiaTallas = [...tList.querySelectorAll(".ed-talla-row")]
        .map((r) => [
          r.querySelector(".t-talla").value.trim(),
          r.querySelector(".t-est").value.trim(),
          r.querySelector(".t-edad").value.trim()
        ])
        .filter((r) => r[0] && r[1]);
      D.tienda.recomendaciones = {
        principiante: f.getAll("rec_principiante"),
        intermedio: f.getAll("rec_intermedio"),
        competencia: f.getAll("rec_competencia")
      };
      D.tienda.nota = String(f.get("nota") || "").trim();
      dlg.close();
      marcarSucio();
    };
  }

  // ============================================================
  // DECORADOR IN-PLACE (agrega los controles interactivos al DOM)
  // ============================================================

  function limpiarDecoraciones() {
    document.querySelectorAll(".ed-inj").forEach((el) => el.remove());
  }

  function decorarMarcaHeader() {
    const bw = $("#brandWrap");
    if (bw) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ed-btn ed-btn-ic ed-inj";
      b.title = "Editar ícono, logo y nombre";
      b.textContent = "✏️";
      b.onclick = modalClubYLogo;
      bw.appendChild(b);
    }
  }

  function decorarInicio() {
    decorarMarcaHeader();

    // 1. Portada del club
    const heroTop = $("#heroTop");
    if (heroTop) {
      const wrap = document.createElement("div");
      wrap.className = "ed-block-bar ed-inj";
      wrap.style.justifyContent = "center";
      wrap.innerHTML = `
        <button type="button" class="ed-btn" data-a="club">✏️ Editar logo, nombre y lema</button>
        <button type="button" class="ed-btn ed-btn-ghost" data-a="tema">🎨 Fondo y Kanjis</button>`;
      wrap.onclick = (e) => {
        const a = e.target.closest("button")?.dataset.a;
        if (a === "club") modalClubYLogo();
        if (a === "tema") modalFondoYKanjis();
      };
      heroTop.appendChild(wrap);
    }

    // 2. Puerta Matrícula ("Entrena con nosotros" + foto + texto + precio + días)
    const doorMat = $("#doorMatricula");
    if (doorMat) {
      const barM = document.createElement("div");
      barM.className = "ed-door-bar ed-inj";
      barM.innerHTML = `
        <button type="button" class="ed-btn" data-act="img">📷 ${D.clases.portadaImg ? "Cambiar imagen" : "Poner imagen"}</button>
        ${D.clases.portadaImg ? `<button type="button" class="ed-btn ed-btn-ghost" data-act="delimg">✕ Quitar</button>` : ""}
        <button type="button" class="ed-btn ed-btn-ghost" data-act="txt">✏️ Texto</button>
        <button type="button" class="ed-btn ed-btn-ghost" data-act="precio">💰 Precio</button>
        <button type="button" class="ed-btn ed-btn-ghost" data-act="dias">📅 Días</button>`;
      barM.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const act = e.target.closest("button")?.dataset.act;
        if (act === "img") cambiarImagenPortadaMatricula();
        if (act === "delimg") {
          if (D.clases.portadaPublicId) estado.pendientesBorrar.push(D.clases.portadaPublicId);
          D.clases.portadaImg = "";
          D.clases.portadaPublicId = "";
          marcarSucio();
        }
        if (act === "txt") modalPuertaMatricula();
        if (act === "precio") modalPlanYPrecio();
        if (act === "dias") modalDiasClase();
      };
      doorMat.prepend(barM);
    }

    // Puerta Tienda
    const doorTienda = $("#doorTienda");
    if (doorTienda) {
      const bar = document.createElement("div");
      bar.className = "ed-door-bar ed-inj";
      bar.innerHTML = `<button type="button" class="ed-btn" data-act="img">📷 Cambiar imagen</button>
        ${D.tienda.portadaImg ? `<button type="button" class="ed-btn ed-btn-ghost" data-act="svg">↺ Usar dibujo</button>` : ""}
        <button type="button" class="ed-btn ed-btn-ghost" data-act="txt">✏️ Texto</button>`;
      bar.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const act = e.target.closest("button")?.dataset.act;
        if (act === "img") cambiarImagenPortadaTienda();
        if (act === "svg") {
          if (D.tienda.portadaPublicId) estado.pendientesBorrar.push(D.tienda.portadaPublicId);
          D.tienda.portadaImg = "";
          D.tienda.portadaPublicId = "";
          marcarSucio();
        }
        if (act === "txt") modalTiendaOficial();
      };
      doorTienda.prepend(bar);
    }

    // 3. Título Matrícula y Precio
    const titMat = $("#tituloMatricula");
    if (titMat) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ed-btn ed-inj";
      b.style.marginLeft = ".6rem";
      b.style.verticalAlign = "middle";
      b.textContent = "✏️ Editar títulos y precio";
      b.onclick = modalPlanYPrecio;
      titMat.parentElement.appendChild(b);
    }

    const priceWrap = $("#planPriceWrap");
    if (priceWrap) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ed-btn ed-inj";
      b.style.marginLeft = ".6rem";
      b.textContent = "✏️ Precio";
      b.onclick = modalPlanYPrecio;
      priceWrap.appendChild(b);
    }

    // 4. Días de clase
    const diasWrap = $("#dias");
    if (diasWrap) {
      diasWrap.querySelectorAll(".day").forEach((el) => {
        const idx = Number(el.dataset.dayI);
        const x = document.createElement("button");
        x.type = "button";
        x.className = "ed-day-x ed-inj";
        x.title = "Quitar día";
        x.textContent = "×";
        x.onclick = () => {
          if (D.clases.dias.length <= 1) {
            toast("Debe quedar al menos un día de clases");
            return;
          }
          D.clases.dias.splice(idx, 1);
          marcarSucio();
        };
        el.appendChild(x);
      });
      const add = document.createElement("button");
      add.type = "button";
      add.className = "ed-add-day ed-inj";
      add.textContent = "+ Agregar día";
      add.onclick = modalDiasClase;
      diasWrap.appendChild(add);
    }

    // 5. Beneficios y nota
    const inc = $("#incluye");
    if (inc) {
      const bar = document.createElement("div");
      bar.className = "ed-block-bar ed-inj";
      bar.innerHTML = `<button type="button" class="ed-btn">✏️ Editar beneficios y nota</button>`;
      bar.querySelector("button").onclick = modalBeneficiosYNota;
      inc.after(bar);
    }

    // 6. Horarios por grupo (↑ y ↓)
    const horWrap = $("#horarios");
    if (horWrap) {
      const totalH = D.clases.horarios.length;
      horWrap.querySelectorAll(".hour").forEach((el) => {
        const idx = Number(el.dataset.hourI);
        const ctrls = document.createElement("div");
        ctrls.className = "ed-bar-mini ed-inj";
        ctrls.innerHTML = `
          <button type="button" class="ed-btn ed-btn-ic" data-a="e" title="Editar">✏️</button>
          <button type="button" class="ed-btn ed-btn-ghost ed-btn-ic" data-a="u" title="Subir" ${idx === 0 ? "disabled" : ""}>↑</button>
          <button type="button" class="ed-btn ed-btn-ghost ed-btn-ic" data-a="dn" title="Bajar" ${idx === totalH - 1 ? "disabled" : ""}>↓</button>
          <button type="button" class="ed-btn ed-btn-danger ed-btn-ic" data-a="d" title="Eliminar">🗑️</button>`;
        ctrls.onclick = (ev) => {
          const a = ev.target.closest("button")?.dataset.a;
          if (a === "e") modalHorario(idx);
          if (a === "u" && idx > 0) {
            [D.clases.horarios[idx - 1], D.clases.horarios[idx]] = [D.clases.horarios[idx], D.clases.horarios[idx - 1]];
            marcarSucio();
          }
          if (a === "dn" && idx < D.clases.horarios.length - 1) {
            [D.clases.horarios[idx + 1], D.clases.horarios[idx]] = [D.clases.horarios[idx], D.clases.horarios[idx + 1]];
            marcarSucio();
          }
          if (a === "d") {
            D.clases.horarios.splice(idx, 1);
            marcarSucio();
          }
        };
        el.appendChild(ctrls);
      });
      const addG = document.createElement("button");
      addG.type = "button";
      addG.className = "ed-add-box ed-inj";
      addG.textContent = "+ Agregar turno / horario";
      addG.onclick = () => modalHorario(null);
      horWrap.appendChild(addG);
    }

    // 7. Ficha de matrícula
    const fichaHead = $("#fichaHead");
    if (fichaHead) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ed-btn ed-inj";
      b.textContent = "✏️ Editar ficha de matrícula";
      b.onclick = modalFichaMatricula;
      fichaHead.appendChild(b);
    }

    // 8. Formas de pago (Yape/Plin) y Contacto + Mapa
    const payBox = $("#payBox");
    if (payBox) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ed-btn ed-inj";
      b.style.justifySelf = "start";
      b.style.marginTop = ".4rem";
      b.textContent = "✏️ Editar Yape/Plin y contacto";
      b.onclick = modalContactoYPagos;
      payBox.appendChild(b);
    }
    const contactoCol = $("#contactoCol");
    if (contactoCol) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ed-btn ed-btn-save ed-inj";
      b.style.marginTop = "1rem";
      b.textContent = "✏️ Editar contacto, redes y lugar en el mapa";
      b.onclick = modalContactoYPagos;
      contactoCol.appendChild(b);
    }

    // 9. Próximos torneos
    const tHead = $("#torneosHead");
    if (tHead) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ed-btn ed-btn-save ed-inj";
      b.textContent = "+ Nuevo torneo";
      b.onclick = () => modalTorneo(null);
      tHead.appendChild(b);
    }
    $("#listaTorneos").querySelectorAll(".t").forEach((el) => {
      const idx = Number(el.dataset.torneoI);
      const ctrls = document.createElement("div");
      ctrls.className = "ed-bar-mini ed-bar-float ed-inj";
      ctrls.innerHTML = `<button type="button" class="ed-btn ed-btn-ic" data-a="e" title="Editar">✏️</button>
        <button type="button" class="ed-btn ed-btn-danger ed-btn-ic" data-a="d" title="Eliminar">🗑️</button>`;
      ctrls.onclick = (ev) => {
        const a = ev.target.closest("button")?.dataset.a;
        if (a === "e") modalTorneo(idx);
        if (a === "d" && confirm("¿Eliminar este torneo?")) {
          D.torneos.splice(idx, 1);
          marcarSucio();
        }
      };
      el.appendChild(ctrls);
    });

    // 10. Resultados recientes
    const rHead = $("#resultadosHead");
    if (rHead) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ed-btn ed-inj";
      b.style.marginBottom = "1rem";
      b.textContent = "+ Nuevo resultado";
      b.onclick = () => modalResultado("resultado", null);
      rHead.appendChild(b);
    }
    $("#listaResultados").querySelectorAll(".r").forEach((el) => {
      const origen = el.dataset.resOrigen;
      const idx = Number(el.dataset.resI);
      const ctrls = document.createElement("div");
      ctrls.className = "ed-bar-mini ed-inj";
      ctrls.innerHTML = `<button type="button" class="ed-btn ed-btn-ic" data-a="e" title="Editar resultado">✏️</button>
        <button type="button" class="ed-btn ed-btn-danger ed-btn-ic" data-a="d" title="Eliminar">🗑️</button>`;
      ctrls.onclick = (ev) => {
        const a = ev.target.closest("button")?.dataset.a;
        if (a === "e") modalResultado(origen, idx);
        if (a === "d" && confirm("¿Eliminar este resultado?")) {
          if (origen === "resultado") D.resultados.splice(idx, 1);
          else D.torneos.splice(idx, 1);
          marcarSucio();
        }
      };
      el.appendChild(ctrls);
    });

    // 11. Galería (mover izquierda ← y derecha → funcionando al instante)
    const gHead = $("#galeriaHead");
    if (gHead) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ed-btn ed-btn-save ed-inj";
      b.textContent = "📷 + Subir fotos";
      b.onclick = agregarFotosGaleria;
      gHead.appendChild(b);
    }
    const totalG = D.galeria.length;
    $("#grid").querySelectorAll(".ph").forEach((el) => {
      const idx = Number(el.dataset.i);
      const ctrls = document.createElement("div");
      ctrls.className = "ed-bar-mini ed-bar-float ed-inj";
      ctrls.innerHTML = `
        <button type="button" class="ed-btn ed-btn-ic" data-a="img" title="Cambiar foto">📷</button>
        <button type="button" class="ed-btn ed-btn-ic" data-a="tit" title="Editar título">✏️</button>
        <button type="button" class="ed-btn ed-btn-ghost ed-btn-ic" data-a="l" title="Mover izquierda" ${idx === 0 ? "disabled" : ""}>←</button>
        <button type="button" class="ed-btn ed-btn-ghost ed-btn-ic" data-a="r" title="Mover derecha" ${idx === totalG - 1 ? "disabled" : ""}>→</button>
        <button type="button" class="ed-btn ed-btn-danger ed-btn-ic" data-a="d" title="Eliminar">🗑️</button>`;
      ctrls.onclick = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const a = ev.target.closest("button")?.dataset.a;
        if (a === "img") cambiarFotoGaleria(idx);
        if (a === "tit") modalTituloGaleria(idx);
        if (a === "l" && idx > 0) {
          [D.galeria[idx - 1], D.galeria[idx]] = [D.galeria[idx], D.galeria[idx - 1]];
          marcarSucio();
        }
        if (a === "r" && idx < D.galeria.length - 1) {
          [D.galeria[idx + 1], D.galeria[idx]] = [D.galeria[idx], D.galeria[idx + 1]];
          marcarSucio();
        }
        if (a === "d" && confirm("¿Eliminar esta foto de la galería?")) {
          const quitada = D.galeria.splice(idx, 1)[0];
          if (quitada && quitada.publicId) estado.pendientesBorrar.push(quitada.publicId);
          marcarSucio();
        }
      };
      el.appendChild(ctrls);
    });
  }

  function decorarTienda() {
    decorarMarcaHeader();

    // 1. Portada Tienda Oficial (eyebrow, título, descripción, fondo y kanji)
    const heroWrap = $("#shopHeroWrap");
    if (heroWrap) {
      const bar = document.createElement("div");
      bar.className = "ed-block-bar ed-inj";
      bar.style.marginBottom = ".8rem";
      bar.innerHTML = `
        <button type="button" class="ed-btn ed-btn-save" data-a="hero">✏️ Editar Tienda Oficial</button>
        <button type="button" class="ed-btn ed-btn-ghost" data-a="tema">🎨 Fondo y Kanji</button>`;
      bar.onclick = (e) => {
        const a = e.target.closest("button")?.dataset.a;
        if (a === "hero") modalTiendaOficial();
        if (a === "tema") modalFondoYKanjis();
      };
      heroWrap.prepend(bar);
    }

    // 2. Botón + Nuevo producto
    const tHead = $("#tiendaHead");
    if (tHead) {
      const bar = document.createElement("div");
      bar.className = "ed-block-bar ed-inj";
      bar.innerHTML = `<button type="button" class="ed-btn ed-btn-save" data-a="new">+ Nuevo producto</button>`;
      bar.onclick = (e) => {
        if (e.target.closest("button")?.dataset.a === "new") modalProducto(null);
      };
      tHead.appendChild(bar);
    }

    // 3. Controles en cada tarjeta de producto (← y → respetando el filtro visible)
    const cards = [...$("#productos").querySelectorAll(".prod")];
    const indicesVisibles = cards.map((c) => Number(c.dataset.prodI));

    cards.forEach((el, posVisible) => {
      const idx = Number(el.dataset.prodI);
      const ctrls = document.createElement("div");
      ctrls.className = "ed-bar-mini ed-bar-float ed-inj";
      ctrls.innerHTML = `
        <button type="button" class="ed-btn ed-btn-ic" data-a="img" title="Cambiar foto">📷</button>
        <button type="button" class="ed-btn ed-btn-ic" data-a="e" title="Editar producto">✏️</button>
        <button type="button" class="ed-btn ed-btn-ghost ed-btn-ic" data-a="l" title="Mover izquierda" ${posVisible === 0 ? "disabled" : ""}>←</button>
        <button type="button" class="ed-btn ed-btn-ghost ed-btn-ic" data-a="r" title="Mover derecha" ${posVisible === indicesVisibles.length - 1 ? "disabled" : ""}>→</button>
        <button type="button" class="ed-btn ed-btn-danger ed-btn-ic" data-a="d" title="Eliminar">🗑️</button>`;
      ctrls.onclick = async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const a = ev.target.closest("button")?.dataset.a;
        const p = D.tienda.productos[idx];
        if (!p) return;
        if (a === "img") {
          const files = await elegirArchivo(false);
          if (!files.length) return;
          try {
            const sub = await subirImagenInteractiva(files[0], "tienda", 1000);
            if (p.publicId) estado.pendientesBorrar.push(p.publicId);
            p.img = sub.url;
            p.publicId = sub.publicId || "";
            marcarSucio();
          } catch (err) {
            toast("⚠️ " + err.message);
          }
        }
        if (a === "e") modalProducto(idx);
        if (a === "l" && posVisible > 0) {
          const vecinoIdx = indicesVisibles[posVisible - 1];
          [D.tienda.productos[vecinoIdx], D.tienda.productos[idx]] = [D.tienda.productos[idx], D.tienda.productos[vecinoIdx]];
          marcarSucio();
        }
        if (a === "r" && posVisible < indicesVisibles.length - 1) {
          const vecinoIdx = indicesVisibles[posVisible + 1];
          [D.tienda.productos[vecinoIdx], D.tienda.productos[idx]] = [D.tienda.productos[idx], D.tienda.productos[vecinoIdx]];
          marcarSucio();
        }
        if (a === "d" && confirm(`¿Eliminar "${p.nombre}" de la tienda?`)) {
          const quitado = D.tienda.productos.splice(idx, 1)[0];
          if (quitado && quitado.publicId) estado.pendientesBorrar.push(quitado.publicId);
          marcarSucio();
        }
      };
      el.appendChild(ctrls);
    });

    // 4. Recomendador y guía de tallas
    const recEd = $("#recHeadEd");
    if (recEd) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ed-btn ed-inj";
      b.textContent = "✏️ Editar tallas y recomendaciones";
      b.onclick = modalGuiaYRecomendaciones;
      recEd.appendChild(b);
    }

    // 5. Nota al pie
    const notaWrap = $("#notaTiendaWrap");
    if (notaWrap) {
      const bar = document.createElement("div");
      bar.className = "ed-block-bar ed-inj";
      bar.innerHTML = `<button type="button" class="ed-btn">✏️ Editar nota de tienda</button>`;
      bar.querySelector("button").onclick = modalGuiaYRecomendaciones;
      notaWrap.appendChild(bar);
    }
  }

  function decorar() {
    limpiarDecoraciones();
    if (!estado.activo) return;
    if (PAGE === "inicio") decorarInicio();
    if (PAGE === "tienda") decorarTienda();
  }

  onAfterRender(decorar);

  window.addEventListener("beforeunload", (e) => {
    if (estado.activo && estado.sucio) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  async function iniciarEditor() {
    const quiereEditar = new URLSearchParams(location.search).get("editar") === "1";
    try {
      const resp = await fetch("/api/sesion", { credentials: "same-origin" });
      if (!resp.ok) return;
      const res = await resp.json();
      if (res && res.autenticado) {
        estado.autenticado = true;
        estado.usuario = res.usuario;
        estado.almacenamiento = res.almacenamiento || "cloudinary";
        estado.d1Conectado = Boolean(res.d1Conectado);
        await KT.cargarDatosVivos();
        estado.copiaOriginal = snap();
        estado.activo = true;
        actualizarBarra();
        decorar();
      } else if (quiereEditar) {
        await KT.cargarDatosVivos();
        abrirLoginPrivado();
      }
    } catch {}
  }

  window.KT_EDITOR = {
    get activo() {
      return estado.activo;
    },
    decorar,
    abrirLogin: abrirLoginPrivado
  };

  iniciarEditor();
})();
