/* Página de tienda: productos, sistema de recomendación y carrito por WhatsApp */
(function () {
  const { D, $, esc, sol, wa, store, toast, reveal, onRender, cargarDatosVivos } = KT;

  const ICON = {
    gi: `<svg viewBox="0 0 100 100"><path d="M31 14 50 27 69 14 92 30 83 52 74 47V90H26V47l-9 5L8 30Z" fill="#f5f1e6"/><path d="M50 27 37 62M50 27l13 35" stroke="#cfc8b6" stroke-width="3" fill="none"/><rect x="26" y="58" width="48" height="8" fill="#d4af37"/><path d="M47 66 42 84h6l3-16zM53 66l5 18h-6l-3-16z" fill="#d4af37"/></svg>`,
    belt: `<svg viewBox="0 0 100 100" style="color:var(--c)"><rect x="6" y="40" width="88" height="14" rx="3" fill="currentColor" stroke="rgba(0,0,0,.25)" stroke-width="1.5"/><path d="M45 55 34 88h11l7-31zM55 55l11 33H55l-7-31z" fill="currentColor" stroke="rgba(0,0,0,.25)" stroke-width="1.5"/><rect x="41" y="35" width="18" height="24" rx="4" fill="currentColor" stroke="rgba(0,0,0,.35)" stroke-width="2"/></svg>`,
    glove: `<svg viewBox="0 0 100 100" style="color:var(--c)"><path d="M32 30q0-18 20-18 22 0 22 20v30q0 10-10 10H38q-8 0-8-10z" fill="currentColor"/><path d="M31 52q-15-1-13-12 4-9 13-3" fill="currentColor"/><path d="M40 26h26M40 36h26" stroke="rgba(255,255,255,.35)" stroke-width="3"/><rect x="34" y="72" width="38" height="17" rx="4" fill="#fafafa"/></svg>`,
    shin: `<svg viewBox="0 0 100 100" style="color:var(--c)"><path d="M38 8h24q5 0 5 6v48l17 12q5 7-2 12H40q-7 0-7-8V14q0-6 5-6z" fill="currentColor"/><path d="M41 22h19M41 34h19M41 46h19" stroke="rgba(255,255,255,.4)" stroke-width="3"/></svg>`,
    chest: `<svg viewBox="0 0 100 100" style="color:var(--c)"><path d="M23 16h17q10 12 20 0h17l4 24q0 40-31 48Q19 80 19 40z" fill="currentColor"/><path d="M50 30v48M30 45h40" stroke="rgba(0,0,0,.18)" stroke-width="3"/></svg>`,
    mouth: `<svg viewBox="0 0 100 100" style="color:var(--c)"><path d="M16 38q34 70 68 0l-11-3Q50 78 27 35z" fill="currentColor" stroke="rgba(0,0,0,.2)" stroke-width="2"/></svg>`
  };
  const HEX = {
    Rojo: "#dc2626",
    Azul: "#2563eb",
    Blanco: "#f5f5f5",
    Amarillo: "#facc15",
    Naranja: "#f97316",
    Verde: "#16a34a",
    Morado: "#7c3aed",
    Marrón: "#7c3f12",
    Negro: "#18181b"
  };
  const DEF_COLOR = { glove: "#dc2626", shin: "#2563eb", chest: "#f5f1e6", mouth: "#d4af37", belt: "#d4af37" };

  const CATS = {
    Todo: () => true,
    "⭐ Recomendados": (p) => Boolean(p.recomendado),
    Uniformes: (p) => p.icono === "gi",
    Cinturones: (p) => p.icono === "belt",
    Protección: (p) => !["gi", "belt"].includes(p.icono)
  };
  let cat = "Todo";
  const sel = {};

  function asegurarSeleccion(p) {
    const vars = Array.isArray(p.variantes) && p.variantes.length ? p.variantes : [["Único", 0]];
    if (!sel[p.id]) {
      sel[p.id] = { v: 0, c: p.colores && p.colores.length ? p.colores[0] : null };
    }
    if (sel[p.id].v >= vars.length) sel[p.id].v = 0;
    if (p.colores && p.colores.length && !p.colores.includes(sel[p.id].c)) {
      sel[p.id].c = p.colores[0];
    } else if (!p.colores || !p.colores.length) {
      sel[p.id].c = null;
    }
    return sel[p.id];
  }

  const colorDe = (p) => {
    const s = asegurarSeleccion(p);
    const vars = Array.isArray(p.variantes) && p.variantes.length ? p.variantes : [["Único", 0]];
    if (s.c) return HEX[s.c] || "#888";
    if (p.opcion === "Color") return HEX[vars[s.v][0]] || "#888";
    return DEF_COLOR[p.icono] || "#fafafa";
  };
  const desde = (p) => {
    const vars = Array.isArray(p.variantes) && p.variantes.length ? p.variantes : [["Único", 0]];
    return Math.min(...vars.map((v) => +v[1] || 0));
  };

  function cardProd(p, idxGlobal) {
    const s = asegurarSeleccion(p);
    const vars = Array.isArray(p.variantes) && p.variantes.length ? p.variantes : [["Único", 0]];
    const [vn, vp] = vars[s.v];
    const img = p.img ? `<img src="${esc(p.img)}" alt="${esc(p.nombre)}" loading="lazy">` : ICON[p.icono] || ICON.gi;
    const unico = vars.length === 1;
    const badgeHtml = p.badge
      ? `<span class="badge">${esc(p.badge)}</span>`
      : p.recomendado
        ? `<span class="badge">⭐ Recomendado</span>`
        : "";
    const agotado = Boolean(p.agotado);

    return `<article class="prod${agotado ? " is-out" : ""}" data-id="${esc(p.id)}" data-prod-i="${idxGlobal}">
      <div class="prod-img" style="--c:${colorDe(p)}">${badgeHtml}${agotado ? `<span class="badge badge-out">Agotado</span>` : ""}${img}</div>
      <div class="prod-body">
        <h3>${esc(p.nombre)}</h3><p>${esc(p.desc)}</p>
        <div class="prod-price">${sol(vp)}${vars.length > 1 && desde(p) < vp ? ` <small>· desde ${sol(desde(p))}</small>` : ""}</div>
        ${
          unico
            ? ""
            : `<div class="opt-l">${esc(p.opcion || "Opción")}: ${esc(vn)}</div>
        <div class="opts">${vars
          .map(
            (v, i) =>
              `<button class="opt${i === s.v ? " on" : ""}" type="button" data-v="${i}" aria-label="${esc(p.opcion || "Opción")} ${esc(v[0])}">${p.opcion === "Color" ? `<span class="dot" style="background:${HEX[v[0]] || "#888"}"></span>` : ""}${esc(v[0])}</button>`
          )
          .join("")}</div>`
        }
        ${
          p.colores && p.colores.length
            ? `<div class="opt-l">Color: ${esc(s.c)}</div><div class="opts">${p.colores
                .map(
                  (c) =>
                    `<button class="opt${c === s.c ? " on" : ""}" type="button" data-col="${esc(c)}"><span class="dot" style="background:${HEX[c] || "#888"}"></span>${esc(c)}</button>`
                )
                .join("")}</div>`
            : ""
        }
        <button class="btn btn-sm btn-block add" type="button" ${agotado ? "disabled" : ""}>${agotado ? "Sin stock por ahora" : "Agregar al pedido"}</button>
      </div>
    </article>`;
  }

  function renderTienda() {
    const T = D.tienda;
    const TM = D.tema || {};
    const P = T.productos || [];
    document.title = `Tienda – ${D.club.nombre}`;

    // Fondo y kanji de portada de Tienda Oficial
    const hero = $("#shopHero");
    if (hero) {
      if (TM.shopBgImg) {
        hero.style.backgroundImage = `linear-gradient(180deg,rgba(9,9,10,.65),rgba(9,9,10,.9)),url("${TM.shopBgImg.replace(/"/g, '\\"')}")`;
        hero.classList.add("has-bg");
      } else {
        hero.style.backgroundImage = "";
        hero.classList.remove("has-bg");
      }
    }
    KT.renderKanji($("#kanjiTiendaHero"), TM.kanjiTienda ?? "道具", TM.kanjiTiendaImg);
    if ($("#shopEyebrow")) $("#shopEyebrow").textContent = T.heroEyebrow || "Tienda oficial";

    const sh = $("#shopTitulo");
    if (sh && T.portadaTitulo) {
      const partes = String(T.portadaTitulo).trim().split(/\s+/);
      sh.innerHTML =
        partes.length > 1
          ? `${esc(partes[0])}<br><span class="gold">${esc(partes.slice(1).join(" "))}</span>`
          : `<span class="gold">${esc(partes[0])}</span>`;
    }
    const sd = $("#shopDesc");
    if (sd) {
      sd.textContent =
        T.heroSubtitulo ||
        (T.portadaDesc ? `${T.portadaDesc}. Elige talla y color, arma tu pedido y envíalo por WhatsApp.` : "");
    }

    $("#filtros").innerHTML = Object.keys(CATS)
      .map((c) => `<button class="chip${c === cat ? " on" : ""}" type="button" data-c="${esc(c)}">${esc(c)}</button>`)
      .join("");

    const filtrados = P.map((p, idx) => ({ p, idx })).filter(({ p }) => (CATS[cat] || CATS.Todo)(p));
    $("#productos").innerHTML = filtrados.length
      ? filtrados.map(({ p, idx }) => cardProd(p, idx)).join("")
      : `<div class="empty" style="grid-column:1/-1">No hay productos en esta categoría.</div>`;

    $("#guia").innerHTML = (T.guiaTallas || [])
      .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`)
      .join("");
    $("#notaTienda").textContent = T.nota || "";

    // Si ya había una recomendación visible, actualizarla con los datos nuevos
    if (!$("#recResultado").hidden) calcularRecomendacion();
    reveal();
  }

  // ---------- sistema de recomendación de talla y equipo ----------
  function tallaSegunEstatura(cm) {
    const filas = D.tienda.guiaTallas || [];
    if (!filas.length || !cm) return null;
    for (const fila of filas) {
      const nums = String(fila[1] || "").match(/\d+/g);
      if (nums && nums.length >= 2) {
        const min = Number(nums[0]),
          max = Number(nums[1]);
        if (cm >= min && cm <= max) return fila;
      }
    }
    const primero = filas[0],
      ultimo = filas[filas.length - 1];
    const minGlobal = Number((String(primero[1]).match(/\d+/) || [90])[0]);
    return cm < minGlobal ? primero : ultimo;
  }

  function calcularRecomendacion() {
    const cm = Number($("#recEstatura").value);
    const nivel = $("#recNivel").value || "principiante";
    const out = $("#recResultado");
    const tallaFila = cm >= 70 && cm <= 220 ? tallaSegunEstatura(cm) : null;

    const mapaRec = D.tienda.recomendaciones || {};
    const idsNivel = Array.isArray(mapaRec[nivel]) ? mapaRec[nivel] : [];
    const P = D.tienda.productos || [];
    let prods = idsNivel.map((id) => P.find((p) => p.id === id)).filter(Boolean);
    if (!prods.length) prods = P.filter((p) => p.recomendado).slice(0, 4);

    const etiquetaNivel = {
      principiante: "Principiante",
      intermedio: "Intermedio",
      competencia: "Competencia"
    }[nivel] || nivel;

    const tallaHtml = tallaFila
      ? `<div class="rec-size"><span>Talla sugerida de karategi</span><b>Talla ${esc(tallaFila[0])}</b><small>${esc(tallaFila[1])} · ${esc(tallaFila[2])}</small></div>`
      : `<div class="rec-size"><span>Talla sugerida</span><b>Ingresa tu estatura</b><small>Ej. 145 cm para calcular tu talla exacta</small></div>`;

    const itemsHtml = prods
      .map((p) => {
        const precioDesde = desde(p);
        let varElegida = p.variantes && p.variantes[0] ? p.variantes[0] : ["Único", 0];
        if (tallaFila && p.icono === "gi" && Array.isArray(p.variantes)) {
          const exacta = p.variantes.find((v) => String(v[0]).toLowerCase() === String(tallaFila[0]).toLowerCase());
          if (exacta) varElegida = exacta;
        }
        return `<div class="rec-item">
          <div>
            <b>${esc(p.nombre)}</b>
            <small>${p.icono === "gi" && tallaFila ? `Talla ${esc(varElegida[0])} · ${sol(varElegida[1])}` : `Desde ${sol(precioDesde)}`}</small>
          </div>
          <button type="button" class="btn btn-sm" data-rec-add="${esc(p.id)}" data-rec-var="${esc(varElegida[0])}" data-rec-precio="${Number(varElegida[1]) || 0}" ${p.agotado ? "disabled" : ""}>${p.agotado ? "Agotado" : "+ Agregar"}</button>
        </div>`;
      })
      .join("");

    out.innerHTML = `
      ${tallaHtml}
      <div class="rec-list">
        <p class="opt-l">Equipo recomendado para nivel ${esc(etiquetaNivel)}</p>
        <div class="rec-items">${itemsHtml || `<p class="hint">Sin productos configurados para este nivel.</p>`}</div>
      </div>`;
    out.hidden = false;
  }

  $("#recCalcular").onclick = calcularRecomendacion;
  $("#recNivel").onchange = () => {
    if (!$("#recResultado").hidden) calcularRecomendacion();
  };
  $("#recResultado").addEventListener("click", (e) => {
    const b = e.target.closest("[data-rec-add]");
    if (!b) return;
    const p = (D.tienda.productos || []).find((x) => x.id === b.dataset.recAdd);
    if (!p) return;
    addCart({
      id: p.id,
      nombre: p.nombre,
      opcion: p.variantes && p.variantes.length > 1 ? `${p.opcion || "Opción"} ${b.dataset.recVar}` : "",
      color: p.colores && p.colores.length ? p.colores[0] : null,
      precio: Number(b.dataset.recPrecio) || desde(p)
    });
  });

  // Eventos filtros y tarjetas de productos
  $("#filtros").addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    cat = b.dataset.c;
    KT.rerender();
  });

  $("#productos").addEventListener("click", (e) => {
    if (e.target.closest(".ed-act, .ed-btn, .ed-bar-mini")) return;
    const card = e.target.closest(".prod");
    if (!card) return;
    const P = D.tienda.productos || [];
    const idx = Number(card.dataset.prodI);
    const p = P[idx] || P.find((x) => x.id === card.dataset.id);
    if (!p) return;

    const o = e.target.closest(".opt");
    if (o) {
      const s = asegurarSeleccion(p);
      if (o.dataset.v !== undefined) s.v = +o.dataset.v;
      if (o.dataset.col) s.c = o.dataset.col;
      card.outerHTML = cardProd(p, idx);
      if (window.KT_EDITOR && window.KT_EDITOR.activo) window.KT_EDITOR.decorar();
      return;
    }
    if (e.target.closest(".add")) {
      const s = asegurarSeleccion(p);
      const vars = Array.isArray(p.variantes) && p.variantes.length ? p.variantes : [["Único", 0]];
      const [vn, vp] = vars[s.v];
      addCart({
        id: p.id,
        nombre: p.nombre,
        opcion: vars.length > 1 ? `${p.opcion || "Opción"} ${vn}` : "",
        color: s.c,
        precio: +vp || 0
      });
    }
  });

  // ---------- carrito ----------
  let cart = store.get("kt_carrito", []);
  const key = (i) => [i.id, i.opcion, i.color].join("|");
  function addCart(it) {
    const f = cart.find((x) => key(x) === key(it));
    f ? f.cant++ : cart.push({ ...it, cant: 1 });
    saveCart();
    toast(`✓ ${it.nombre}${it.opcion ? " (" + it.opcion + ")" : ""} agregado`);
    const b = $("#cartBtn");
    b.classList.remove("bump");
    void b.offsetWidth;
    b.classList.add("bump");
  }
  function saveCart() {
    cart = cart.filter((x) => x.cant > 0);
    store.set("kt_carrito", cart);
    renderCart();
  }
  const desc = (i) => [i.opcion, i.color].filter(Boolean).join(" · ");
  function renderCart() {
    const n = cart.reduce((a, x) => a + x.cant, 0),
      tot = cart.reduce((a, x) => a + x.cant * x.precio, 0);
    $("#cartBtn").hidden = n === 0;
    $("#cartCount").textContent = n;
    $("#cartTotal").textContent = sol(tot);
    $("#cartList").innerHTML = n
      ? cart
          .map(
            (x, i) => `<div class="ci"><div><b>${esc(x.nombre)}</b><br><small>${esc(desc(x)) || "&nbsp;"}</small></div>
        <p class="sub">${sol(x.cant * x.precio)}</p><div class="qty"><button type="button" data-i="${i}" data-d="-1" aria-label="Quitar uno">−</button>${x.cant}<button type="button" data-i="${i}" data-d="1" aria-label="Agregar uno">+</button></div><small style="text-align:right">${sol(x.precio)} c/u</small></div>`
          )
          .join("")
      : `<p class="empty-cart">Tu pedido está vacío 🥋</p>`;
    $("#cartSend").disabled = n === 0;
  }
  renderCart();

  const drawer = $("#drawer"),
    bgd = $("#drawerBg");
  const openD = (o) => {
    drawer.classList.toggle("open", o);
    drawer.setAttribute("aria-hidden", !o);
    bgd.hidden = !o;
  };
  $("#cartBtn").onclick = () => openD(true);
  $("#drawerClose").onclick = bgd.onclick = () => openD(false);
  $("#cartList").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-i]");
    if (!b) return;
    cart[b.dataset.i].cant += +b.dataset.d;
    saveCart();
  });
  $("#cartClear").onclick = () => {
    cart = [];
    saveCart();
    openD(false);
  };
  $("#cartSend").onclick = () => {
    const lineas = cart
      .map((x) => `• ${x.cant} x ${x.nombre}${desc(x) ? " (" + desc(x) + ")" : ""} — ${sol(x.cant * x.precio)}`)
      .join("\n");
    const tot = cart.reduce((a, x) => a + x.cant * x.precio, 0);
    window.open(
      wa(`Hola ${D.club.nombre} 👋, quiero hacer este pedido:\n\n${lineas}\n\n*Total: ${sol(tot)}*\n\n¿Tienen stock? Gracias.`),
      "_blank",
      "noopener"
    );
  };

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") openD(false);
  });

  onRender(renderTienda);
  renderTienda();
  cargarDatosVivos();
})();
