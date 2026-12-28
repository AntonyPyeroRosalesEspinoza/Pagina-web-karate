/* ============================================================
   Panel de Karate (Unificado con una sola clave privada)
   - Autenticación única en Cloudflare (/api/login)
   - Apartado 1: Alumnos, vencimientos y avisos WA en Cloudflare D1
   - Apartado 2: Editor web en vivo (Inicio/Tienda), Cloudinary,
     respaldos automáticos y cambio de credenciales privadas
   ============================================================ */
(function () {
  const D = DATOS;
  const $ = (s) => document.querySelector(s);
  const esc = (t) =>
    String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sol = (n) => "S/ " + (+n || 0);
  const toast = (m) => {
    const t = $("#toast");
    if (!t) return;
    t.textContent = m;
    t.classList.add("show");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.remove("show"), 2500);
  };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // ---------- Fechas ----------
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => {
    const [y, m, d] = String(s || "2026-01-01").split("-").map(Number);
    return new Date(y || 2026, (m || 1) - 1, d || 1);
  };
  const hoy = () => iso(new Date());
  function addMonths(s, n) {
    const d = parse(s),
      day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return iso(d);
  }
  const diff = (s) => Math.round((parse(s) - parse(hoy())) / 864e5);
  const DSEM = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const fcorta = (s) => {
    const d = parse(s);
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  };
  const flarga = (s) => `${DSEM[parse(s).getDay()]} ${fcorta(s)}`;
  const fmsg = (s) => {
    const d = parse(s);
    return `${d.getDate()} de ${MES[d.getMonth()]}`;
  };
  const cuando = (n) => (n === 0 ? "hoy" : n === 1 ? "mañana" : n > 1 ? `en ${n} días` : n === -1 ? "ayer" : `hace ${-n} días`);
  function fmtFechaHora(isoStr) {
    if (!isoStr) return "Sin ediciones guardadas aún";
    const d = new Date(isoStr);
    return Number.isNaN(d.getTime()) ? isoStr : d.toLocaleString("es-PE", { dateStyle: "medium", timeStyle: "short" });
  }
  function descargar(nombre, contenido, tipo) {
    const b = new Blob([contenido], { type: tipo });
    const u = URL.createObjectURL(b);
    const a = document.createElement("a");
    a.href = u;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  }

  // ---------- Estado global del panel ----------
  const MSG = {
    porVencer:
      "Hola {contacto} 👋, le saludamos de {club} 🥋.\nLe recordamos que la mensualidad de *{alumno}* (S/ {monto}) vence *{cuando}*, el {fecha}.\nPuede pagar en el dojo o por Yape al {yape}.\n¡Gracias! Nos vemos {dias_clase} 💪",
    vencido:
      "Hola {contacto} 👋, le saludamos de {club} 🥋.\nLa mensualidad de *{alumno}* (S/ {monto}) venció {cuando} ({fecha}).\nLe agradeceremos regularizar el pago para seguir entrenando. Puede pagar en el dojo o por Yape al {yape}.\n¡Gracias!"
  };
  const CFG0 = { dias: 3, monto: D.clases.precio, msgPorVencer: MSG.porVencer, msgVencido: MSG.vencido };

  let ses = { autenticado: false, usuario: null, rol: "sensei", almacenamiento: "cloudinary", d1Conectado: false, esLocal: false, actualizadoEn: null };
  let alumnos = [];
  let cfg = { ...CFG0 };
  let filtro = "todos";
  let grupoSel = "todos";
  let mesResumen = hoy().slice(0, 7);
  let apartado = location.hash === "#web" ? "web" : "alumnos";
  let colaGuardado = Promise.resolve();

  // ---------- Cambio de apartados (barra fija sin saltos) ----------
  function activarApartado(cual) {
    apartado = cual === "web" ? "web" : "alumnos";
    const esWeb = apartado === "web";
    $("#secAlumnos").hidden = esWeb;
    $("#secWeb").hidden = !esWeb;
    $("#tabAlumnos").classList.toggle("on", !esWeb);
    $("#tabWeb").classList.toggle("on", esWeb);
    // Oculta el botón de ajustes con visibility para no mover ni 1px la barra superior
    $("#btnCfg").classList.toggle("is-hidden", esWeb);

    if (esWeb) {
      if (location.hash !== "#web") history.replaceState(null, "", "#web");
      if (ses.autenticado) renderApartadoWeb();
    } else {
      if (location.hash === "#web") history.replaceState(null, "", location.pathname);
      if (ses.autenticado) renderAlumnos();
    }
  }

  $("#tabAlumnos").onclick = () => activarApartado("alumnos");
  $("#tabWeb").onclick = () => activarApartado("web");
  window.addEventListener("hashchange", () => activarApartado(location.hash === "#web" ? "web" : "alumnos"));

  // ---------- Sincronización con Cloudflare D1 ----------
  function setSync(texto, clase = "") {
    const el = $("#syncState");
    if (!el) return;
    el.textContent = texto;
    el.className = "sync-pill" + (clase ? " " + clase : "");
  }

  function guardarEnD1() {
    if (!ses.autenticado) return colaGuardado;
    const payload = { alumnos, cfg };
    setSync("Guardando…", "saving");
    colaGuardado = colaGuardado
      .then(async () => {
        const resp = await fetch("/api/alumnos", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(payload)
        });
        const res = await resp.json().catch(() => ({}));
        if (!resp.ok || !res.ok) throw new Error(res.error || "Error al guardar");
        setSync("✓ Guardado en D1", "ok");
      })
      .catch((e) => {
        console.error(e);
        setSync("⚠️ Error al guardar", "err");
        toast("⚠️ " + (e.message || "No se pudo guardar en la nube"));
      });
    return colaGuardado;
  }

  async function cargarDatosClubYAlumnos() {
    // 1. Datos del club (nombre, Yape, días y grupos desde D1)
    try {
      const rCont = await fetch("/api/contenido", { credentials: "same-origin" });
      if (rCont.ok) {
        const res = await rCont.json();
        if (res && res.ok && res.datos) {
          if (res.datos.club) D.club = { ...D.club, ...res.datos.club };
          if (res.datos.contacto) D.contacto = { ...D.contacto, ...res.datos.contacto };
          if (res.datos.clases) D.clases = { ...D.clases, ...res.datos.clases };
          CFG0.monto = D.clases.precio;
        }
      }
    } catch {}

    $("#clubName").textContent = D.club.nombre;
    const pnLogo = document.querySelector(".pn-nav .logo");
    if (pnLogo) {
      if (D.club.logoImg) {
        pnLogo.innerHTML = `<img class="logo-img" src="${esc(D.club.logoImg)}" alt="">`;
        pnLogo.classList.add("has-img");
      } else {
        pnLogo.textContent = D.club.logoTexto || "空";
        pnLogo.classList.remove("has-img");
      }
    }
    $("#selGrupo").innerHTML =
      `<option value="">— Sin turno —</option>` +
      D.clases.horarios.map((h) => `<option value="${esc(h.grupo)}">${esc(h.grupo)} (${esc(h.hora)})</option>`).join("");

    // 2. Alumnos y configuración de avisos desde D1
    setSync("Sincronizando…", "saving");
    try {
      const rAl = await fetch("/api/alumnos", { credentials: "same-origin" });
      if (rAl.status === 401) {
        mostrarBloqueado();
        return;
      }
      const res = await rAl.json();
      if (res && res.ok) {
        alumnos = Array.isArray(res.alumnos) ? res.alumnos : [];
        cfg = { ...CFG0, ...(res.cfg || {}) };
        setSync("✓ Al día", "ok");
      }
    } catch {
      setSync("⚠️ Sin conexión", "err");
    }

    renderAlumnos();
    renderApartadoWeb();
  }

  // ---------- Reglas de negocio de Alumnos ----------
  function estadoAlumno(a) {
    if (a.activo === false) return "inactivo";
    const n = diff(a.vence);
    return n < 0 ? "vencido" : n <= cfg.dias ? "porvencer" : "aldia";
  }
  const ETQ = { aldia: "Al día", porvencer: "Por vencer", vencido: "Vencido", inactivo: "Inactivo" };
  function numero(t) {
    const d = String(t || "").replace(/\D/g, "");
    return !d ? "" : d.length === 9 && d[0] === "9" ? "51" + d : d;
  }
  function fmtTel(t) {
    const d = String(t || "").replace(/\D/g, ""),
      n = d.startsWith("51") && d.length === 11 ? d.slice(2) : d;
    return n.length === 9 ? n.replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3") : t;
  }
  function mensajeWA(a) {
    const n = diff(a.vence),
      tpl = n < 0 ? cfg.msgVencido : cfg.msgPorVencer;
    const dias = D.clases.dias.map((d) => String(d).toLowerCase());
    const diasTxt = dias.length > 1 ? dias.slice(0, -1).join(", ") + " y " + dias.at(-1) : dias[0] || "";
    const v = {
      contacto: a.apoderado || a.nombre.split(" ")[0],
      alumno: a.nombre,
      monto: a.monto,
      fecha: fmsg(a.vence),
      cuando: cuando(n),
      club: D.club.nombre,
      yape: D.contacto.yape,
      dias_clase: diasTxt
    };
    return tpl.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
  }

  const ICO_T = ["🕘", "🕓", "🕔", "🕕", "🕖", "🕗"];
  function iconoTurno(nombre, idx) {
    if (/1er/i.test(nombre)) return "🕘";
    if (/2do/i.test(nombre)) return "🕓";
    if (/3er/i.test(nombre)) return "🕔";
    if (/4to/i.test(nombre)) return "🕕";
    if (/5to/i.test(nombre)) return "🕖";
    return ICO_T[idx % ICO_T.length] || "🥋";
  }
  function turnosActuales() {
    return (D.clases.horarios || []).map((h) => h.grupo);
  }
  function turnoDe(a) {
    const TURNOS = turnosActuales();
    const t = String(a.turno || a.grupo || "").trim();
    if (TURNOS.includes(t)) return t;
    const match = TURNOS.find((x) => x.toLowerCase() === t.toLowerCase());
    if (match) return match;
    return "Sin turno";
  }

  function nombreMesBonito(ym) {
    const [y, m] = String(ym || hoy().slice(0, 7)).split("-").map(Number);
    return `${MES[(m || 1) - 1] || ""} ${y || ""}`.trim();
  }

  function calcularResumenMensual(ym) {
    const TURNOS = turnosActuales();
    const mapa = new Map();
    const crearFila = (nombre) => {
      const hz = (D.clases.horarios || []).find((h) => h.grupo === nombre);
      return {
        turno: nombre,
        hora: hz ? hz.hora : "",
        activos: 0,
        inscritosMes: 0,
        pagaronMes: 0,
        pendientes: 0,
        cobradoMes: 0,
        esperadoMes: 0
      };
    };
    TURNOS.forEach((t) => mapa.set(t, crearFila(t)));

    alumnos.forEach((a) => {
      const t = turnoDe(a);
      if (!mapa.has(t)) mapa.set(t, crearFila(t));
      const f = mapa.get(t);
      const e = estadoAlumno(a);
      if (e !== "inactivo") {
        f.activos++;
        f.esperadoMes += +a.monto || 0;
        if (e === "vencido" || e === "porvencer") f.pendientes++;
      }
      if (String(a.inicio || "").slice(0, 7) === ym) f.inscritosMes++;
      const pagosMes = (a.pagos || []).filter((p) => String(p.fecha || "").slice(0, 7) === ym);
      if (pagosMes.length) {
        f.pagaronMes++;
        f.cobradoMes += pagosMes.reduce((s, p) => s + (+p.monto || 0), 0);
      }
    });

    const filas = [...mapa.values()].filter((f) => f.turno !== "Sin turno" || f.activos || f.pagaronMes || f.inscritosMes);
    const total = filas.reduce(
      (acc, f) => ({
        activos: acc.activos + f.activos,
        inscritosMes: acc.inscritosMes + f.inscritosMes,
        pagaronMes: acc.pagaronMes + f.pagaronMes,
        pendientes: acc.pendientes + f.pendientes,
        cobradoMes: acc.cobradoMes + f.cobradoMes,
        esperadoMes: acc.esperadoMes + f.esperadoMes
      }),
      { activos: 0, inscritosMes: 0, pagaronMes: 0, pendientes: 0, cobradoMes: 0, esperadoMes: 0 }
    );
    return { filas, total };
  }

  function renderResumenMensual() {
    const inp = $("#resMes");
    if (inp && inp.value !== mesResumen) inp.value = mesResumen;
    const lbl = $("#resMesLabel");
    if (lbl) lbl.textContent = nombreMesBonito(mesResumen);

    const { filas, total } = calcularResumenMensual(mesResumen);
    const box = $("#resTabla");
    if (!box) return;
    box.innerHTML = `<table class="res-tbl">
      <thead>
        <tr>
          <th>Turno</th>
          <th class="num">Activos</th>
          <th class="num">Nuevos mes</th>
          <th class="num">Pagaron</th>
          <th class="num">Por vencer / Venc.</th>
          <th class="num">Cobrado (${esc(nombreMesBonito(mesResumen))})</th>
          <th class="num">Esperado / mes</th>
        </tr>
      </thead>
      <tbody>
        ${filas
          .map(
            (f) => `<tr class="res-row${grupoSel === f.turno ? " on" : ""}" data-res-turno="${esc(f.turno)}" title="Clic para filtrar alumnos de ${esc(f.turno)}">
              <td><b class="turno-nom">${esc(f.turno)}</b>${f.hora ? `<small class="turno-hr">${esc(f.hora)}</small>` : ""}</td>
              <td class="num">${f.activos}</td>
              <td class="num">${f.inscritosMes}</td>
              <td class="num c-ok">${f.pagaronMes}</td>
              <td class="num${f.pendientes ? " c-warn" : ""}">${f.pendientes}</td>
              <td class="num c-ok">${sol(f.cobradoMes)}</td>
              <td class="num c-gold">${sol(f.esperadoMes)}</td>
            </tr>`
          )
          .join("")}
      </tbody>
      <tfoot>
        <tr>
          <td>Total del mes</td>
          <td class="num">${total.activos}</td>
          <td class="num">${total.inscritosMes}</td>
          <td class="num">${total.pagaronMes}</td>
          <td class="num">${total.pendientes}</td>
          <td class="num">${sol(total.cobradoMes)}</td>
          <td class="num">${sol(total.esperadoMes)}</td>
        </tr>
      </tfoot>
    </table>`;
  }

  const CABECERA = `<div class="row row-head" aria-hidden="true"><div>Alumno</div><div>WhatsApp</div><div>Vence</div><div>Estado</div><div>Monto</div><div>Acciones</div></div>`;
  function filaAlumno(a) {
    const e = estadoAlumno(a),
      n = diff(a.vence);
    const sub = [
      a.cinturon && "Cinturón " + a.cinturon.toLowerCase(),
      a.edad && a.edad + " años",
      a.apoderado && "👤 " + a.apoderado
    ]
      .filter(Boolean)
      .map(esc)
      .join(" · ");
    const extra = [
      a.avisado ? `<span class="r-aviso">✓ Avisado ${fcorta(a.avisado)}</span>` : "",
      a.notas ? `<span class="r-nota">📝 ${esc(a.notas)}</span>` : ""
    ].join("");
    return `<article class="al row st-${e}" data-id="${esc(a.id)}">
      <div class="c-name"><b>${esc(a.nombre)}</b><small>${sub || "&nbsp;"}</small>${extra ? `<div class="r-extra">${extra}</div>` : ""}</div>
      <div class="c-tel">${a.whatsapp ? `📱 ${esc(fmtTel(a.whatsapp))}` : "<i>sin número</i>"}</div>
      <div class="c-due"><b>${flarga(a.vence)}</b>${e !== "inactivo" ? `<span>${cuando(n)}</span>` : ""}</div>
      <div class="c-st"><span class="pill p-${e}">${ETQ[e]}</span></div>
      <div class="c-amt">${sol(a.monto)}</div>
      <div class="c-act">
        <button class="b-wa" data-act="wa" title="Enviar aviso por WhatsApp">💬 <span>Avisar</span></button>
        <button class="b-pay" data-act="pago" title="Registrar pago">✓ <span>Pagó</span></button>
        <button class="b-ic" data-act="edit" aria-label="Editar" title="Editar">✏️</button>
        <button class="b-ic" data-act="del" aria-label="Eliminar" title="Eliminar">🗑️</button>
      </div></article>`;
  }

  function renderAlumnos() {
    if (!ses.autenticado) return;
    const TURNOS = turnosActuales();
    const q = $("#q").value.trim().toLowerCase();
    const enTurno = (a) => grupoSel === "todos" || turnoDe(a) === grupoSel;

    const tot = { activos: 0, porvencer: 0, vencido: 0 };
    alumnos.forEach((a) => {
      const e = estadoAlumno(a);
      if (e !== "inactivo") tot.activos++;
      if (e === "porvencer") tot.porvencer++;
      if (e === "vencido") tot.vencido++;
    });
    const mesAct = hoy().slice(0, 7);
    const cobrado = alumnos.reduce(
      (s, a) => s + (a.pagos || []).filter((p) => String(p.fecha).slice(0, 7) === mesAct).reduce((x, p) => x + (+p.monto || 0), 0),
      0
    );
    $("#kpis").innerHTML = `
      <button class="kpi" data-f="todos"><b>${tot.activos}</b><span>Alumnos activos</span></button>
      <button class="kpi k-warn" data-f="porvencer"><b>${tot.porvencer}</b><span>Por vencer (≤ ${cfg.dias} días)</span></button>
      <button class="kpi k-bad" data-f="vencido"><b>${tot.vencido}</b><span>Vencidos</span></button>
      <div class="kpi k-ok"><b>${sol(cobrado)}</b><span>Cobrado en ${MES[new Date().getMonth()]}</span></div>`;

    renderResumenMensual();

    const cg = { todos: 0 };
    alumnos.forEach((a) => {
      if (estadoAlumno(a) === "inactivo") return;
      const g = turnoDe(a);
      cg[g] = (cg[g] || 0) + 1;
      cg.todos++;
    });
    const tabs = [["todos", "Todos", "👥"], ...TURNOS.map((g, i) => [g, g, iconoTurno(g, i)]), ...(cg["Sin turno"] ? [["Sin turno", "Sin turno", "❔"]] : [])];
    $("#gchips").innerHTML = tabs
      .map(([k, t, i]) => `<button class="gtab${grupoSel === k ? " on" : ""}" data-g="${esc(k)}"><span class="gi">${i}</span><span class="gt">${esc(t)}</span><b>${cg[k] || 0}</b></button>`)
      .join("");

    const cnt = { todos: 0, porvencer: 0, vencido: 0, aldia: 0, inactivo: 0 };
    alumnos.filter(enTurno).forEach((a) => {
      const e = estadoAlumno(a);
      cnt[e]++;
      if (e !== "inactivo") cnt.todos++;
    });
    const F = [
      ["todos", "Activos"],
      ["porvencer", "Por vencer"],
      ["vencido", "Vencidos"],
      ["aldia", "Al día"],
      ["inactivo", "Inactivos"]
    ];
    $("#fchips").innerHTML = F.map(([k, t]) => `<button class="chip${filtro === k ? " on" : ""}" data-f="${k}">${t}<i>${cnt[k]}</i></button>`).join("");

    const orden = { vencido: 0, porvencer: 1, aldia: 2, inactivo: 3 };
    const lista = alumnos
      .filter((a) => {
        const e = estadoAlumno(a);
        if (!enTurno(a)) return false;
        if (filtro === "todos" ? e === "inactivo" : e !== filtro) return false;
        return !q || [a.nombre, a.apoderado, a.whatsapp, turnoDe(a)].join(" ").toLowerCase().includes(q);
      })
      .sort((a, b) => orden[estadoAlumno(a)] - orden[estadoAlumno(b)] || a.vence.localeCompare(b.vence) || a.nombre.localeCompare(b.nombre));

    let html;
    if (!lista.length) {
      html = `<div class="empty-st">${alumnos.length ? "<b>Nadie en esta lista</b>Prueba con otro turno, filtro o búsqueda." : "<b>Aún no hay alumnos</b>Toca «+ Nuevo alumno» para registrar el primero."}</div>`;
    } else if (grupoSel === "todos") {
      const orden2 = [...TURNOS, "Sin turno"];
      html = orden2
        .map((g, idx) => {
          const xs = lista.filter((a) => turnoDe(a) === g);
          if (!xs.length) return "";
          const hz = D.clases.horarios.find((h) => h.grupo === g);
          return `<section class="gsec"><h3 class="gsec-h"><span>${g === "Sin turno" ? "❔" : iconoTurno(g, idx)} ${esc(g)}</span><small>${hz ? esc(hz.hora + " · " + hz.edad) : ""}</small><b>${xs.length}</b></h3>${CABECERA}${xs.map(filaAlumno).join("")}</section>`;
        })
        .join("");
    } else {
      html = `<section class="gsec">${CABECERA}${lista.map(filaAlumno).join("")}</section>`;
    }
    $("#lista").innerHTML = html;
  }

  // ---------- Eventos Alumnos y Resumen Mensual ----------
  function moverMesResumen(delta) {
    const [y, m] = mesResumen.split("-").map(Number);
    const d = new Date(y, (m || 1) - 1 + delta, 1);
    mesResumen = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    renderResumenMensual();
  }
  $("#resMesPrev").onclick = () => moverMesResumen(-1);
  $("#resMesNext").onclick = () => moverMesResumen(1);
  $("#resMes").addEventListener("change", (e) => {
    if (e.target.value) {
      mesResumen = e.target.value;
      renderResumenMensual();
    }
  });
  $("#resTabla").addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-res-turno]");
    if (!tr) return;
    const t = tr.dataset.resTurno;
    grupoSel = grupoSel === t ? "todos" : t;
    renderAlumnos();
  });
  $("#resExportCsv").onclick = () => {
    const { filas, total } = calcularResumenMensual(mesResumen);
    const cab = ["Turno", "Horario", "Alumnos activos", "Nuevos en el mes", "Pagaron en el mes", "Por vencer / Vencidos", `Cobrado ${mesResumen} (S/)`, "Esperado mensual (S/)"];
    const q = (v) => {
      let s = String(v ?? "");
      if (/^[=+\-@]/.test(s)) s = "'" + s;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const lineas = [
      cab.map(q).join(";"),
      ...filas.map((f) => [f.turno, f.hora, f.activos, f.inscritosMes, f.pagaronMes, f.pendientes, f.cobradoMes, f.esperadoMes].map(q).join(";")),
      ["TOTAL DEL MES", "", total.activos, total.inscritosMes, total.pagaronMes, total.pendientes, total.cobradoMes, total.esperadoMes].map(q).join(";")
    ];
    descargar(`resumen-turnos-${mesResumen}.csv`, "\uFEFF" + lineas.join("\r\n"), "text/csv;charset=utf-8");
    toast(`📊 Resumen de ${nombreMesBonito(mesResumen)} descargado`);
  };

  $("#q").addEventListener("input", renderAlumnos);
  $("#secAlumnos").addEventListener("click", (e) => {
    const g = e.target.closest("[data-g]");
    if (g) {
      grupoSel = g.dataset.g;
      renderAlumnos();
      return;
    }
    const f = e.target.closest("[data-f]");
    if (f) {
      filtro = f.dataset.f;
      renderAlumnos();
    }
  });

  $("#lista").addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const a = alumnos.find((x) => x.id === b.closest(".al").dataset.id);
    if (!a) return;
    const act = b.dataset.act;
    if (act === "wa") {
      const n = numero(a.whatsapp);
      if (!n) {
        toast("Este alumno no tiene número de WhatsApp");
        return;
      }
      window.open(`https://wa.me/${n}?text=${encodeURIComponent(mensajeWA(a))}`, "_blank", "noopener");
      a.avisado = hoy();
      guardarEnD1();
      renderAlumnos();
    }
    if (act === "pago") {
      const nuevo = addMonths(a.vence, 1);
      if (!confirm(`¿Registrar pago de ${sol(a.monto)} de ${a.nombre}?\n\nPeriodo pagado: desde ${fcorta(a.vence)}\nNuevo vencimiento: ${fcorta(nuevo)}`)) return;
      (a.pagos = a.pagos || []).push({ fecha: hoy(), monto: +a.monto || 0, periodo: a.vence });
      a.vence = nuevo;
      a.avisado = null;
      guardarEnD1();
      renderAlumnos();
      toast(`✓ Pago registrado · vence ${fcorta(nuevo)}`);
    }
    if (act === "edit") abrirFormAlumno(a);
    if (act === "del") {
      if (confirm(`¿Eliminar a ${a.nombre}? Se borrará su historial de pagos.\n\n(Si solo se retiró, mejor edítalo y desmarca «activo».)`)) {
        alumnos = alumnos.filter((x) => x !== a);
        guardarEnD1();
        renderAlumnos();
        toast("Alumno eliminado");
      }
    }
  });

  // ---------- Formulario de alumno ----------
  const dlgA = $("#dlgAlumno"),
    fA = $("#fAlumno");
  const CINT = ["Blanco", "Amarillo", "Naranja", "Verde", "Azul", "Morado", "Marrón", "Negro"];
  $("#selCinturon").innerHTML = CINT.map((c) => `<option>${c}</option>`).join("");
  let editando = null,
    venceTocado = false;

  function abrirFormAlumno(a) {
    editando = a || null;
    venceTocado = !!a;
    $("#fTitulo").textContent = a ? "Editar alumno" : "Nuevo alumno";
    const TURNOS = turnosActuales();
    const v = a || {
      nombre: "",
      apoderado: "",
      whatsapp: "",
      edad: "",
      grupo: "",
      cinturon: "Blanco",
      monto: cfg.monto,
      inicio: hoy(),
      vence: addMonths(hoy(), 1),
      notas: "",
      activo: true
    };
    ["nombre", "apoderado", "whatsapp", "edad", "grupo", "cinturon", "monto", "inicio", "vence", "notas"].forEach(
      (k) => (fA.elements[k].value = v[k] ?? "")
    );
    fA.elements.activo.checked = v.activo !== false;
    if (a) {
      const g = turnoDe(a);
      fA.elements.grupo.value = TURNOS.includes(g) ? g : "";
    } else if (grupoSel !== "todos" && TURNOS.includes(grupoSel)) {
      fA.elements.grupo.value = grupoSel;
    }
    const pg = (a && a.pagos) || [];
    $("#fPagos").innerHTML = pg.length
      ? `<b>Historial de pagos</b><ul>${pg
          .slice()
          .reverse()
          .slice(0, 12)
          .map((p) => `<li><span>${fcorta(p.fecha)}</span><span>${sol(p.monto)}</span></li>`)
          .join("")}</ul>`
      : "";
    dlgA.showModal();
  }

  $("#btnNuevo").onclick = () => abrirFormAlumno();
  fA.elements.vence.addEventListener("input", () => (venceTocado = true));
  fA.elements.inicio.addEventListener("change", () => {
    if (!venceTocado && fA.elements.inicio.value) fA.elements.vence.value = addMonths(fA.elements.inicio.value, 1);
  });
  fA.addEventListener("submit", (e) => {
    if (e.submitter && e.submitter.value !== "ok") return;
    const el = fA.elements;
    const d = {
      nombre: el.nombre.value.trim(),
      apoderado: el.apoderado.value.trim(),
      whatsapp: el.whatsapp.value.trim(),
      edad: el.edad.value,
      grupo: el.grupo.value,
      cinturon: el.cinturon.value,
      monto: +el.monto.value || 0,
      inicio: el.inicio.value,
      vence: el.vence.value,
      notas: el.notas.value.trim(),
      activo: el.activo.checked
    };
    if (!d.nombre || !d.vence) {
      e.preventDefault();
      return;
    }
    if (editando) Object.assign(editando, d);
    else alumnos.push({ id: uid(), ...d, pagos: [], avisado: null, creado: hoy() });
    guardarEnD1();
    renderAlumnos();
    toast(editando ? "✓ Cambios guardados en la nube" : "✓ Alumno registrado en la nube");
  });
  document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => b.closest("dialog").close()));

  // ---------- Ajustes de avisos + Exportar / Importar ----------
  const dlgC = $("#dlgCfg"),
    fC = $("#fCfg");
  $("#btnCfg").onclick = () => {
    fC.elements.dias.value = cfg.dias;
    fC.elements.monto.value = cfg.monto;
    fC.elements.msgPorVencer.value = cfg.msgPorVencer;
    fC.elements.msgVencido.value = cfg.msgVencido;
    dlgC.showModal();
  };
  $("#btnMsgReset").onclick = () => {
    fC.elements.msgPorVencer.value = MSG.porVencer;
    fC.elements.msgVencido.value = MSG.vencido;
  };
  fC.addEventListener("submit", (e) => {
    if (e.submitter && e.submitter.value !== "ok") return;
    cfg.dias = Math.max(0, +fC.elements.dias.value || 0);
    cfg.monto = +fC.elements.monto.value || 0;
    cfg.msgPorVencer = fC.elements.msgPorVencer.value || MSG.porVencer;
    cfg.msgVencido = fC.elements.msgVencido.value || MSG.vencido;
    guardarEnD1();
    renderAlumnos();
    toast("✓ Ajustes guardados");
  });

  $("#btnExportJson").onclick = () => {
    descargar(`alumnos-karate-${hoy()}.json`, JSON.stringify({ alumnos, cfg, exportadoEn: new Date().toISOString() }, null, 2), "application/json");
    toast("💾 Respaldo JSON descargado");
  };

  $("#btnCsv").onclick = () => {
    const cab = ["Nombre", "Apoderado", "WhatsApp", "Edad", "Turno", "Cinturón", "Inscripción", "Vence", "Estado", "Mensualidad", "Último pago", "Notas"];
    const q = (v) => {
      let s = String(v ?? "");
      if (/^[=+\-@]/.test(s)) s = "'" + s;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const filas = alumnos.map((a) => {
      const up = (a.pagos || []).at(-1);
      return [a.nombre, a.apoderado, a.whatsapp, a.edad, turnoDe(a), a.cinturon, a.inicio && fcorta(a.inicio), fcorta(a.vence), ETQ[estadoAlumno(a)], a.monto, up ? fcorta(up.fecha) : "", a.notas]
        .map(q)
        .join(";");
    });
    descargar(`alumnos-karate-${hoy()}.csv`, "\uFEFF" + [cab.map(q).join(";"), ...filas].join("\r\n"), "text/csv;charset=utf-8");
  };

  // Importar copia JSON normal o copia cifrada AES-256 del panel local antiguo
  const esBovedaAntigua = (v) => v && typeof v === "object" && typeof v.salt === "string" && typeof v.iv === "string" && typeof v.data === "string";
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function descifrarAntigua(boveda, pass) {
    const enc = new TextEncoder(),
      dec = new TextDecoder();
    const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: unb64(boveda.salt), iterations: boveda.iter || 310000, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(boveda.iv) }, key, unb64(boveda.data));
    return JSON.parse(dec.decode(pt));
  }

  let copiaPendiente = null;
  const dlgR = $("#dlgRestore");
  $("#fileImport").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    let d;
    try {
      d = JSON.parse(await f.text());
    } catch {
      alert("El archivo no es un JSON válido.");
      return;
    }
    if (esBovedaAntigua(d)) {
      copiaPendiente = d;
      $("#restInfo").textContent = `Copia cifrada detectada (${f.name}). Ingresa su contraseña para migrar esos alumnos a Cloudflare D1.`;
      $("#restPass").value = "";
      $("#restErr").textContent = "";
      dlgR.showModal();
      return;
    }
    if (Array.isArray(d.alumnos)) {
      if (!confirm(`¿Importar ${d.alumnos.length} alumno(s) desde ${f.name}? Esto reemplazará la lista actual.`)) return;
      alumnos = d.alumnos.filter((a) => a && a.nombre && a.vence).map((a) => ({ ...a, id: a.id || uid(), pagos: Array.isArray(a.pagos) ? a.pagos : [] }));
      if (d.cfg) cfg = { ...CFG0, ...cfg, ...d.cfg };
      await guardarEnD1();
      dlgC.close();
      renderAlumnos();
      toast(`✓ ${alumnos.length} alumno(s) importados a la nube`);
    } else {
      alert("Formato de copia no reconocido.");
    }
  });

  $("#restGo").onclick = async () => {
    const btn = $("#restGo");
    btn.disabled = true;
    $("#restErr").textContent = "Descifrando…";
    try {
      const obj = await descifrarAntigua(copiaPendiente, $("#restPass").value);
      if (!Array.isArray(obj.alumnos)) throw new Error("formato");
      alumnos = obj.alumnos.filter((a) => a && a.nombre && a.vence).map((a) => ({ ...a, id: a.id || uid(), pagos: Array.isArray(a.pagos) ? a.pagos : [] }));
      if (obj.cfg) cfg = { ...CFG0, ...cfg, ...obj.cfg };
      await guardarEnD1();
      copiaPendiente = null;
      dlgR.close();
      dlgC.close();
      renderAlumnos();
      toast(`✓ ${alumnos.length} alumno(s) migrados a Cloudflare D1`);
    } catch {
      $("#restErr").textContent = "Contraseña incorrecta o archivo dañado.";
    } finally {
      btn.disabled = false;
    }
  };

  // ============================================================
  // APARTADO 2: ESTADO DE LA WEB, HISTORIAL Y CREDENCIALES
  // ============================================================

  function renderApartadoWeb() {
    if (!ses.autenticado) return;
    const etiquetaRol = ses.rol === "tecnico" ? " (Soporte técnico)" : "";
    $("#webUsuarioNombre").textContent = (ses.usuario || "sensei") + etiquetaRol;
    const nu = $("#webNewUser");
    if (nu && !nu.value && ses.rol !== "tecnico") nu.value = ses.usuario || "";
    const passTitulo = $("#webPassTitulo");
    if (passTitulo) {
      passTitulo.textContent =
        ses.rol === "tecnico"
          ? "🔐 Restablecer cuenta del Sensei"
          : "🔐 Cambiar usuario y contraseña privada";
    }
    const passHint = $("#webPassHint");
    if (passHint) {
      passHint.textContent =
        ses.rol === "tecnico"
          ? "Desde tu cuenta técnica puedes crear o restablecer el usuario y contraseña del Sensei (tu clave técnica se administra en Cloudflare Secrets)."
          : "Esta es tu clave privada para entrar a Alumnos y al Editor Web (se guarda cifrada con PBKDF2-SHA256 en D1).";
    }

    const cloudOk = ses.almacenamiento === "cloudinary";
    $("#webStatusGrid").innerHTML = `
      <div class="web-stat ${ses.d1Conectado ? "ok" : "warn"}">
        <small>Base de datos (datos/)</small>
        <b>${ses.d1Conectado ? "✓ Cloudflare D1 activa" : "⚠ Pendiente conectar D1"}</b>
      </div>
      <div class="web-stat ${cloudOk ? "ok" : "warn"}">
        <small>Imágenes</small>
        <b>${cloudOk ? "☁️ Cloudinary conectado" : "💾 Modo temporal local"}</b>
      </div>
      <div class="web-stat">
        <small>Última publicación web</small>
        <b>${esc(fmtFechaHora(ses.actualizadoEn))}</b>
      </div>
      <div class="web-stat ok">
        <small>Compresión automática</small>
        <b>✓ WebP liviano activo</b>
      </div>`;
    cargarHistorial();
  }

  async function cargarHistorial() {
    const box = $("#webHistList");
    if (!box) return;
    box.innerHTML = `<p class="hint">Cargando respaldos…</p>`;
    try {
      const resp = await fetch("/api/historial", { credentials: "same-origin" });
      const res = await resp.json().catch(() => ({}));
      const lista = res.historial || [];
      if (!lista.length) {
        box.innerHTML = `<p class="hint">Aún no hay versiones anteriores. Se creará un respaldo automáticamente al guardar cambios en la web.</p>`;
        return;
      }
      box.innerHTML = lista
        .map(
          (h) => `<div class="web-hist-item">
            <div>
              <b>${esc(fmtFechaHora(h.guardado_en))}</b>
              <small>${esc(h.nota || "Copia automática")} · por ${esc(h.guardado_por || "admin")}</small>
            </div>
            <button type="button" class="btn btn-sm btn-ghost2" data-rest-id="${h.id}">⏪ Restaurar</button>
          </div>`
        )
        .join("");
    } catch {
      box.innerHTML = `<p class="hint">No se pudo cargar el historial.</p>`;
    }
  }

  $("#webRefreshHist").onclick = cargarHistorial;
  $("#webHistList").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-rest-id]");
    if (!b) return;
    if (!confirm("¿Restaurar la página web a esta versión anterior?")) return;
    b.disabled = true;
    try {
      const resp = await fetch("/api/restaurar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ id: Number(b.dataset.restId) })
      });
      const res = await resp.json().catch(() => ({}));
      if (!resp.ok || !res.ok) throw new Error(res.error || "No se pudo restaurar.");
      ses.actualizadoEn = res.actualizadoEn;
      await cargarDatosClubYAlumnos();
      toast("✓ Versión restaurada en la página web");
    } catch (ex) {
      toast("⚠️ " + ex.message);
      b.disabled = false;
    }
  });

  $("#webPassForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#webPassErr"),
      btn = $("#webPassBtn");
    err.textContent = "";
    const fd = new FormData(e.target);
    const p1 = String(fd.get("nuevaPassword") || ""),
      p2 = String(fd.get("nuevaPassword2") || "");
    if (p1 !== p2) {
      err.textContent = "Las nuevas contraseñas no coinciden.";
      return;
    }
    btn.disabled = true;
    try {
      const resp = await fetch("/api/cambiar-clave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          nuevoUsuario: String(fd.get("nuevoUsuario") || "").trim(),
          passwordActual: String(fd.get("passwordActual") || ""),
          nuevaPassword: p1
        })
      });
      const res = await resp.json().catch(() => ({}));
      if (!resp.ok || !res.ok) throw new Error(res.error || "No se pudo cambiar la contraseña.");
      e.target.reset();
      ses.usuario = res.usuario;
      renderApartadoWeb();
      toast("🔐 Usuario y contraseña actualizados para todo el panel");
    } catch (ex) {
      err.textContent = ex.message;
    } finally {
      btn.disabled = false;
    }
  });

  // ============================================================
  // AUTENTICACIÓN ÚNICA (Una sola sesión para todo el panel)
  // ============================================================

  function mostrarBloqueado() {
    ses.autenticado = false;
    document.body.classList.add("pn-locked");
    $("#authScreen").hidden = false;
    $("#panelApp").hidden = true;
    setTimeout(() => $("#authUser").focus(), 40);
  }

  async function mostrarAutenticado() {
    document.body.classList.remove("pn-locked");
    $("#authScreen").hidden = true;
    $("#panelApp").hidden = false;
    activarApartado(apartado);
    await cargarDatosClubYAlumnos();
  }

  async function verificarSesion() {
    try {
      const resp = await fetch("/api/sesion", { credentials: "same-origin" });
      if (!resp.ok) throw new Error("Sin servidor");
      const res = await resp.json();
      ses = {
        autenticado: Boolean(res.autenticado),
        usuario: res.usuario || null,
        rol: res.rol || "sensei",
        almacenamiento: res.almacenamiento || "local_temporal",
        d1Conectado: Boolean(res.d1Conectado),
        esLocal: Boolean(res.esLocal),
        actualizadoEn: res.actualizadoEn || null
      };
      if (ses.autenticado) await mostrarAutenticado();
      else mostrarBloqueado();
    } catch {
      mostrarBloqueado();
      $("#authErr").textContent = "No se pudo conectar con el servidor. Intenta nuevamente.";
    }
  }

  $("#authForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#authBtn"),
      err = $("#authErr");
    btn.disabled = true;
    err.textContent = "Verificando…";
    try {
      const resp = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          usuario: $("#authUser").value.trim(),
          password: $("#authPass").value
        })
      });
      const res = await resp.json().catch(() => ({}));
      if (!resp.ok || !res.ok) throw new Error(res.error || "Usuario o contraseña incorrectos.");
      $("#authPass").value = "";
      err.textContent = "";
      await verificarSesion();
      toast("🔐 Bienvenido al Panel de Karate");
    } catch (ex) {
      err.textContent = ex.message || "Error al iniciar sesión.";
    } finally {
      btn.disabled = false;
    }
  });

  async function cerrarSesionTotal() {
    await fetch("/api/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
    alumnos = [];
    mostrarBloqueado();
    toast("🔒 Sesión cerrada");
  }
  $("#btnLogout").onclick = cerrarSesionTotal;
  $("#webLogoutBtn").onclick = cerrarSesionTotal;
  const applyClubBtn = $("#webApplyClubBtn");
  if (applyClubBtn) {
    applyClubBtn.onclick = async () => {
      if (
        !confirm(
          "¿Aplicar en tu página publicada los datos oficiales del Club Hayashi Tarma (nombre, 5 turnos, Terminal Terrestre Av. Vienrich N° 647, Jr. Huancavelica 192 y WhatsApp/Yape 993 302 113)?\n\nSe conservarán tus fotos, logo y productos de tienda, y se guardará un respaldo automático previo."
        )
      )
        return;
      applyClubBtn.disabled = true;
      try {
        const resp = await fetch("/api/contenido/plantilla", { method: "POST", credentials: "same-origin" });
        const res = await resp.json().catch(() => ({}));
        if (!resp.ok || !res.ok) throw new Error(res.error || "No se pudo aplicar.");
        ses.actualizadoEn = res.actualizadoEn;
        await cargarDatosClubYAlumnos();
        toast("✓ Datos oficiales del Club Hayashi Tarma aplicados en vivo");
      } catch (ex) {
        toast("⚠️ " + ex.message);
      } finally {
        applyClubBtn.disabled = false;
      }
    };
  }
  const eyeBtn = $("#authEye");
  if (eyeBtn) {
    eyeBtn.onclick = () => {
      const inp = $("#authPass");
      const mostrar = inp.type === "password";
      inp.type = mostrar ? "text" : "password";
      eyeBtn.textContent = mostrar ? "🙈" : "👁️";
    };
  }

  // Inicio
  $("#clubName").textContent = D.club.nombre;
  verificarSesion();
})();
