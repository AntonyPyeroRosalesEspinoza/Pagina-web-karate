/* Página de inicio: matrícula, torneos, galería y contacto */
(function () {
  const { D, $, esc, sol, wa, reveal, onRender, cargarDatosVivos } = KT;
  const MESES = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];
  const COL = [["#3a2f12", "#0d0d0e"], ["#1c1c1f", "#0a0a0b"], ["#4a3a10", "#141210"], ["#2a2416", "#0b0b0c"]];
  const ICO = ["🥋", "🥇", "🏆", "🥊", "🧘", "🎌", "🔥", "🥈"];
  const SVG_GI = `<svg class="door-art" viewBox="0 0 100 100" aria-hidden="true"><path d="M31 14 50 27 69 14 92 30 83 52 74 47V90H26V47l-9 5L8 30Z" fill="#f5f1e6"/><path d="M50 27 37 62M50 27l13 35" stroke="#cfc8b6" stroke-width="3" fill="none"/><rect x="26" y="58" width="48" height="8" fill="#d4af37"/><path d="M47 66 42 84h6l3-16zM53 66l5 18h-6l-3-16z" fill="#d4af37"/></svg>`;

  const parseFecha = (s) => {
    const [y, m, d] = String(s || "2026-01-01").split("-").map(Number);
    return new Date(y || 2026, (m || 1) - 1, d || 1);
  };

  function formatearDias(dias) {
    const lista = Array.isArray(dias) && dias.length ? dias : ["Lunes"];
    return {
      corto: lista.map((d) => String(d).slice(0, 3)).join(" · "),
      largo: lista.length > 1 ? lista.slice(0, -1).join(", ") + " y " + lista.at(-1) : lista[0]
    };
  }

  function renderInicio() {
    const C = D.clases;
    const T = D.tienda;
    const c = D.contacto;
    const { largo: diasLargo } = formatearDias(C.dias);

    document.title = `${D.club.nombre} – Matrícula y clases de karate`;
    $("#heroCiudad").textContent = D.club.ciudad;
    $("#heroLema").textContent = D.club.lema;
    $("#doorDias").textContent = diasLargo;
    $("#doorPrecio").textContent = sol(C.precio);

    // puerta tienda (foto personalizada o dibujo de karategi)
    const artWrap = $("#doorTiendaArt");
    if (artWrap) {
      artWrap.innerHTML = T.portadaImg
        ? `<img class="door-art door-art-photo" src="${esc(T.portadaImg)}" alt="${esc(T.portadaTitulo || "Tienda")}">`
        : SVG_GI;
    }
    const dt = $("#doorTiendaTitulo");
    if (dt) {
      const partes = String(T.portadaTitulo || "Equípate para ganar").trim().split(/\s+/);
      dt.innerHTML = partes.length > 1 ? `${esc(partes[0])}<br>${esc(partes.slice(1).join(" "))}` : esc(partes[0] || "Tienda");
    }
    const dd = $("#doorTiendaDesc");
    if (dd) dd.textContent = T.portadaDesc || "";

    // ---------- matrícula ----------
    const titMat = $("#tituloMatricula");
    if (titMat) titMat.textContent = C.tituloSeccion || "Una mensualidad, todo incluido";
    $("#precioClase").textContent = C.precio;
    $("#dias").innerHTML = C.dias
      .map((d, i) => `<div class="day" data-day-i="${i}"><small>${esc(String(d).slice(0, 3))}</small>${esc(d)}</div>`)
      .join("");
    $("#incluye").innerHTML =
      C.incluye.map((i) => `<li>${esc(i)}</li>`).join("") +
      (C.matricula > 0 ? `<li>Matrícula única: ${sol(C.matricula)}</li>` : "");
    $("#horarios").innerHTML = C.horarios
      .map(
        (h, i) =>
          `<div class="hour" data-hour-i="${i}"><div><b>${esc(h.grupo)}</b><small>${esc(h.edad)}</small></div><span>${esc(h.hora)}</span></div>`
      )
      .join("");
    $("#notaClases").textContent = C.nota;
    $("#payYape").textContent = `📱 Yape / Plin: ${c.yape}`;
    $("#fichaGrupo").innerHTML = C.horarios.map((h) => `<option>${esc(h.grupo)} (${esc(h.edad)})</option>`).join("");

    // ---------- torneos ----------
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const prox = D.torneos
      .map((t, idx) => ({ t, idx }))
      .filter(({ t }) => parseFecha(t.fecha) >= hoy)
      .sort((a, b) => parseFecha(a.t.fecha) - parseFecha(b.t.fecha));

    $("#listaTorneos").innerHTML = prox.length
      ? prox
          .map(({ t, idx }) => {
            const d = parseFecha(t.fecha);
            return `<article class="t rv" data-torneo-i="${idx}"><div class="date"><b>${d.getDate()}</b><span>${MESES[d.getMonth()]} ${d.getFullYear()}</span></div>
              <div><h3>${esc(t.nombre)}</h3><p>📍 ${esc(t.lugar)}</p><span class="tag">${esc(t.categoria)}</span>
              <p style="margin-top:.4rem">${esc(t.detalle)}</p></div></article>`;
          })
          .join("")
      : `<div class="empty">Pronto publicaremos los próximos torneos. ¡Síguenos en redes!</div>`;

    const pasadosAuto = D.torneos
      .map((t, idx) => ({ t, idx }))
      .filter(({ t }) => parseFecha(t.fecha) < hoy)
      .map(({ t, idx }) => ({ fecha: t.fecha, nombre: t.nombre, resultado: "Finalizado", origen: "torneo", idx }));
    const resultadosDirectos = D.resultados.map((r, idx) => ({ ...r, origen: "resultado", idx }));
    const pas = [...resultadosDirectos, ...pasadosAuto].sort((a, b) => parseFecha(b.fecha) - parseFecha(a.fecha));

    $("#listaResultados").innerHTML = pas.length
      ? pas
          .map(
            (r) =>
              `<div class="r" data-res-origen="${r.origen}" data-res-i="${r.idx}"><span>${esc(r.nombre)} · ${parseFecha(r.fecha).toLocaleDateString("es-PE")}</span><b>${esc(r.resultado)}</b></div>`
          )
          .join("")
      : `<div class="empty">Aún no hay resultados.</div>`;

    // ---------- galería ----------
    const grid = $("#grid");
    grid.innerHTML = D.galeria
      .map((g, i) => {
        const col = COL[i % COL.length];
        return g.src
          ? `<button class="ph rv" type="button" data-i="${i}"><img loading="lazy" src="${esc(g.src)}" alt="${esc(g.titulo)}"><span>${esc(g.titulo)}</span></button>`
          : `<button class="ph fake rv" type="button" data-i="${i}" style="background:linear-gradient(135deg,${col[0]},${col[1]})">${ICO[i % ICO.length]}<span>${esc(g.titulo)}</span></button>`;
      })
      .join("");

    // ---------- contacto ----------
    $("#info").innerHTML = `
      <li>📍 <span>${esc(c.direccion)}</span></li>
      <li>🕔 <span>${esc(diasLargo)}<br>${C.horarios.map((h) => esc(h.grupo + ": " + h.hora)).join("<br>")}</span></li>
      <li>📞 <a href="tel:${esc(String(c.telefono || "").replace(/\s/g, ""))}">${esc(c.telefono)}</a></li>
      <li>✉️ <a href="mailto:${esc(c.email)}">${esc(c.email)}</a></li>`;
    $("#social").innerHTML = [
      ["Facebook", c.facebook],
      ["Instagram", c.instagram],
      ["TikTok", c.tiktok]
    ]
      .filter((x) => x[1])
      .map((x) => `<a href="${esc(x[1])}" target="_blank" rel="noopener">${x[0]}</a>`)
      .join("");

    const mapa = $("#mapa");
    const { lat, lon } = c.mapa || { lat: -11.4189, lon: -75.6903 };
    const d = 0.006;
    const nuevaSrc = `https://www.openstreetmap.org/export/embed.html?bbox=${lon - d},${lat - d},${lon + d},${lat + d}&layer=mapnik&marker=${lat},${lon}`;
    if (mapa && mapa.dataset.src !== nuevaSrc) {
      mapa.dataset.src = nuevaSrc;
      mapa.src = nuevaSrc;
    }

    reveal();
  }

  // Ficha de matrícula (event listener único)
  $("#ficha").addEventListener("submit", (e) => {
    e.preventDefault();
    const C = D.clases;
    const { corto: diasCorto } = formatearDias(C.dias);
    const f = new FormData(e.target),
      g = (k) => String(f.get(k) || "").trim();
    const msg = [
      `Hola ${D.club.nombre} 👋, quiero matricular a:`,
      "",
      `• Alumno: ${g("alumno")}`,
      `• Edad: ${g("edad")} años`,
      g("apoderado") ? `• Apoderado: ${g("apoderado")}` : null,
      `• Celular: ${g("celular")}`,
      `• Grupo: ${g("grupo")}`,
      `• Experiencia: ${g("exp")}`,
      g("comentario") ? `• Comentario: ${g("comentario")}` : null,
      "",
      `Clases ${diasCorto} · ${sol(C.precio)} al mes.`
    ]
      .filter((x) => x !== null)
      .join("\n");
    window.open(wa(msg), "_blank", "noopener");
  });

  // Lightbox galería (desactivado al tocar botones de edición)
  const grid = $("#grid"),
    lb = $("#lb"),
    body = $("#lbBody");
  grid.addEventListener("click", (e) => {
    if (e.target.closest(".ed-act, .ed-btn, .ed-bar-mini")) return;
    const b = e.target.closest(".ph");
    if (!b) return;
    const g = D.galeria[b.dataset.i];
    if (!g) return;
    body.innerHTML = g.src
      ? `<img src="${esc(g.src)}" alt="${esc(g.titulo)}">`
      : `<div class="big" style="${b.getAttribute("style")}">${ICO[b.dataset.i % ICO.length]}</div>`;
    $("#lbCap").textContent = g.titulo;
    lb.hidden = false;
  });
  const close = () => (lb.hidden = true);
  $("#lbClose").onclick = close;
  lb.onclick = (e) => {
    if (e.target === lb) close();
  };
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });

  onRender(renderInicio);
  renderInicio();
  cargarDatosVivos();
})();
