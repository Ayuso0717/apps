/* Comanda — pedidos rápidos para un puesto de comida (piloto).
   Sin internet: todo se guarda en el propio teléfono (localStorage).
   En línea (opcional): los pedidos se comparten entre celulares con Firebase (ver sync.js). */
(function () {
  "use strict";
  const CFG = window.CC_CONFIG || { version: "0.0.0" };
  const CLAVE = "comanda.v1";

  const MENU_INICIAL = [
    { id: "chv-pollo", nombre: "Chilaquiles verdes con pollo", corto: "Verdes", sub: "con pollo", salsa: "verde", precio: 65, combo: 85 },
    { id: "chr-pollo", nombre: "Chilaquiles rojos con pollo", corto: "Rojos", sub: "con pollo", salsa: "roja", precio: 65, combo: 85 },
    { id: "chv-arra", nombre: "Chilaquiles verdes con arrachera", corto: "Verdes", sub: "con arrachera", salsa: "verde", precio: 70, combo: 90 },
    { id: "chr-arra", nombre: "Chilaquiles rojos con arrachera", corto: "Rojos", sub: "con arrachera", salsa: "roja", precio: 70, combo: 90 },
    { id: "chanclas", nombre: "Chanclas", corto: "Chanclas", sub: "rojas", salsa: "roja", precio: 60, combo: 80 },
    { id: "ponche", nombre: "Ponche", corto: "Ponche", sub: "", salsa: "bebida", precio: 25, combo: null },
    { id: "refresco", nombre: "Refresco", corto: "Refresco", sub: "", salsa: "bebida", precio: 25, combo: null }
  ];
  const BEBIDAS_COMBO = ["Refresco", "Ponche"];
  const NOTAS_INICIALES = ["Para llevar", "Sin crema", "Sin cebolla", "Sin queso", "Extra salsa"];

  // ---------- Datos ----------
  function nuevo() {
    return {
      v: 1, app: "comanda", creado: new Date().toISOString(),
      negocio: "", menu: JSON.parse(JSON.stringify(MENU_INICIAL)), notasRapidas: NOTAS_INICIALES.slice(),
      pedidos: [], seq: { fecha: "", n: 0 },
      linea: { activo: false, codigo: "", quien: "" },
      ultimoRespaldo: null, vistoBienvenida: false
    };
  }
  function valido(d) { return d && d.v === 1 && d.app === "comanda" && Array.isArray(d.pedidos) && Array.isArray(d.menu); }
  function cargar() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE));
      if (valido(d)) { const n = nuevo(); return Object.assign(n, d, { linea: Object.assign(n.linea, d.linea || {}) }); }
    } catch (e) { /* datos dañados */ }
    return nuevo();
  }
  let D = cargar();
  function guardar() { try { localStorage.setItem(CLAVE, JSON.stringify(D)); } catch (e) { avisoTemporal("No se pudo guardar en el teléfono. Haz un respaldo."); } }

  // ---------- Utilidades ----------
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const pesos = (n) => fmt.format(Math.round((n || 0) * 100) / 100);
  function aISO(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  const hoyISO = () => aISO(new Date());
  function deISO(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  const fLarga = (s) => { const f = deISO(s); return DIAS[f.getDay()] + " " + f.getDate() + " de " + MESES[f.getMonth()]; };
  const hora = (iso) => { const f = new Date(iso); return f.getHours() + ":" + String(f.getMinutes()).padStart(2, "0"); };
  const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const num = (v) => { const n = parseFloat(String(v).replace(/[^0-9.]/g, "")); return isFinite(n) ? n : 0; };
  const item = (k) => D.menu.find((x) => x.id === k);
  const ahora = () => new Date().toISOString();
  function hace(iso) {
    const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
    if (min < 1) return "ahorita";
    if (min < 60) return "hace " + min + " min";
    return "hace " + Math.floor(min / 60) + " h " + (min % 60) + " min";
  }
  const inicial = (s) => (String(s || "").trim()[0] || "").toUpperCase();

  // ---------- Pedido en curso ----------
  let carrito = nuevoCarrito();
  function nuevoCarrito() { return { items: [], notas: [], cliente: "" }; }
  const precioLinea = (l) => l.precio * l.cant;
  const totalDe = (items) => items.reduce((a, l) => a + precioLinea(l), 0);
  function nombreLinea(l) { return l.nombre + (l.combo ? " · combo con " + l.combo.toLowerCase() : ""); }
  function agregar(m, combo) {
    const precio = combo ? m.combo : m.precio;
    const ya = carrito.items.find((l) => l.menuId === m.id && (l.combo || null) === (combo || null));
    if (ya) ya.cant++; else carrito.items.push({ menuId: m.id, nombre: m.nombre, precio, combo: combo || null, cant: 1 });
    if (navigator.vibrate) navigator.vibrate(15);
    pintar();
  }

  function siguienteNumero() {
    const hoy = hoyISO();
    if (D.seq.fecha !== hoy) D.seq = { fecha: hoy, n: 0 };
    // En línea, cada quien numera con su inicial (L1, E1…) para no repetir números entre celulares.
    let n = D.seq.n + 1;
    const pre = enLinea() ? inicial(D.linea.quien) : "";
    while (D.pedidos.some((p) => p.fecha === hoy && p.num === pre + n)) n++;
    D.seq.n = n;
    return pre + n;
  }

  function guardarPedido() {
    if (!carrito.items.length) return;
    const p = {
      id: id(), num: siguienteNumero(), fecha: hoyISO(), creado: ahora(), actualizado: ahora(),
      items: carrito.items.map((l) => Object.assign({}, l)), notas: carrito.notas.slice(), cliente: carrito.cliente.trim(),
      total: totalDe(carrito.items), estado: "pendiente", pago: null, pagoCon: null, cobrado: null,
      quien: enLinea() ? D.linea.quien : ""
    };
    escribir(p);
    carrito = nuevoCarrito();
    pintar();
    mostrarGuardado(p);
  }

  // Toda escritura de pedidos pasa por aquí: guarda en el teléfono y, si está en línea, la comparte.
  function escribir(p) {
    p.actualizado = ahora();
    const i = D.pedidos.findIndex((x) => x.id === p.id);
    if (i >= 0) D.pedidos[i] = p; else D.pedidos.push(p);
    guardar();
    if (enLinea() && sync) sync.guardarPedido(p);
  }

  // ---------- En línea ----------
  let sync = null, estadoSync = "apagado";
  const enLinea = () => !!(D.linea.activo && D.linea.codigo && CFG.firebase);
  function mezclar(remotos) {
    let cambio = false;
    remotos.forEach((r) => {
      const i = D.pedidos.findIndex((x) => x.id === r.id);
      if (i < 0) { D.pedidos.push(r); cambio = true; }
      else if ((r.actualizado || "") > (D.pedidos[i].actualizado || "")) { D.pedidos[i] = r; cambio = true; }
    });
    if (cambio) { guardar(); pintar(true); }
  }
  async function conectar() {
    if (!enLinea()) return;
    estadoSync = "conectando"; pintarEstado();
    try {
      const mod = await import("./sync.js");
      sync = await mod.iniciar(CFG.firebase, D.linea.codigo, {
        alRecibir: mezclar,
        alMenu: (menu) => { if (Array.isArray(menu) && menu.length && JSON.stringify(menu) !== JSON.stringify(D.menu)) { D.menu = menu; guardar(); pintar(true); } },
        alEstado: (s) => { estadoSync = s; pintarEstado(); }
      });
      // Sube lo que este celular tenga de hoy y que el resto quizá no tiene.
      D.pedidos.filter((p) => p.fecha === hoyISO()).forEach((p) => sync.guardarPedido(p));
    } catch (e) {
      console.error(e); estadoSync = "error"; pintarEstado();
    }
  }
  function desconectar() { if (sync) { sync.detener(); sync = null; } estadoSync = "apagado"; pintarEstado(); }
  function pintarEstado() {
    const el = $("#estadoLinea");
    if (!enLinea()) { el.hidden = true; return; }
    el.hidden = false;
    const t = { conectando: "⏳ Conectando", enlinea: "🟢 En línea", sinred: "🟠 Sin señal (se guarda y se sube después)", error: "🔴 Error de conexión", apagado: "⚪ Apagado" };
    el.textContent = t[estadoSync] || estadoSync;
    el.className = "chip-top " + estadoSync;
  }

  // ---------- Vista ----------
  let tab = "pedir", corteFecha = hoyISO();
  const vista = $("#vista"), dlg = $("#dlg");

  function pintar(soloSiNoEscribe) {
    // Si llegan pedidos de otro celular mientras alguien escribe, no le borramos lo que escribe.
    if (soloSiNoEscribe && document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) { pintarBadge(); return; }
    $("#titulo").textContent = D.negocio || "Comanda";
    document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("activo", b.dataset.tab === tab));
    ({ pedir: vPedir, pedidos: vPedidos, corte: vCorte, ajustes: vAjustes })[tab]();
    pintarBadge(); pintarEstado(); pintarAvisos();
  }
  function pintarBadge() {
    const n = activos().length, b = $("#badge");
    b.hidden = !n; b.textContent = n;
  }
  const activos = () => D.pedidos.filter((p) => p.estado === "pendiente" || p.estado === "listo")
    .sort((a, b) => a.creado.localeCompare(b.creado));

  // ----- Pedir -----
  function vPedir() {
    const visibles = D.menu.filter((m) => m.activo !== false);
    const total = totalDe(carrito.items);
    let h = `<div class="menu-grid">` + visibles.map((m) => `
      <button class="plato ${esc(m.salsa || "")}" data-add="${esc(m.id)}">
        <span class="p-nom">${esc(m.corto || m.nombre)}</span>
        <span class="p-sub">${esc(m.sub || "")}</span>
        <span class="p-pre">${pesos(m.precio)}${m.combo ? ` <small>· combo ${pesos(m.combo)}</small>` : ""}</span>
      </button>`).join("") + `</div>`;

    h += `<section class="ticket card">`;
    if (!carrito.items.length) {
      h += `<p class="vacio">Toca un platillo para empezar el pedido.</p>`;
    } else {
      h += carrito.items.map((l, i) => `
        <div class="linea">
          <div class="l-txt"><b>${l.cant}×</b> ${esc(nombreLinea(l))}</div>
          <div class="l-pre">${pesos(precioLinea(l))}</div>
          <div class="l-btns"><button data-menos="${i}" aria-label="Quitar uno">−</button><button data-mas="${i}" aria-label="Agregar uno">+</button></div>
        </div>`).join("");
      h += `<div class="notas">` + D.notasRapidas.map((n) =>
        `<button class="nota ${carrito.notas.includes(n) ? "on" : ""}" data-nota="${esc(n)}">${esc(n)}</button>`).join("") + `</div>`;
      h += `<input id="cliente" class="input" placeholder="Nombre del cliente (opcional)" value="${esc(carrito.cliente)}" autocomplete="off">`;
    }
    h += `</section>`;
    vista.innerHTML = h;

    // Barra fija con el total y el botón de guardar
    let barra = $("#barraTotal");
    if (!barra) { barra = document.createElement("div"); barra.id = "barraTotal"; document.body.appendChild(barra); }
    barra.hidden = !carrito.items.length;
    barra.innerHTML = `<div class="bt-total"><small>Total</small><b>${pesos(total)}</b></div>
      <button class="bt-borrar" id="btBorrar" aria-label="Borrar pedido">🗑</button>
      <button class="bt-guardar" id="btGuardar">Guardar pedido</button>`;
    $("#btGuardar").onclick = guardarPedido;
    $("#btBorrar").onclick = () => { carrito = nuevoCarrito(); pintar(); };

    vista.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", () => {
      const m = item(b.dataset.add);
      if (m.combo) elegirCombo(m); else agregar(m, null);
    }));
    vista.querySelectorAll("[data-mas]").forEach((b) => b.addEventListener("click", () => { carrito.items[+b.dataset.mas].cant++; pintar(); }));
    vista.querySelectorAll("[data-menos]").forEach((b) => b.addEventListener("click", () => {
      const l = carrito.items[+b.dataset.menos]; l.cant--;
      if (l.cant <= 0) carrito.items.splice(+b.dataset.menos, 1);
      pintar();
    }));
    vista.querySelectorAll("[data-nota]").forEach((b) => b.addEventListener("click", () => {
      const n = b.dataset.nota, i = carrito.notas.indexOf(n);
      if (i >= 0) carrito.notas.splice(i, 1); else carrito.notas.push(n);
      b.classList.toggle("on");
    }));
    const c = $("#cliente"); if (c) c.addEventListener("input", () => { carrito.cliente = c.value; });
  }

  function elegirCombo(m) {
    abrir(`<div class="dlg-cab"><h2>${esc(m.nombre)}</h2><button class="x" data-cerrar>✕</button></div>
      <div class="dlg-cuerpo opciones">
        <button class="opcion" data-c="">Solo <b>${pesos(m.precio)}</b></button>
        ${BEBIDAS_COMBO.map((b) => `<button class="opcion combo" data-c="${b}">Combo con ${b.toLowerCase()} <b>${pesos(m.combo)}</b></button>`).join("")}
      </div>`);
    dlg.querySelectorAll("[data-c]").forEach((b) => b.addEventListener("click", () => { cerrar(); agregar(m, b.dataset.c || null); }));
  }

  function mostrarGuardado(p) {
    abrir(`<div class="dlg-cuerpo centro">
        <div class="ok-num">Pedido #${esc(p.num)}</div>
        <div class="ok-total">${pesos(p.total)}</div>
        <p class="suave">Se cobra al entregar.${p.cliente ? " Cliente: " + esc(p.cliente) : ""}</p>
        <button class="btn primario ancho" data-cerrar>Siguiente pedido</button>
      </div>`);
  }

  // ----- Pedidos -----
  function vPedidos() {
    quitarBarra();
    const lista = activos();
    let h = "";
    if (!lista.length) h += `<div class="card vacio">No hay pedidos pendientes. 🎉</div>`;
    h += lista.map((p) => `
      <article class="card pedido ${p.estado}">
        <div class="pd-cab">
          <span class="pd-num">#${esc(p.num)}</span>
          <span class="pd-cli">${esc(p.cliente || "")}</span>
          <span class="pd-hora" data-hace="${esc(p.creado)}">${hace(p.creado)}</span>
        </div>
        <ul class="pd-items">${p.items.map((l) => `<li><b>${l.cant}×</b> ${esc(nombreLinea(l))}</li>`).join("")}</ul>
        ${p.notas && p.notas.length ? `<div class="pd-notas">📝 ${p.notas.map(esc).join(" · ")}</div>` : ""}
        <div class="pd-pie">
          <b class="pd-total">${pesos(p.total)}</b>
          ${p.estado === "pendiente" ? `<button class="btn" data-listo="${p.id}">Ya está listo</button>` : `<span class="tag-listo">✅ Listo</span>`}
          <button class="btn primario" data-cobrar="${p.id}">Entregar y cobrar</button>
        </div>
        <button class="link" data-mas-op="${p.id}">Más opciones</button>
      </article>`).join("");

    const hoy = D.pedidos.filter((p) => p.fecha === hoyISO() && p.estado === "entregado")
      .sort((a, b) => (b.cobrado || "").localeCompare(a.cobrado || "")).slice(0, 8);
    if (hoy.length) {
      h += `<h3 class="sub">Últimos entregados hoy</h3><div class="card">` + hoy.map((p) => `
        <div class="fila-ent"><span>#${esc(p.num)} ${esc(p.cliente || "")}</span><span>${p.pago === "efectivo" ? "💵" : "📲"} ${pesos(p.total)}</span><span class="suave">${hora(p.cobrado)}</span>
        <button class="link" data-mas-op="${p.id}">⋯</button></div>`).join("") + `</div>`;
    }
    vista.innerHTML = h;
    vista.querySelectorAll("[data-listo]").forEach((b) => b.addEventListener("click", () => {
      const p = D.pedidos.find((x) => x.id === b.dataset.listo); p.estado = "listo"; escribir(p); pintar();
    }));
    vista.querySelectorAll("[data-cobrar]").forEach((b) => b.addEventListener("click", () => cobrar(D.pedidos.find((x) => x.id === b.dataset.cobrar))));
    vista.querySelectorAll("[data-mas-op]").forEach((b) => b.addEventListener("click", () => masOpciones(D.pedidos.find((x) => x.id === b.dataset.masOp))));
  }

  function cobrar(p) {
    let medio = "efectivo", con = null;
    function cuerpo() {
      const cambio = con != null ? con - p.total : null;
      const billetes = [p.total].concat([50, 100, 200, 500, 1000].filter((v) => v > p.total).slice(0, 3));
      return `<div class="dlg-cab"><h2>Cobrar pedido #${esc(p.num)}</h2><button class="x" data-cerrar>✕</button></div>
        <div class="dlg-cuerpo">
          <div class="cobro-total">${pesos(p.total)}</div>
          <div class="seg grande" id="segMedio">
            <button data-v="efectivo" class="${medio === "efectivo" ? "on" : ""}">💵 Efectivo</button>
            <button data-v="transferencia" class="${medio === "transferencia" ? "on" : ""}">📲 Transferencia</button>
          </div>
          ${medio === "efectivo" ? `
            <label class="campo">¿Con cuánto paga?</label>
            <div class="billetes">${billetes.map((v) => `<button class="billete ${con === v ? "on" : ""}" data-con="${v}">${v === p.total ? "Exacto" : pesos(v)}</button>`).join("")}</div>
            <input id="conOtro" class="input" inputmode="decimal" placeholder="Otra cantidad" value="${con != null && !billetes.includes(con) ? con : ""}">
            <div class="cambio ${cambio != null && cambio < 0 ? "neg" : ""}">${cambio == null ? "&nbsp;" : cambio < 0 ? "Faltan " + pesos(-cambio) : "Cambio: <b>" + pesos(cambio) + "</b>"}</div>` : ""}
          <button class="btn primario ancho" id="btnCobrado">Entregado y cobrado</button>
        </div>`;
    }
    function enlazar() {
      dlg.querySelectorAll("#segMedio button").forEach((b) => b.addEventListener("click", () => { medio = b.dataset.v; if (medio !== "efectivo") con = null; render(); }));
      dlg.querySelectorAll("[data-con]").forEach((b) => b.addEventListener("click", () => { con = +b.dataset.con; render(); }));
      const otro = $("#conOtro", dlg);
      if (otro) otro.addEventListener("change", () => { con = otro.value ? num(otro.value) : null; render(); });
      $("#btnCobrado", dlg).addEventListener("click", () => {
        if (medio === "efectivo" && otro && otro.value) con = num(otro.value);
        p.estado = "entregado"; p.pago = medio; p.pagoCon = medio === "efectivo" ? con : null; p.cobrado = ahora();
        if (enLinea()) p.cobro = D.linea.quien;
        escribir(p); cerrar(); pintar();
      });
    }
    function render() { dlg.innerHTML = cuerpo(); enlazarCerrar(); enlazar(); }
    abrir(""); render();
  }

  function masOpciones(p) {
    const ent = p.estado === "entregado";
    abrir(`<div class="dlg-cab"><h2>Pedido #${esc(p.num)}</h2><button class="x" data-cerrar>✕</button></div>
      <div class="dlg-cuerpo opciones">
        ${ent ? `<button class="opcion" data-op="regresar">↩️ Regresar a pendientes (se quita el cobro)</button>` : ""}
        ${!ent ? `<button class="opcion" data-op="editar">✏️ Cambiar el pedido</button>` : ""}
        ${!ent && p.estado === "listo" ? `<button class="opcion" data-op="nolisto">⏳ Marcar como no listo</button>` : ""}
        <button class="opcion peligro" data-op="cancelar">❌ Cancelar pedido</button>
      </div>`);
    dlg.querySelectorAll("[data-op]").forEach((b) => b.addEventListener("click", () => {
      const op = b.dataset.op;
      if (op === "regresar") { p.estado = "pendiente"; p.pago = null; p.pagoCon = null; p.cobrado = null; escribir(p); }
      if (op === "nolisto") { p.estado = "pendiente"; escribir(p); }
      if (op === "cancelar") { if (!confirm("¿Cancelar el pedido #" + p.num + "?")) return; p.estado = "cancelado"; escribir(p); }
      if (op === "editar") {
        // Se pasa al carrito y el pedido viejo se cancela; al guardar queda con número nuevo.
        carrito = { items: p.items.map((l) => Object.assign({}, l)), notas: (p.notas || []).slice(), cliente: p.cliente || "" };
        p.estado = "cancelado"; p.motivo = "editado"; escribir(p); tab = "pedir";
      }
      cerrar(); pintar();
    }));
  }

  // ----- Corte -----
  function vCorte() {
    quitarBarra();
    const del = D.pedidos.filter((p) => p.fecha === corteFecha);
    const ent = del.filter((p) => p.estado === "entregado");
    const pend = del.filter((p) => p.estado === "pendiente" || p.estado === "listo");
    const canc = del.filter((p) => p.estado === "cancelado" && p.motivo !== "editado");
    const suma = (arr) => arr.reduce((a, p) => a + p.total, 0);
    const efectivo = suma(ent.filter((p) => p.pago === "efectivo")), transf = suma(ent.filter((p) => p.pago === "transferencia"));

    // Conteo por platillo (cobrados) y bebidas para surtir (solas + en combo)
    const conteo = {};
    let combos = 0;
    const bebidas = { Refresco: 0, Ponche: 0 };
    ent.forEach((p) => p.items.forEach((l) => {
      const c = conteo[l.nombre] || (conteo[l.nombre] = { cant: 0, combo: 0, dinero: 0 });
      c.cant += l.cant; c.dinero += precioLinea(l);
      if (l.combo) { c.combo += l.cant; combos += l.cant; bebidas[l.combo] = (bebidas[l.combo] || 0) + l.cant; }
      if (bebidas[l.nombre] != null) bebidas[l.nombre] += l.cant;
    }));
    const filas = Object.entries(conteo).sort((a, b) => b[1].cant - a[1].cant);
    const max = filas.length ? filas[0][1].cant : 1;
    const dias = [...new Set(D.pedidos.map((p) => p.fecha))].sort();
    const i = dias.indexOf(corteFecha);

    let h = `<div class="periodo">
        <button class="flecha" id="diaAnt" ${i <= 0 && dias.length && corteFecha <= dias[0] ? "disabled" : ""}>‹</button>
        <strong>${corteFecha === hoyISO() ? "Hoy, " : ""}${fLarga(corteFecha)}</strong>
        <button class="flecha" id="diaSig" ${corteFecha >= hoyISO() ? "disabled" : ""}>›</button>
      </div>
      <div class="resumen">
        <div class="cifra grande"><small>Cobrado</small><b>${pesos(suma(ent))}</b></div>
        <div class="cifra"><small>💵 Efectivo</small><b>${pesos(efectivo)}</b></div>
        <div class="cifra"><small>📲 Transferencia</small><b>${pesos(transf)}</b></div>
        <div class="cifra"><small>Pedidos cobrados</small><b>${ent.length}</b></div>
        <div class="cifra"><small>Ticket promedio</small><b>${ent.length ? pesos(suma(ent) / ent.length) : "—"}</b></div>
      </div>`;
    if (pend.length) h += `<div class="card alerta">⏳ ${pend.length} pedido${pend.length > 1 ? "s" : ""} sin cobrar por ${pesos(suma(pend))}. No entran en el corte hasta que se cobren.</div>`;

    h += `<div class="card"><h2>Lo que se vendió</h2>`;
    h += filas.length ? filas.map(([n, c]) => `
      <div class="barra-fila"><div class="arriba"><span>${esc(n)}</span><span><b>${c.cant}</b>${c.combo ? ` (${c.combo} en combo)` : ""} · ${pesos(c.dinero)}</span></div>
      <div class="barra"><i style="width:${Math.round(c.cant / max * 100)}%"></i></div></div>`).join("")
      : `<p class="suave">Todavía no hay pedidos cobrados este día.</p>`;
    h += `</div>`;
    if (filas.length) {
      h += `<div class="card"><h2>Para surtir</h2>
        <div class="surtir"><div><b>${bebidas.Refresco}</b><small>refrescos<br>(${bebidas.Refresco - (conteo.Refresco ? conteo.Refresco.cant : 0)} en combo)</small></div>
        <div><b>${bebidas.Ponche}</b><small>ponches<br>(${bebidas.Ponche - (conteo.Ponche ? conteo.Ponche.cant : 0)} en combo)</small></div>
        <div><b>${combos}</b><small>combos<br>en total</small></div></div></div>`;
    }
    if (canc.length) h += `<p class="suave centro">${canc.length} pedido${canc.length > 1 ? "s" : ""} cancelado${canc.length > 1 ? "s" : ""} (${pesos(suma(canc))}), no cuentan.</p>`;
    if (ent.length) h += `<button class="btn ancho" id="btnCompartir">📤 Mandar corte por WhatsApp</button>`;
    vista.innerHTML = h;

    $("#diaAnt").onclick = () => { const prev = dias.filter((d) => d < corteFecha).pop(); if (prev) { corteFecha = prev; pintar(); } };
    $("#diaSig").onclick = () => { const sig = dias.find((d) => d > corteFecha) || hoyISO(); corteFecha = sig > hoyISO() ? hoyISO() : sig; pintar(); };
    const bc = $("#btnCompartir");
    if (bc) bc.onclick = () => {
      let t = `*Corte ${D.negocio ? D.negocio + " " : ""}— ${fLarga(corteFecha)}*\n`;
      t += `Cobrado: ${pesos(suma(ent))} (efectivo ${pesos(efectivo)}, transferencia ${pesos(transf)})\nPedidos: ${ent.length}\n\n`;
      t += filas.map(([n, c]) => `${c.cant} ${n}${c.combo ? ` (${c.combo} combo)` : ""}`).join("\n");
      t += `\n\nRefrescos: ${bebidas.Refresco} · Ponches: ${bebidas.Ponche}`;
      if (pend.length) t += `\nSin cobrar: ${pend.length} (${pesos(suma(pend))})`;
      window.open("https://wa.me/?text=" + encodeURIComponent(t), "_blank");
    };
  }

  // ----- Ajustes -----
  function vAjustes() {
    quitarBarra();
    const fb = !!CFG.firebase;
    let h = `<div class="card"><h2>Negocio</h2>
        <label class="campo">Nombre del negocio (sale arriba)</label>
        <input id="aNegocio" class="input" value="${esc(D.negocio)}" placeholder="Ej. Chilaquiles Doña…">
      </div>
      <div class="card"><h2>Menú y precios</h2>
        <p class="suave">Cambia precios o apaga un platillo si se acabó.</p>
        ${D.menu.map((m, i) => `<div class="menu-fila">
          <label class="sw"><input type="checkbox" data-act="${i}" ${m.activo !== false ? "checked" : ""}><span></span></label>
          <div class="mf-nom">${esc(m.nombre)}</div>
          <label class="mf-pre">$<input class="input chico" inputmode="decimal" data-pre="${i}" value="${m.precio}"></label>
          ${m.combo != null ? `<label class="mf-pre">combo $<input class="input chico" inputmode="decimal" data-combo="${i}" value="${m.combo}"></label>` : `<span class="mf-pre"></span>`}
        </div>`).join("")}
        <label class="campo">Notas rápidas (separadas por coma)</label>
        <input id="aNotas" class="input" value="${esc(D.notasRapidas.join(", "))}">
      </div>
      <div class="card"><h2>Varios celulares (en línea)</h2>`;
    if (!fb) {
      h += `<p class="suave">Por ahora esta app trabaja solo en este celular, sin internet. El modo para compartir pedidos entre varios celulares se activa en una próxima versión.</p>`;
    } else if (!D.linea.activo) {
      h += `<p class="suave">Conecta este celular al puesto para que todos vean los mismos pedidos. Si se va la señal, la app sigue funcionando y sube los pedidos cuando regresa.</p>
        <label class="campo">Tu nombre</label><input id="lQuien" class="input" value="${esc(D.linea.quien)}" placeholder="Ej. Esposa, Monse…">
        <label class="campo">Código del puesto</label><input id="lCodigo" class="input" value="${esc(D.linea.codigo)}" placeholder="Ej. CHIL-7K3P9Q" autocapitalize="characters">
        <div class="fila-btns"><button class="btn primario" id="lConectar">Conectar</button><button class="btn" id="lNuevo">Crear código nuevo</button></div>`;
    } else {
      h += `<p>Conectado como <b>${esc(D.linea.quien)}</b> al puesto <b>${esc(D.linea.codigo)}</b>.</p>
        <p class="suave">Pásale este código a quien vaya a atender para que lo ponga en su celular. Tus pedidos se numeran con tu inicial (${esc(inicial(D.linea.quien))}1, ${esc(inicial(D.linea.quien))}2…).</p>
        <div class="fila-btns"><button class="btn" id="lCompartir">📤 Mandar código</button><button class="btn peligro" id="lSalir">Desconectar</button></div>`;
    }
    h += `</div>
      <div class="card"><h2>Respaldo</h2>
        <p class="suave">${D.ultimoRespaldo ? "Último respaldo: " + fLarga(D.ultimoRespaldo.slice(0, 10)) : "Aún no haces respaldo."} Guarda el archivo en WhatsApp o en tu correo.</p>
        <div class="fila-btns"><button class="btn" id="bRespaldo">💾 Hacer respaldo</button><button class="btn" id="bCargar">📂 Cargar respaldo</button></div>
        <input type="file" id="fCargar" accept="application/json,.json" hidden>
      </div>
      <div class="card"><h2>Ayuda</h2>
        <div class="fila-btns"><button class="btn" id="bAyuda">❓ Cómo se usa</button>${CFG.whatsappComentarios ? `<button class="btn" id="bComent">💬 Mandar comentario</button>` : ""}</div>
        <button class="link peligro" id="bBorrar">Borrar todos los pedidos de este celular</button>
      </div>
      <p class="suave centro">Comanda v${esc(CFG.version)} · piloto</p>`;
    vista.innerHTML = h;

    $("#aNegocio").addEventListener("change", (e) => { D.negocio = e.target.value.trim(); guardar(); $("#titulo").textContent = D.negocio || "Comanda"; });
    $("#aNotas").addEventListener("change", (e) => { D.notasRapidas = e.target.value.split(",").map((s) => s.trim()).filter(Boolean); guardar(); });
    const menuCambio = () => { guardar(); if (enLinea() && sync) sync.guardarMenu(D.menu); };
    vista.querySelectorAll("[data-act]").forEach((el) => el.addEventListener("change", () => { D.menu[+el.dataset.act].activo = el.checked; menuCambio(); }));
    vista.querySelectorAll("[data-pre]").forEach((el) => el.addEventListener("change", () => { D.menu[+el.dataset.pre].precio = num(el.value); menuCambio(); }));
    vista.querySelectorAll("[data-combo]").forEach((el) => el.addEventListener("change", () => { D.menu[+el.dataset.combo].combo = num(el.value); menuCambio(); }));

    const lc = $("#lConectar");
    if (lc) {
      $("#lNuevo").onclick = () => {
        const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; let c = "";
        const r = crypto.getRandomValues(new Uint8Array(6)); r.forEach((x) => { c += abc[x % abc.length]; });
        $("#lCodigo").value = "PUESTO-" + c;
      };
      lc.onclick = () => {
        const quien = $("#lQuien").value.trim(), codigo = $("#lCodigo").value.trim().toUpperCase();
        if (!quien) return alert("Escribe tu nombre.");
        if (codigo.length < 8) return alert("El código debe tener al menos 8 letras o números. Usa \"Crear código nuevo\" o pide el código a quien ya lo tiene.");
        D.linea = { activo: true, codigo, quien }; guardar(); conectar(); pintar();
      };
    }
    const ls = $("#lSalir");
    if (ls) ls.onclick = () => { if (!confirm("¿Desconectar este celular? Los pedidos se quedan guardados aquí.")) return; D.linea.activo = false; guardar(); desconectar(); pintar(); };
    const lsh = $("#lCompartir");
    if (lsh) lsh.onclick = () => window.open("https://wa.me/?text=" + encodeURIComponent(`Código del puesto para la app Comanda: ${D.linea.codigo}\nAbre ${location.origin + location.pathname} → Ajustes → Varios celulares.`), "_blank");

    $("#bRespaldo").onclick = respaldar;
    $("#bCargar").onclick = () => $("#fCargar").click();
    $("#fCargar").onchange = (e) => {
      const f = e.target.files[0]; if (!f) return;
      f.text().then((t) => {
        const d = JSON.parse(t);
        if (!valido(d)) throw new Error("no válido");
        if (!confirm("Esto reemplaza lo que hay en este celular por el respaldo. ¿Seguir?")) return;
        D = Object.assign(nuevo(), d); guardar(); pintar();
      }).catch(() => alert("Ese archivo no es un respaldo de Comanda."));
    };
    $("#bAyuda").onclick = bienvenida;
    const bc = $("#bComent");
    if (bc) bc.onclick = () => window.open("https://wa.me/" + CFG.whatsappComentarios + "?text=" + encodeURIComponent("Comentario sobre Comanda v" + CFG.version + ": "), "_blank");
    $("#bBorrar").onclick = () => {
      if (!confirm("¿Borrar TODOS los pedidos de este celular? Haz un respaldo antes. No se puede deshacer.")) return;
      D.pedidos = []; D.seq = { fecha: "", n: 0 }; guardar(); pintar();
    };
  }

  function respaldar() {
    D.ultimoRespaldo = ahora(); guardar();
    const nombre = "respaldo-comanda-" + hoyISO() + ".json";
    const blob = new Blob([JSON.stringify(D, null, 1)], { type: "application/json" });
    const file = new File([blob], nombre, { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: nombre }).catch(() => {});
    } else {
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nombre; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
    pintar();
  }

  function bienvenida() {
    abrir(`<div class="dlg-cab"><h2>Cómo se usa</h2><button class="x" data-cerrar>✕</button></div>
      <div class="dlg-cuerpo ayuda">
        <p><b>1. Pedir:</b> toca los platillos. Si lleva combo, elige refresco o ponche. Abajo ves el total para decírselo al cliente. Toca <b>Guardar pedido</b>.</p>
        <p><b>2. Pedidos:</b> ahí están los que faltan por entregar, con su número. Cuando esté listo, toca <b>Entregar y cobrar</b>, elige efectivo o transferencia y la app te dice el cambio.</p>
        <p><b>3. Corte:</b> cuánto se cobró en el día, cuánto en efectivo y en transferencia, qué se vendió más y cuántos refrescos y ponches salieron.</p>
        <p><b>4. Ajustes:</b> cambia precios, apaga lo que se acabe y haz un respaldo al cerrar.</p>
        <p class="suave">Funciona sin internet. Los pedidos se guardan en este celular. Para instalarla: en iPhone, Safari → Compartir → "Agregar a inicio"; en Android, Chrome → menú → "Instalar app".</p>
        <button class="btn primario ancho" data-cerrar>Entendido</button>
      </div>`);
    D.vistoBienvenida = true; guardar();
  }

  // ---------- Diálogo ----------
  function abrir(html) { dlg.innerHTML = html; enlazarCerrar(); if (!dlg.open) dlg.showModal(); }
  function enlazarCerrar() { dlg.querySelectorAll("[data-cerrar]").forEach((b) => b.addEventListener("click", cerrar)); }
  function cerrar() { dlg.close(); }
  dlg.addEventListener("click", (e) => { if (e.target === dlg) cerrar(); });
  function quitarBarra() { const b = $("#barraTotal"); if (b) b.hidden = true; }

  // ---------- Avisos ----------
  let hayActualizacion = null, avisoTxt = "";
  function avisoTemporal(t) { avisoTxt = t; pintarAvisos(); setTimeout(() => { avisoTxt = ""; pintarAvisos(); }, 5000); }
  function pintarAvisos() {
    let h = "";
    if (hayActualizacion) h += `<div class="aviso"><span>🆕 Hay una versión nueva.</span><button data-av="actualizar">Actualizar</button></div>`;
    if (avisoTxt) h += `<div class="aviso">${esc(avisoTxt)}</div>`;
    const ayer = D.pedidos.some((p) => p.fecha < hoyISO() && (p.estado === "pendiente" || p.estado === "listo"));
    if (ayer) h += `<div class="aviso">⚠️ Hay pedidos de días anteriores sin cobrar. Revísalos en Pedidos.</div>`;
    $("#avisos").innerHTML = h;
    const b = $("[data-av=actualizar]"); if (b) b.onclick = () => hayActualizacion.postMessage("actualizar");
  }

  // ---------- Arranque ----------
  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.tab; if (tab === "corte") corteFecha = hoyISO(); pintar(); window.scrollTo(0, 0); }));
  setInterval(() => { if (tab === "pedidos") document.querySelectorAll("[data-hace]").forEach((el) => { el.textContent = hace(el.dataset.hace); }); }, 30000);

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol) && !window.CC_SIN_SW) {
    navigator.serviceWorker.register("sw.js").then((reg) => {
      const avisar = (w) => { hayActualizacion = w; pintarAvisos(); };
      if (reg.waiting && navigator.serviceWorker.controller) avisar(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        w && w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) avisar(w); });
      });
      document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
    // Solo se recarga cuando se actualiza una versión, no la primera vez que se instala.
    let recargando = false; const habia = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (habia && !recargando) { recargando = true; location.reload(); } });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  pintar();
  if (!D.vistoBienvenida) bienvenida();
  conectar();
})();
