/* Cuentas de Casa — pagos y deudas de la casa (piloto).
   Todo se guarda en el propio teléfono (localStorage). No hay servidor ni cuentas. */
(function () {
  "use strict";
  const CFG = window.CC_CONFIG || { version: "0.0.0" };
  const CLAVE = "cuentasCasa.v1";

  const CAT_GASTO = ["Casa", "Comida", "Súper", "Luz / agua / gas", "Pasaje", "Uber / taxi", "Gasolina", "Celulares",
    "Salud", "Emergencia de salud", "Chucherías", "Ayuda a familia", "Seguro Liverpool", "Otro gasto"];
  const CAT_INGRESO = ["Quincena", "Aporte para la casa", "Propinas", "Aguinaldo / extra", "Venta", "Otro ingreso"];
  const MEDIOS = { efectivo: "💵 Efectivo", tarjeta: "💳 Tarjeta" };

  // ---------- Datos ----------
  function nuevo() {
    return {
      v: 1, app: "cuentas-casa", creado: new Date().toISOString(),
      ajustes: { nombre: "", dineroInicial: 0, tarjetaInicial: 0, fechaInicial: hoyISO(), notaInicial: "" },
      deudas: [], plan: [], movs: [], saldosReales: [],
      ultimoRespaldo: null, vistoBienvenida: false
    };
  }
  // Datos de versiones anteriores: todo lo que ya estaba se cuenta como efectivo.
  function completar(d) { if (d.ajustes.tarjetaInicial == null) d.ajustes.tarjetaInicial = 0; return d; }
  function valido(d) { return d && d.v === 1 && Array.isArray(d.deudas) && Array.isArray(d.plan) && Array.isArray(d.movs); }
  function cargar() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE));
      if (valido(d)) return completar(Object.assign(nuevo(), d));
    } catch (e) { /* datos dañados */ }
    if (valido(window.CC_DATOS_INICIALES)) return Object.assign(nuevo(), JSON.parse(JSON.stringify(window.CC_DATOS_INICIALES)));
    return nuevo();
  }
  let D = cargar();
  function guardar() { localStorage.setItem(CLAVE, JSON.stringify(D)); }

  // ---------- Utilidades ----------
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
  const r2 = (n) => Math.round((n || 0) * 100) / 100;
  const pesos = (n) => fmt.format(r2(n));
  function aISO(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function hoyISO() { return aISO(new Date()); }
  function deISO(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  const fCorta = (s) => { const f = deISO(s); return f.getDate() + " " + MESES[f.getMonth()].slice(0, 3); };
  const fLarga = (s) => { const f = deISO(s); return DIAS[f.getDay()] + " " + f.getDate() + " de " + MESES[f.getMonth()]; };
  const mesDe = (s) => s.slice(0, 7);
  const nombreMes = (ym) => { const [y, m] = ym.split("-").map(Number); return MESES[m - 1] + " " + y; };
  function sumarMes(ym, k) { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + k, 1); return aISO(d).slice(0, 7); }
  const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const num = (v) => { const n = parseFloat(String(v).replace(/[^0-9.\-]/g, "")); return isFinite(n) ? n : 0; };
  const deuda = (k) => D.deudas.find((x) => x.id === k);

  // ---------- Cálculos ----------
  // Dinero disponible = dinero con el que empezaron + lo que entró − lo que salió (gastos y pagos).
  // Cada movimiento es en efectivo o con tarjeta (sin dato = efectivo). "Pasar dinero" mueve de uno a otro.
  const medioDe = (m) => m.medio === "tarjeta" ? "tarjeta" : "efectivo";
  function efectoEn(m, medio) {
    if (m.tipo === "traspaso") return m.desde === medio ? -m.monto : m.monto;
    if (medioDe(m) !== medio) return 0;
    return m.tipo === "ingreso" ? m.monto : -m.monto;
  }
  function dineroEn(medio) {
    const ini = medio === "tarjeta" ? (D.ajustes.tarjetaInicial || 0) : D.ajustes.dineroInicial;
    return r2(ini + D.movs.reduce((a, m) => a + efectoEn(m, medio), 0));
  }
  function disponible() { return dineroEn("efectivo") + dineroEn("tarjeta"); }
  // Último medio usado para algo con ese nombre (para proponerlo la siguiente vez).
  function medioUsual(nota) {
    const prev = D.movs.filter((m) => m.tipo !== "traspaso" && m.nota === nota).sort((a, b) => (b.fecha + b.creado).localeCompare(a.fecha + a.creado))[0];
    return prev ? medioDe(prev) : "efectivo";
  }
  const segMedio = (idx, val) => `<label class="campo">¿Con qué?</label><div class="seg" id="${idx}">
    <button data-v="efectivo" class="${val === "efectivo" ? "on" : ""}">💵 Efectivo</button>
    <button data-v="tarjeta" class="${val === "tarjeta" ? "on" : ""}">💳 Tarjeta</button></div>`;
  function enlazarSeg(idx, alCambiar) {
    dlg.querySelectorAll("#" + idx + " button").forEach((b) => b.addEventListener("click", () => {
      dlg.querySelectorAll("#" + idx + " button").forEach((x) => x.classList.toggle("on", x === b)); alCambiar(b.dataset.v);
    }));
  }
  // Parte de un movimiento que baja la deuda (en Liverpool el seguro no baja la deuda).
  const capitalDe = (m) => (m.capital != null ? m.capital : m.monto);

  // Saldo de una deuda. En préstamos con interés se estima: cada mes, en su día de pago, crece por la tasa.
  // Si capturaron el saldo real (lo que dice la app del banco), se parte de ahí.
  function saldo(dd, hasta) {
    hasta = hasta || "9999-12-31";
    const reales = D.saldosReales.filter((s) => s.deuda === dd.id && s.fecha <= hasta)
      .sort((a, b) => (a.fecha + a.creado).localeCompare(b.fecha + b.creado));
    const ult = reales[reales.length - 1];
    let base = ult ? ult.saldo : dd.inicial;
    const desde = ult ? ult.fecha : (dd.base || "2000-01-01");
    const desdeCreado = ult ? ult.creado : "";
    // Sin saldo real: cuentan todos los pagos anotados. Con saldo real: solo los posteriores.
    const pagos = D.movs.filter((m) => m.deuda === dd.id && m.fecha <= hasta &&
      (!ult || m.fecha > desde || (m.fecha === desde && m.creado > desdeCreado)));
    if (dd.tipo !== "interes") return Math.max(0, base - pagos.reduce((a, m) => a + capitalDe(m), 0));
    // Préstamo con interés: eventos de interés en el día de pago de cada mes, después de "desde".
    const ev = [];
    let f = deISO(desde); f = new Date(f.getFullYear(), f.getMonth(), dd.dia);
    if (aISO(f) <= desde) f = new Date(f.getFullYear(), f.getMonth() + 1, dd.dia);
    const lim = hasta === "9999-12-31" ? hoyISO() : hasta;
    while (aISO(f) <= lim) { ev.push({ fecha: aISO(f), int: true }); f = new Date(f.getFullYear(), f.getMonth() + 1, dd.dia); }
    pagos.forEach((m) => ev.push({ fecha: m.fecha, monto: capitalDe(m), creado: m.creado }));
    ev.sort((a, b) => a.fecha === b.fecha ? (a.int ? -1 : b.int ? 1 : 0) : a.fecha.localeCompare(b.fecha));
    let s = base;
    ev.forEach((e) => { if (e.int) { if (s > 0.005) s *= 1 + dd.tasa; } else s -= e.monto; });
    return Math.max(0, r2(s));
  }
  const liquidada = (dd) => saldo(dd) < 0.5;
  const totalDeuda = () => D.deudas.reduce((a, dd) => a + saldo(dd), 0);
  const totalInicial = () => D.deudas.reduce((a, dd) => a + dd.inicial, 0);
  // Deuda a la que van los abonos: la de interés más cara que siga viva.
  function destinoAbono() {
    return D.deudas.filter((dd) => dd.tipo === "interes" && !liquidada(dd)).sort((a, b) => b.tasa - a.tasa)[0] || null;
  }
  function deudaDeItem(it) { if (it.hecho && it.deudaReal) return deuda(it.deudaReal); return it.deuda === "auto" ? destinoAbono() : (it.deuda ? deuda(it.deuda) : null); }
  // Un renglón del plan ya no aplica si su deuda está liquidada (y no se marcó).
  const noAplica = (it) => !it.hecho && it.deuda && (it.deuda === "auto" ? !destinoAbono() : (deuda(it.deuda) && liquidada(deuda(it.deuda))));
  const pendiente = (it) => !it.hecho && !noAplica(it);
  // Próximo cobro pendiente (quincena).
  function proximoCobro() {
    return D.plan.filter((it) => it.tipo === "ingreso" && it.cat === "Quincena" && !it.hecho && it.fecha >= hoyISO())
      .sort((a, b) => a.fecha.localeCompare(b.fecha))[0] || null;
  }
  // Lo que hay que tener apartado: pagos y gastos pendientes antes del siguiente cobro (incluye vencidos).
  function porApartar(sinDeuda) {
    const pc = proximoCobro();
    const lim = pc ? pc.fecha : "9999-12-31";
    return D.plan.filter((it) => pendiente(it) && (it.tipo === "pago" || it.tipo === "gasto") && it.fecha < lim && (!sinDeuda || it.deuda !== sinDeuda));
  }
  const sumaMontos = (l) => l.reduce((a, it) => a + it.monto, 0);
  // Cuánto se puede abonar hoy. Si alcanza para liquidar la deuda más cara, se sugiere liquidarla
  // (y ya no hace falta apartar su siguiente pago); lo que sobre se sugiere después para la siguiente.
  function puedeAbonar() {
    const ap = sumaMontos(porApartar());
    const dest = destinoAbono();
    if (!dest) return { monto: 0, dest: null, ap, liquida: false };
    const disp = disponible(), s = saldo(dest);
    if (disp - sumaMontos(porApartar(dest.id)) >= s) return { monto: s, dest, ap, liquida: true };
    return { monto: Math.max(0, r2(disp - ap)), dest, ap, liquida: false };
  }

  // ---------- Navegación ----------
  let tab = "inicio", mesVista = hoyISO().slice(0, 7), filtroPagos = "pendientes";
  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => {
    tab = b.dataset.tab;
    document.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("activo", x === b));
    pintar(); window.scrollTo(0, 0);
  }));
  $("#btnAgregar").addEventListener("click", () => editarMov(null));

  function pintar() {
    $("#titulo").textContent = D.ajustes.nombre ? "Cuentas de " + D.ajustes.nombre : "Cuentas de Casa";
    const v = $("#vista");
    if (tab === "inicio") v.innerHTML = vistaInicio();
    else if (tab === "pagos") v.innerHTML = vistaPagos();
    else if (tab === "deudas") v.innerHTML = vistaDeudas();
    else if (tab === "dinero") v.innerHTML = vistaDinero();
    else v.innerHTML = vistaAjustes();
    enlazar(v);
    pintarAvisos();
  }

  // ---------- Renglón de pago ----------
  function filaPlan(it) {
    const dd = deudaDeItem(it);
    const hoy = hoyISO();
    const venc = !it.hecho && !noAplica(it) && it.fecha < hoy;
    const cls = ["pago", it.hecho ? "hecho" : "", venc ? "vencido" : "", noAplica(it) ? "liquidada" : ""].join(" ");
    const que = it.deuda === "auto" ? (dd ? "Abono a " + dd.nombre : "Abono a Plata") : it.que;
    const etq = it.tipo === "ingreso" ? `<span class="etq ingreso">entra</span>` : it.tipo === "abono" ? `<span class="etq abono">abono</span>`
      : it.tipo === "gasto" ? `<span class="etq gasto">gasto</span>` : "";
    let sub = fLarga(it.fecha);
    if (venc) sub = "Vencido · " + sub;
    if (it.hecho && it.real != null && r2(it.real) !== r2(it.monto)) sub += " · fue " + pesos(it.real);
    if (noAplica(it)) sub += " · ya no aplica (deuda liquidada)";
    const monto = it.tipo === "abono" && !it.hecho ? "≈ " + pesos(it.monto) : pesos(it.hecho && it.real != null ? it.real : it.monto);
    return `<div class="${cls}" data-plan="${it.id}">
      <button class="chk" data-chk="${it.id}" aria-label="${it.hecho ? "Desmarcar" : "Marcar como hecho"}">${it.hecho ? "✓" : ""}</button>
      <span class="que" data-ver="${it.id}"><b>${esc(que)}${etq}</b><small class="f">${esc(sub)}</small></span>
      <span class="monto ${it.tipo === "ingreso" ? "ingreso" : ""}">${it.tipo === "ingreso" ? "+" : ""}${monto}</span></div>`;
  }

  // ---------- Inicio ----------
  function vistaInicio() {
    const disp = disponible();
    const pa = puedeAbonar();
    const tot = totalDeuda(), ini = totalInicial();
    const pct = ini > 0 ? Math.min(100, Math.max(0, (1 - tot / ini) * 100)) : 0;
    let h = `<div class="resumen">
      <div class="cifra grande"><small>Dinero disponible hoy</small><b class="${disp < 0 ? "neg" : ""}">${pesos(disp)}</b>
        <div class="medios"><span>💵 Efectivo <b>${pesos(dineroEn("efectivo"))}</b></span><span>💳 Tarjeta <b>${pesos(dineroEn("tarjeta"))}</b></span></div>
        <button class="btn sec chico" data-acc="pasar">↔ Pasar dinero (cajero o depósito)</button></div>
      <div class="cifra"><small>Apartar para pagos antes de la quincena</small><b>${pesos(pa.ap)}</b></div>
      <div class="cifra"><small>Deuda total (aprox.)</small><b>${pesos(tot)}</b></div>
    </div>`;
    if (pa.dest && pa.liquida) {
      h += `<div class="abonar" style="margin-top:12px"><small>¡Ya alcanza para liquidar ${esc(pa.dest.nombre)}!</small>
        <b class="grande">${pesos(pa.monto)}</b>
        <div class="ayuda">Es lo que calcula la app. Pidan en Plata la cantidad exacta para liquidarlo hoy. Lo que sobre después se abona al siguiente préstamo.</div>
        <button class="btn" data-acc="abonar">Anotar pago para liquidar ${esc(pa.dest.nombre)}</button></div>`;
    } else if (pa.dest && pa.monto >= 1) {
      h += `<div class="abonar" style="margin-top:12px"><small>Después de apartar los pagos, sobran</small>
        <b class="grande">${pesos(pa.monto)}</b>
        <div class="ayuda">Según el plan, eso se abona a <b>${esc(pa.dest.nombre)}</b> (a capital, reduciendo plazo). Lo mejor es hacerlo a fin de mes.</div>
        <button class="btn" data-acc="abonar">Anotar abono a ${esc(pa.dest.nombre)}</button></div>`;
    } else if (disp < pa.ap - 0.5) {
      h += `<div class="aviso" style="padding:0;margin:12px 0"><div class="alerta"><span>⚠️ Faltan ${pesos(pa.ap - disp)} para cubrir los pagos antes de la siguiente quincena.</span></div></div>`;
    }
    h += `<div class="card" style="margin-top:12px"><h2>Avance para salir de deudas</h2>
      <div class="barra-fila"><div class="arriba"><span>Pagado ${pct.toFixed(0)}%</span><span>faltan ${pesos(tot)}</span></div>
      <div class="barra"><i style="width:${pct}%"></i></div></div>
      <button class="btn sec" data-ir="deudas">Ver cada deuda</button></div>`;
    // Lo que sigue
    const hoy = hoyISO();
    const vencidos = D.plan.filter((it) => pendiente(it) && it.fecha < hoy).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const prox = D.plan.filter((it) => pendiente(it) && it.fecha >= hoy).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const limite = prox.length ? prox[0].fecha : hoy;
    const lim15 = aISO(new Date(deISO(limite).getTime() + 15 * 864e5));
    const siguientes = prox.filter((it) => it.fecha <= lim15).slice(0, 12);
    if (vencidos.length) h += `<div class="card"><h2>⚠️ Pendientes de días pasados</h2><p class="ayuda">Si ya se hicieron, toca el círculo para marcarlos.</p>${vencidos.map(filaPlan).join("")}</div>`;
    h += `<div class="card"><h2>Lo que sigue</h2>${siguientes.length ? siguientes.map(filaPlan).join("") : `<div class="vacio">No hay nada pendiente.</div>`}
      <button class="btn sec" data-ir="pagos">Ver todo el calendario</button></div>`;
    return h;
  }

  // ---------- Pagos (calendario) ----------
  function vistaPagos() {
    const lista = D.plan.filter((it) => mesDe(it.fecha) === mesVista);
    const ver = filtroPagos === "pendientes" ? lista.filter(pendiente) : lista;
    const sale = lista.filter((it) => it.tipo !== "ingreso" && !noAplica(it));
    const entra = lista.filter((it) => it.tipo === "ingreso");
    const sum = (l) => l.reduce((a, it) => a + (it.hecho && it.real != null ? it.real : it.monto), 0);
    const hechos = sale.filter((it) => it.hecho);
    let h = `<div class="periodo">
      <button class="flecha" data-acc="mesPrev" aria-label="Mes anterior">‹</button>
      <strong style="text-transform:capitalize">${nombreMes(mesVista)}</strong>
      <button class="flecha" data-acc="mesNext" aria-label="Mes siguiente">›</button></div>
    <div class="card"><div class="fila-dato"><span>Entra (plan)</span><span>${pesos(sum(entra))}</span></div>
      <div class="fila-dato"><span>Sale (pagos, gastos y abonos)</span><span>${pesos(sum(sale))}</span></div>
      <div class="fila-dato"><span>Ya hecho</span><span>${hechos.length} de ${sale.length}</span></div>
      <p class="ayuda" style="margin:6px 0 0">Las propinas no vienen en el plan: anótalas con + cuando lleguen.</p></div>
    <div class="seg filtro" id="fPagos"><button data-v="pendientes" class="${filtroPagos === "pendientes" ? "on" : ""}">Pendientes</button>
      <button data-v="todos" class="${filtroPagos === "todos" ? "on" : ""}">Todo el mes</button></div>
    <div class="card">${ver.length ? ver.sort((a, b) => a.fecha.localeCompare(b.fecha)).map(filaPlan).join("") : `<div class="vacio">${lista.length ? "Todo lo de este mes ya está hecho ✓" : "No hay nada planeado este mes."}</div>`}</div>`;
    return h;
  }

  // ---------- Deudas ----------
  function vistaDeudas() {
    const tot = totalDeuda();
    let h = `<div class="card"><div class="fila-dato"><span>Deuda total hoy (aprox.)</span><span>${pesos(tot)}</span></div>
      <div class="fila-dato"><span>Al empezar</span><span>${pesos(totalInicial())}</span></div>
      <p class="ayuda" style="margin:6px 0 0">En los préstamos de Plata es lo que costaría liquidarlos hoy (aprox.). Para el dato exacto, toca la deuda y escribe lo que dice la app de Plata.</p></div>`;
    D.deudas.slice().sort((a, b) => a.orden - b.orden).forEach((dd) => {
      const s = saldo(dd), pct = dd.inicial > 0 ? Math.min(100, Math.max(0, (1 - s / dd.inicial) * 100)) : 0;
      const prox = D.plan.filter((it) => pendiente(it) && it.deuda === dd.id).sort((a, b) => a.fecha.localeCompare(b.fecha))[0];
      const ult = D.plan.filter((it) => it.deuda === dd.id && it.tipo === "pago").map((it) => it.fecha).sort().pop();
      h += `<div class="card deuda ${s < 0.5 ? "cerrada" : ""}" data-deuda="${dd.id}" style="cursor:pointer">
        <h3>${esc(dd.nombre)}<span>${s < 0.5 ? "¡Liquidada! ✓" : pesos(s)}</span></h3>
        <div class="barra"><i style="width:${pct}%"></i></div>
        <p class="ayuda">${s < 0.5 ? "" : prox ? "Siguiente: " + pesos(prox.monto) + " el " + fCorta(prox.fecha) : "Sin pagos en el plan"}${dd.tipo === "interes" && s >= 0.5 ? " · saldo aproximado" : ""}${s >= 0.5 && ult && dd.tipo !== "interes" ? " · termina " + nombreMes(mesDe(ult)) : ""}</p></div>`;
    });
    return h;
  }
  function verDeuda(dd) {
    const s = saldo(dd);
    const pagos = D.movs.filter((m) => m.deuda === dd.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
    const reales = D.saldosReales.filter((x) => x.deuda === dd.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
    const prox = D.plan.filter((it) => pendiente(it) && it.deuda === dd.id).sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(0, 4);
    abrir(`<h2>${esc(dd.nombre)}</h2>
      <p class="ayuda">${esc(dd.detalle || "")}</p>
      <div class="fila-dato"><span>Falta${dd.tipo === "interes" ? " (aprox.)" : ""}</span><span>${pesos(s)}</span></div>
      <div class="fila-dato"><span>Al empezar</span><span>${pesos(dd.inicial)}</span></div>
      <div class="fila-dato"><span>Pagado desde que se usa la app</span><span>${pesos(pagos.reduce((a, m) => a + m.monto, 0))}</span></div>
      ${prox.length ? `<h2 style="margin-top:14px;font-size:1rem">Próximos</h2>` + prox.map((it) => `<div class="fila-dato"><span>${fCorta(it.fecha)} · ${esc(it.que)}</span><span>${pesos(it.monto)}</span></div>`).join("") : ""}
      ${pagos.length ? `<h2 style="margin-top:14px;font-size:1rem">Pagos hechos</h2>` + pagos.map((m) => `<div class="fila-dato"><span>${fCorta(m.fecha)} · ${esc(m.nota || m.cat || "Pago")}</span><span>${pesos(m.monto)}</span></div>`).join("") : ""}
      ${reales.length ? `<p class="ayuda">Último saldo real capturado: ${pesos(reales[0].saldo)} el ${fCorta(reales[0].fecha)}.</p>` : ""}
      <button class="btn" id="dPagar">Anotar un pago o abono</button>
      <button class="btn sec" id="dReal">Escribir el saldo real (lo que dice el banco)</button>
      <button class="btn sec" id="dCerrar">Cerrar</button>`);
    $("#dPagar").addEventListener("click", () => { dlg.close(); editarMov(null, { tipo: "pago", deuda: dd.id }); });
    $("#dReal").addEventListener("click", () => saldoReal(dd));
    $("#dCerrar").addEventListener("click", () => dlg.close());
  }
  function saldoReal(dd) {
    abrir(`<h2>Saldo real de ${esc(dd.nombre)}</h2>
      <p class="ayuda">Escribe cuánto dice la app o el estado de cuenta que falta para liquidarla hoy. Desde aquí la app cuenta con ese dato.</p>
      <label class="campo">Saldo</label><input type="number" inputmode="decimal" id="srMonto" class="montoGrande" placeholder="$0">
      <label class="campo">Fecha</label><input type="date" id="srFecha" value="${hoyISO()}">
      <p id="srError" class="nota-barra rojo"></p>
      <button class="btn" id="srOk">Guardar</button><button class="btn sec" id="srNo">Cancelar</button>`);
    $("#srOk").addEventListener("click", () => {
      const v = $("#srMonto").value;
      if (v === "" || num(v) < 0) { $("#srError").textContent = "Escribe el saldo (puede ser 0)."; return; }
      D.saldosReales.push({ id: id(), deuda: dd.id, fecha: $("#srFecha").value || hoyISO(), saldo: num(v), creado: new Date().toISOString() });
      guardar(); dlg.close(); pintar(); avisoRapido("Saldo guardado ✓");
    });
    $("#srNo").addEventListener("click", () => dlg.close());
  }

  // ---------- Dinero (movimientos) ----------
  function vistaDinero() {
    const lista = D.movs.filter((m) => mesDe(m.fecha) === mesVista).sort((a, b) => (b.fecha + b.creado).localeCompare(a.fecha + a.creado));
    const s = (t) => lista.filter((m) => m.tipo === t).reduce((a, m) => a + m.monto, 0);
    const porCat = {};
    lista.filter((m) => m.tipo === "gasto").forEach((m) => { porCat[m.cat || "Otro gasto"] = (porCat[m.cat || "Otro gasto"] || 0) + m.monto; });
    const cats = Object.entries(porCat).sort((a, b) => b[1] - a[1]);
    let h = `<div class="periodo">
      <button class="flecha" data-acc="mesPrev" aria-label="Mes anterior">‹</button>
      <strong style="text-transform:capitalize">${nombreMes(mesVista)}</strong>
      <button class="flecha" data-acc="mesNext" aria-label="Mes siguiente">›</button></div>
    <div class="card"><div class="fila-dato"><span>Entró</span><span>${pesos(s("ingreso"))}</span></div>
      <div class="fila-dato"><span>Gastos</span><span>${pesos(s("gasto"))}</span></div>
      <div class="fila-dato"><span>Pagos a deudas</span><span>${pesos(s("pago"))}</span></div>
      <div class="fila-dato"><span>Dinero disponible hoy</span><span>${pesos(disponible())}</span></div>
      <div class="fila-dato sub"><span>💵 En efectivo</span><span>${pesos(dineroEn("efectivo"))}</span></div>
      <div class="fila-dato sub"><span>💳 En tarjeta</span><span>${pesos(dineroEn("tarjeta"))}</span></div>
      <button class="btn sec chico" data-acc="pasar">↔ Pasar dinero (cajero o depósito)</button></div>
    ${cats.length ? `<div class="card"><h2>Gastos por tipo</h2>${cats.map(([c, v]) => `<div class="fila-dato"><span>${esc(c)}</span><span>${pesos(v)}</span></div>`).join("")}</div>` : ""}`;
    if (!lista.length) return h + `<div class="vacio">Sin movimientos este mes.<br>Toca <b>+</b> para anotar, o marca los pagos en <b>Pagos</b>.</div>`;
    let dia = "";
    h += `<div class="card">`;
    lista.forEach((m) => {
      if (m.fecha !== dia) { if (dia) h += `</ul>`; dia = m.fecha; h += `<div class="dia">${fLarga(m.fecha)}</div><ul class="lista">`; }
      if (m.tipo === "traspaso") {
        const t = m.desde === "tarjeta" ? "Retiro del cajero" : "Depósito a la tarjeta";
        h += `<li data-mov="${m.id}"><span class="que"><b>↔ ${esc(m.nota || t)}</b><small>${m.desde === "tarjeta" ? "💳 → 💵" : "💵 → 💳"}${m.nota ? " · " + esc(t) : ""}</small></span>
          <span class="monto neutro">${pesos(m.monto)}</span></li>`;
        return;
      }
      const dd = m.deuda ? deuda(m.deuda) : null;
      const t = m.nota || (dd ? "Pago a " + dd.nombre : m.cat);
      const sub = [medioDe(m) === "tarjeta" ? "💳" : "💵", dd && m.nota ? dd.nombre : m.cat && m.nota ? m.cat : "", m.planId ? "del plan" : ""].filter(Boolean).join(" · ");
      h += `<li data-mov="${m.id}"><span class="que"><b>${esc(t)}</b><small>${esc(sub)}</small></span>
        <span class="monto ${m.tipo === "ingreso" ? "ingreso" : ""}">${m.tipo === "ingreso" ? "+" : "−"}${pesos(m.monto)}</span></li>`;
    });
    return h + `</ul></div>`;
  }

  // ---------- Ajustes ----------
  function vistaAjustes() {
    const resp = D.ultimoRespaldo ? new Date(D.ultimoRespaldo).toLocaleDateString("es-MX", { day: "numeric", month: "long" }) : "nunca";
    return `<div class="card"><h2>Datos</h2>
      <label class="campo">Nombre (aparece arriba)</label><input type="text" id="aNombre" value="${esc(D.ajustes.nombre)}" placeholder="Ej. Cipriano y mamá">
      <h2 style="margin-top:14px">¿Cuánto tienen hoy?</h2>
      <label class="campo">💵 En efectivo</label><input type="number" inputmode="decimal" id="aEfe" value="${dineroEn("efectivo")}">
      <label class="campo">💳 En tarjeta</label><input type="number" inputmode="decimal" id="aTar" value="${dineroEn("tarjeta")}">
      <p class="ayuda">Si no cuadra con lo que tienen de verdad (en la mano y en la app del banco), escriban aquí la cantidad real. Lo ya anotado no se borra.</p></div>
    <div class="card"><h2>Respaldo</h2>
      <p class="ayuda">Los datos viven <b>solo en este teléfono</b>. Si se pierde o se borra la app, se pierden. Guarda un respaldo cada semana (mándatelo por WhatsApp o guárdalo en Archivos).<br>Último respaldo: <b>${resp}</b>.</p>
      <button class="btn" data-acc="respaldar">Guardar respaldo</button>
      <button class="btn sec" data-acc="restaurar">Cargar un respaldo o el plan</button>
      <input type="file" id="archivoResp" accept="application/json,.json" hidden></div>
    <div class="card"><h2>App</h2>
      <button class="btn sec" data-acc="instalar">Cómo instalarla en el teléfono</button>
      <button class="btn sec" data-acc="comentar">Mandar un comentario</button>
      <button class="btn peligro" data-acc="borrartodo">Borrar todo de este teléfono</button></div>
    <p class="version">Cuentas de Casa · versión ${esc(CFG.version)} · piloto</p>`;
  }

  // ---------- Eventos ----------
  function enlazar(v) {
    v.querySelectorAll("[data-ir]").forEach((b) => b.addEventListener("click", () => $(`.tabs [data-tab="${b.dataset.ir}"]`).click()));
    v.querySelectorAll("[data-acc]").forEach((b) => b.addEventListener("click", () => accion(b.dataset.acc)));
    v.querySelectorAll("[data-chk]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); marcar(D.plan.find((x) => x.id === b.dataset.chk)); }));
    v.querySelectorAll("[data-ver]").forEach((b) => b.addEventListener("click", () => verItem(D.plan.find((x) => x.id === b.dataset.ver))));
    v.querySelectorAll("[data-deuda]").forEach((b) => b.addEventListener("click", () => verDeuda(deuda(b.dataset.deuda))));
    v.querySelectorAll("[data-mov]").forEach((li) => li.addEventListener("click", () => {
      const m = D.movs.find((x) => x.id === li.dataset.mov); if (m && m.tipo === "traspaso") pasarDinero(m); else editarMov(m);
    }));
    v.querySelectorAll("#fPagos button").forEach((b) => b.addEventListener("click", () => { filtroPagos = b.dataset.v; pintar(); }));
    const nom = $("#aNombre", v);
    if (nom) nom.addEventListener("change", () => { D.ajustes.nombre = nom.value.trim(); guardar(); pintar(); });
    [["#aEfe", "efectivo"], ["#aTar", "tarjeta"]].forEach(([sel, medio]) => {
      const inp = $(sel, v);
      if (inp) inp.addEventListener("change", () => { cuadrar(medio, num(inp.value)); guardar(); avisoRapido("Guardado ✓"); });
    });
    const arch = $("#archivoResp", v);
    if (arch) arch.addEventListener("change", () => arch.files[0] && restaurar(arch.files[0]));
  }
  // Ajusta el dinero inicial para que hoy dé la cantidad real, sin tocar lo anotado.
  function cuadrar(medio, real) {
    const k = medio === "tarjeta" ? "tarjetaInicial" : "dineroInicial";
    D.ajustes[k] = r2((D.ajustes[k] || 0) + real - dineroEn(medio));
    D.ajustes.mediosCuadrados = true;
  }
  function accion(a) {
    if (a === "mesPrev") { mesVista = sumarMes(mesVista, -1); pintar(); }
    else if (a === "mesNext") { mesVista = sumarMes(mesVista, 1); pintar(); }
    else if (a === "abonar") {
      const pa = puedeAbonar();
      const it = D.plan.filter((x) => x.tipo === "abono" && pendiente(x) && mesDe(x.fecha) === hoyISO().slice(0, 7))[0];
      if (it) marcar(it, pa.monto); else editarMov(null, { tipo: "pago", deuda: pa.dest.id, monto: pa.monto, nota: "Abono a capital" });
    }
    else if (a === "pasar") pasarDinero(null);
    else if (a === "cuadrarMedios") cuadrarMedios();
    else if (a === "respaldar") respaldar();
    else if (a === "restaurar") $("#archivoResp").click();
    else if (a === "comentar") comentar();
    else if (a === "instalar") ayudaInstalar(true);
    else if (a === "borrartodo") {
      if (confirm("¿Seguro? Se borra todo lo de este teléfono y no se puede deshacer. Primero guarda un respaldo.")) {
        localStorage.removeItem(CLAVE); D = nuevo(); D.vistoBienvenida = true; guardar(); $('.tabs [data-tab="inicio"]').click();
      }
    }
  }

  // ---------- Marcar un renglón del plan ----------
  const dlg = $("#dlg");
  function abrir(html) { dlg.innerHTML = `<div class="dlg-cuerpo">${html}</div>`; if (!dlg.open) dlg.showModal(); }
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });

  function verItem(it) {
    if (!it) return;
    const dd = deudaDeItem(it);
    abrir(`<h2>${esc(it.deuda === "auto" ? (dd ? "Abono a " + dd.nombre : "Abono a Plata") : it.que)}</h2>
      <div class="fila-dato"><span>Fecha</span><span>${fLarga(it.fecha)}</span></div>
      <div class="fila-dato"><span>${it.tipo === "abono" ? "Monto estimado" : "Monto"}</span><span>${pesos(it.monto)}</span></div>
      ${it.hecho ? `<div class="fila-dato"><span>Se hizo</span><span>${pesos(it.real != null ? it.real : it.monto)}</span></div>` : ""}
      ${it.nota ? `<p class="ayuda">${esc(it.nota)}</p>` : ""}
      ${noAplica(it) ? `<p class="ayuda">Esta deuda ya está liquidada, así que este pago ya no hace falta.</p>` : ""}
      <button class="btn" id="vMarcar">${it.hecho ? "Desmarcar" : it.tipo === "ingreso" ? "Ya llegó" : "Ya se pagó"}</button>
      <button class="btn sec" id="vCerrar">Cerrar</button>`);
    $("#vMarcar").addEventListener("click", () => { dlg.close(); marcar(it); });
    $("#vCerrar").addEventListener("click", () => dlg.close());
  }

  function marcar(it, sugerido) {
    if (!it) return;
    if (it.hecho) {
      if (!confirm("¿Desmarcar? Se borra el movimiento que se anotó.")) return;
      D.movs = D.movs.filter((m) => m.planId !== it.id);
      D.saldosReales = D.saldosReales.filter((s) => s.planId !== it.id);
      it.hecho = false; delete it.real; delete it.deudaReal; guardar(); pintar(); return;
    }
    const dd = deudaDeItem(it);
    let monto = it.monto;
    if (it.tipo === "abono") { const pa = puedeAbonar(); monto = sugerido != null ? sugerido : pa.monto > 0 ? pa.monto : it.monto; }
    const titulo = it.deuda === "auto" ? (dd ? "Abono a " + dd.nombre : "Abono") : it.que;
    let medio = it.medio || medioUsual(titulo);
    abrir(`<h2>${esc(titulo)}</h2>
      <p class="ayuda">${it.tipo === "ingreso" ? "¿Cuánto llegó?" : it.tipo === "abono" ? "¿Cuánto se abonó? Pide que se aplique a capital, reduciendo plazo." : "¿Cuánto se pagó?"}</p>
      <label class="campo">Monto</label><input type="number" inputmode="decimal" id="kMonto" class="montoGrande" value="${r2(monto)}">
      ${segMedio("kMedio", medio)}
      <label class="campo">Fecha</label><input type="date" id="kFecha" value="${hoyISO() < it.fecha ? it.fecha : hoyISO()}">
      ${dd && dd.tipo === "interes" ? `<label class="campo">¿Cuánto dice Plata que falta ahora? (opcional)</label>
        <input type="number" inputmode="decimal" id="kReal" placeholder="Ej. 3,460">` : ""}
      <p id="kError" class="nota-barra rojo"></p>
      <button class="btn" id="kOk">Guardar</button><button class="btn sec" id="kNo">Cancelar</button>`);
    enlazarSeg("kMedio", (v) => { medio = v; });
    $("#kOk").addEventListener("click", () => {
      const m = num($("#kMonto").value);
      if (!(m > 0)) { $("#kError").textContent = "Escribe un monto mayor a cero."; return; }
      const fecha = $("#kFecha").value || hoyISO();
      const creado = new Date().toISOString();
      const mov = { id: id(), planId: it.id, fecha, monto: m, creado,
        tipo: it.tipo === "ingreso" ? "ingreso" : it.tipo === "gasto" ? "gasto" : "pago",
        cat: it.cat || "", nota: titulo, medio };
      if (dd && it.tipo !== "gasto" && it.tipo !== "ingreso") mov.deuda = dd.id;
      if (it.capital != null) mov.capital = r2(it.capital + (m - it.monto)); // si pagó distinto, la diferencia es deuda
      D.movs.push(mov);
      const kr = $("#kReal");
      if (kr && kr.value !== "") D.saldosReales.push({ id: id(), deuda: dd.id, fecha, saldo: num(kr.value), creado: new Date(Date.now() + 1).toISOString(), planId: it.id });
      it.hecho = true; it.real = m; if (dd) it.deudaReal = dd.id;
      guardar(); dlg.close(); pintar();
      avisoRapido(it.tipo === "ingreso" ? "Anotado ✓" : "Pagado ✓");
      if (dd && saldo(dd) < 0.5) setTimeout(() => avisoRapido("🎉 ¡" + dd.nombre + " quedó liquidada!"), 600);
    });
    $("#kNo").addEventListener("click", () => dlg.close());
  }

  // ---------- Anotar movimiento suelto ----------
  function editarMov(m, pre) {
    const ed = m ? Object.assign({}, m) : Object.assign({ tipo: "gasto", monto: "", cat: "", nota: "", fecha: hoyISO(), deuda: "", medio: "efectivo" }, pre || {});
    ed.medio = medioDe(ed);
    function html() {
      const cats = ed.tipo === "gasto" ? CAT_GASTO : ed.tipo === "ingreso" ? CAT_INGRESO : [];
      const deudas = D.deudas.filter((dd) => !liquidada(dd) || dd.id === ed.deuda).sort((a, b) => a.orden - b.orden);
      return `<h2>${m ? "Cambiar movimiento" : "Anotar"}</h2>
      ${m && m.planId ? `<p class="ayuda">Viene de un pago del calendario. Para quitarlo, desmárcalo en Pagos.</p>` : ""}
      <div class="seg" id="mTipo" style="margin-top:10px">
        <button data-v="gasto" class="${ed.tipo === "gasto" ? "on" : ""}">Gasto</button>
        <button data-v="ingreso" class="${ed.tipo === "ingreso" ? "on" : ""}">Entró</button>
        <button data-v="pago" class="${ed.tipo === "pago" ? "on" : ""}">Pago a deuda</button></div>
      <label class="campo">Monto</label>
      <input type="number" inputmode="decimal" id="mMonto" class="montoGrande" placeholder="$0" value="${ed.monto}">
      ${ed.tipo === "pago" ? `<label class="campo">¿A qué deuda?</label>
        <div class="chips" id="mDeuda">${deudas.map((dd) => `<button class="chip ${ed.deuda === dd.id ? "on" : ""}" data-v="${dd.id}">${esc(dd.nombre)}</button>`).join("")}</div>`
        : `<label class="campo">¿De qué?</label>
        <div class="chips" id="mCat">${cats.map((c) => `<button class="chip ${ed.cat === c ? "on" : ""}" data-v="${esc(c)}">${esc(c)}</button>`).join("")}</div>`}
      ${segMedio("mMedio", ed.medio)}
      <label class="campo">Nota (opcional)</label>
      <input type="text" id="mNota" placeholder="${ed.tipo === "pago" ? "Ej. abono extra" : "Ej. propinas de la semana"}" value="${esc(ed.nota)}" maxlength="80">
      <label class="campo">Fecha</label><input type="date" id="mFecha" value="${ed.fecha}">
      <p id="mError" class="nota-barra rojo"></p>
      <button class="btn" id="mGuardar">Guardar</button>
      ${m && !m.planId ? `<button class="btn peligro" id="mBorrar">Borrar</button>` : ""}
      <button class="btn sec" id="mCancelar">Cancelar</button>`;
    }
    function leer() { ed.monto = $("#mMonto").value; ed.nota = $("#mNota").value; ed.fecha = $("#mFecha").value || hoyISO(); }
    function montar() {
      abrir(html());
      dlg.querySelectorAll("#mTipo button").forEach((b) => b.addEventListener("click", () => {
        if (m && m.planId) return;
        leer(); if (ed.tipo !== b.dataset.v) { ed.tipo = b.dataset.v; ed.cat = ""; ed.deuda = ""; } montar();
      }));
      enlazarSeg("mMedio", (v) => { ed.medio = v; });
      dlg.querySelectorAll("#mCat .chip, #mDeuda .chip").forEach((b) => b.addEventListener("click", () => {
        if (ed.tipo === "pago") ed.deuda = b.dataset.v; else ed.cat = b.dataset.v;
        b.parentNode.querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === b));
      }));
      $("#mGuardar").addEventListener("click", () => {
        leer();
        const monto = num(ed.monto);
        if (!(monto > 0)) { $("#mError").textContent = "Escribe un monto mayor a cero."; return; }
        if (ed.tipo === "pago" && !ed.deuda) { $("#mError").textContent = "Elige la deuda."; return; }
        if (ed.tipo !== "pago" && !ed.cat) { $("#mError").textContent = "Elige de qué es."; return; }
        const reg = Object.assign({}, m || {}, { id: m ? m.id : id(), tipo: ed.tipo, monto, cat: ed.tipo === "pago" ? "" : ed.cat,
          nota: ed.nota.trim(), fecha: ed.fecha, medio: ed.medio, creado: m ? m.creado : new Date().toISOString() });
        if (ed.tipo === "pago") reg.deuda = ed.deuda; else delete reg.deuda;
        if (m && m.capital != null) reg.capital = r2(m.capital + (monto - m.monto));
        if (m) {
          D.movs[D.movs.findIndex((x) => x.id === m.id)] = reg;
          if (m.planId) { const it = D.plan.find((x) => x.id === m.planId); if (it) it.real = monto; }
        } else D.movs.push(reg);
        guardar(); dlg.close(); pintar();
        if (!m) avisoRapido("Anotado ✓");
      });
      const bor = $("#mBorrar");
      if (bor) bor.addEventListener("click", () => {
        if (!confirm("¿Borrar este movimiento?")) return;
        D.movs = D.movs.filter((x) => x.id !== m.id); guardar(); dlg.close(); pintar();
      });
      $("#mCancelar").addEventListener("click", () => dlg.close());
    }
    montar();
  }

  // ---------- Pasar dinero entre efectivo y tarjeta ----------
  function pasarDinero(m) {
    let desde = m ? m.desde : "tarjeta";
    function pinta() {
      abrir(`<h2>${m ? "Cambiar" : "Pasar dinero"}</h2>
        <p class="ayuda">No es gasto: solo cambia dónde está el dinero.</p>
        <div class="seg" id="pDesde" style="margin-top:10px">
          <button data-v="tarjeta" class="${desde === "tarjeta" ? "on" : ""}">💳 → 💵 Retiro</button>
          <button data-v="efectivo" class="${desde === "efectivo" ? "on" : ""}">💵 → 💳 Depósito</button></div>
        <p class="ayuda">${desde === "tarjeta" ? "Sacaron efectivo del cajero o de la tarjeta." : "Depositaron efectivo a la tarjeta."}</p>
        <label class="campo">Monto</label><input type="number" inputmode="decimal" id="pMonto" class="montoGrande" placeholder="$0" value="${m ? m.monto : ""}">
        <label class="campo">Nota (opcional)</label><input type="text" id="pNota" maxlength="80" value="${esc(m ? m.nota : "")}">
        <label class="campo">Fecha</label><input type="date" id="pFecha" value="${m ? m.fecha : hoyISO()}">
        <p id="pError" class="nota-barra rojo"></p>
        <button class="btn" id="pOk">Guardar</button>
        ${m ? `<button class="btn peligro" id="pBorrar">Borrar</button>` : ""}
        <button class="btn sec" id="pNo">Cancelar</button>`);
      dlg.querySelectorAll("#pDesde button").forEach((b) => b.addEventListener("click", () => {
        const mo = $("#pMonto").value, no = $("#pNota").value, fe = $("#pFecha").value;
        desde = b.dataset.v; pinta(); $("#pMonto").value = mo; $("#pNota").value = no; $("#pFecha").value = fe;
      }));
      $("#pOk").addEventListener("click", () => {
        const monto = num($("#pMonto").value);
        if (!(monto > 0)) { $("#pError").textContent = "Escribe un monto mayor a cero."; return; }
        const reg = { id: m ? m.id : id(), tipo: "traspaso", desde, monto, nota: $("#pNota").value.trim(),
          fecha: $("#pFecha").value || hoyISO(), creado: m ? m.creado : new Date().toISOString() };
        if (m) D.movs[D.movs.findIndex((x) => x.id === m.id)] = reg; else D.movs.push(reg);
        guardar(); dlg.close(); pintar(); avisoRapido("Anotado ✓");
      });
      const bor = $("#pBorrar");
      if (bor) bor.addEventListener("click", () => { if (!confirm("¿Borrar?")) return; D.movs = D.movs.filter((x) => x.id !== m.id); guardar(); dlg.close(); pintar(); });
      $("#pNo").addEventListener("click", () => dlg.close());
    }
    pinta();
  }
  // Una sola vez, tras la actualización: decir cuánto hay en cada lado.
  function cuadrarMedios() {
    abrir(`<h2>Efectivo y tarjeta</h2>
      <p>Ahora la app lleva por separado el dinero en efectivo y el de la tarjeta.</p>
      <p class="ayuda">Escriban cuánto tienen hoy en cada lado. Lo que ya anotaron no se borra.</p>
      <label class="campo">💵 En efectivo</label><input type="number" inputmode="decimal" id="cEfe" value="${dineroEn("efectivo")}">
      <label class="campo">💳 En tarjeta</label><input type="number" inputmode="decimal" id="cTar" value="${dineroEn("tarjeta")}">
      <button class="btn" id="cOk">Guardar</button><button class="btn sec" id="cNo">Después</button>`);
    $("#cOk").addEventListener("click", () => {
      cuadrar("efectivo", num($("#cEfe").value)); cuadrar("tarjeta", num($("#cTar").value));
      guardar(); dlg.close(); pintar(); avisoRapido("Guardado ✓");
    });
    $("#cNo").addEventListener("click", () => { cerrados.medios = true; dlg.close(); pintarAvisos(); });
  }

  // ---------- Respaldo ----------
  async function respaldar() {
    const nombre = "respaldo-cuentas-casa-" + hoyISO() + ".json";
    const blob = new Blob([JSON.stringify(D, null, 1)], { type: "application/json" });
    const file = new File([blob], nombre, { type: "application/json" });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: "Respaldo Cuentas de Casa" });
      else {
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nombre;
        document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      }
      D.ultimoRespaldo = new Date().toISOString(); guardar(); pintar(); avisoRapido("Respaldo listo ✓");
    } catch (e) { if (e && e.name !== "AbortError") alert("No se pudo guardar el respaldo: " + e.message); }
  }
  function restaurar(f) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(r.result);
        if (!valido(d)) throw new Error("no es un archivo de Cuentas de Casa");
        if (!confirm(`Este archivo tiene ${d.deudas.length} deudas, ${d.plan.length} pagos en el calendario y ${d.movs.length} movimientos. Va a reemplazar lo que hay ahora en este teléfono. ¿Continuar?`)) return;
        D = completar(Object.assign(nuevo(), d)); D.vistoBienvenida = true; guardar(); pintar(); avisoRapido("Listo, datos cargados ✓");
      } catch (e) { alert("Ese archivo no sirve: " + e.message); }
    };
    r.readAsText(f);
  }

  // ---------- Comentarios ----------
  function comentar() {
    abrir(`<h2>Mandar un comentario</h2>
      <p class="ayuda">Cuéntale a Luis qué no se entiende, qué falla o qué te gustaría.</p>
      <textarea id="cTexto" placeholder="Escribe aquí"></textarea>
      <button class="btn" id="cEnviar">Enviar por WhatsApp</button><button class="btn sec" id="cNo">Cancelar</button>`);
    $("#cEnviar").addEventListener("click", () => {
      const t = "Comentario sobre Cuentas de Casa (v" + CFG.version + "):\n" + $("#cTexto").value;
      const n = CFG.whatsappComentarios || "";
      window.open("https://wa.me/" + n + "?text=" + encodeURIComponent(t), "_blank"); dlg.close();
    });
    $("#cNo").addEventListener("click", () => dlg.close());
  }

  // ---------- Instalar ----------
  const esIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const esInstalada = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  let promptInstalar = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); promptInstalar = e; pintarAvisos(); });
  window.addEventListener("appinstalled", () => { promptInstalar = null; pintarAvisos(); });
  function ayudaInstalar(forzar) {
    if (promptInstalar) { promptInstalar.prompt(); promptInstalar.userChoice.finally(() => { promptInstalar = null; pintarAvisos(); }); return; }
    const ios = `<p><b>En iPhone (Safari):</b></p><ol class="pasos"><li>Abre esta página en <b>Safari</b> (no dentro de WhatsApp).</li>
      <li>Toca <b>Compartir</b> (el cuadrito con flecha ⬆️).</li><li>Toca <b>"Agregar a inicio"</b> y luego <b>Agregar</b>.</li></ol>`;
    const andr = `<p><b>En Android (Chrome):</b></p><ol class="pasos"><li>Abre esta página en <b>Chrome</b>.</li>
      <li>Toca los <b>tres puntitos ⋮</b>.</li><li>Toca <b>"Instalar app"</b> o <b>"Agregar a pantalla principal"</b>.</li></ol>`;
    abrir(`<h2>Instalar Cuentas de Casa</h2><p class="ayuda">Queda como una app más y funciona sin internet.</p>
      ${esInstalada() ? `<p>✅ Ya está instalada.</p>` : ""}${esIOS ? ios + andr : andr + ios}
      <button class="btn" id="iOk">Entendido</button>`);
    $("#iOk").addEventListener("click", () => dlg.close());
  }

  // ---------- Avisos ----------
  let hayActualizacion = null; const cerrados = {};
  function avisoRapido(t) {
    const a = $("#avisos"); const d = document.createElement("div"); d.className = "aviso";
    d.innerHTML = `<div class="info"><span>${esc(t)}</span></div>`; a.prepend(d); setTimeout(() => d.remove(), 2400);
  }
  function pintarAvisos() {
    const a = $("#avisos"); let h = "";
    if (hayActualizacion) h += `<div class="aviso"><div class="info"><span>🆕 Hay una versión nueva de la app.</span><button data-av="actualizar">Actualizar</button></div></div>`;
    if (!esInstalada() && !cerrados.instalar && tab === "inicio" && location.protocol !== "file:")
      h += `<div class="aviso"><div class="info"><span>📲 Instálala en la pantalla de inicio.</span><button data-av="instalar">Cómo</button><button class="cerrar" data-av="x-instalar" aria-label="Cerrar">✕</button></div></div>`;
    if (D.vistoBienvenida && D.movs.length && !D.ajustes.mediosCuadrados && !cerrados.medios)
      h += `<div class="aviso"><div class="info"><span>🆕 Ahora se separa efectivo y tarjeta. Digan cuánto tienen en cada lado.</span><button data-av="medios">Hacerlo</button></div></div>`;
    const dias = D.ultimoRespaldo ? (Date.now() - new Date(D.ultimoRespaldo)) / 864e5 : (Date.now() - new Date(D.creado)) / 864e5;
    if (D.movs.length >= 3 && dias > 7 && !cerrados.resp)
      h += `<div class="aviso"><div class="alerta"><span>💾 Llevan ${Math.floor(dias)} días sin respaldo.</span><button data-av="respaldar">Respaldar</button><button class="cerrar" data-av="x-resp" aria-label="Cerrar">✕</button></div></div>`;
    a.innerHTML = h;
    a.querySelectorAll("[data-av]").forEach((b) => b.addEventListener("click", () => {
      const v = b.dataset.av;
      if (v === "actualizar") hayActualizacion.postMessage("actualizar");
      else if (v === "instalar") ayudaInstalar(false);
      else if (v === "respaldar") respaldar();
      else if (v === "medios") cuadrarMedios();
      else if (v.startsWith("x-")) { cerrados[v.slice(2)] = true; pintarAvisos(); }
    }));
  }

  function bienvenida() {
    const conPlan = D.plan.length > 0;
    abrir(`<h2>👋 Bienvenidos a Cuentas de Casa</h2>
      <p>Aquí ven qué toca pagar, marcan lo que ya pagaron y ven cómo bajan las deudas.</p>
      <ol class="pasos">
        <li>En <b>Inicio</b> está lo que sigue y cuánto dinero hay.</li>
        <li>Cuando paguen algo o les llegue dinero, toquen el <b>círculo</b> para marcarlo.</li>
        <li>Lo que no esté en el calendario (propinas, gastos sueltos), anótenlo con <b>+</b>.</li>
        <li>A fin de mes, la app dice cuánto sobra para <b>abonar a Plata</b>.</li></ol>
      <p class="ayuda">🔒 Los datos se guardan <b>solo en este teléfono</b>. Guarden un respaldo cada semana (Ajustes → Respaldo).</p>
      ${conPlan ? `<label class="campo">¿Cuánto tienen hoy en efectivo?</label>
        <input type="number" inputmode="decimal" id="bDinero" value="${D.ajustes.dineroInicial}">
        <label class="campo">¿Y en tarjeta?</label>
        <input type="number" inputmode="decimal" id="bTarjeta" value="${D.ajustes.tarjetaInicial || 0}">
        <p class="ayuda">${esc(D.ajustes.notaInicial || "")}</p>` :
        `<p class="ayuda">Esta app empieza vacía. Si Luis les mandó el archivo del plan, cárguenlo en Ajustes → "Cargar un respaldo o el plan".</p>`}
      <button class="btn" id="bOk">Empezar</button>`);
    $("#bOk").addEventListener("click", () => {
      const b = $("#bDinero"); if (b) { D.ajustes.dineroInicial = num(b.value); D.ajustes.tarjetaInicial = num($("#bTarjeta").value); D.ajustes.fechaInicial = hoyISO(); D.ajustes.mediosCuadrados = true; }
      D.vistoBienvenida = true; guardar(); dlg.close(); pintar();
    });
  }

  // ---------- Service worker ----------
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
    let recargando = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (!recargando) { recargando = true; location.reload(); } });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  pintar();
  if (!D.vistoBienvenida) bienvenida();
})();
