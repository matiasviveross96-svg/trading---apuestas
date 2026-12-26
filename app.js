"use strict";
// La clave "publishable" es publica por diseño: los datos los protegen las reglas de la base (RLS).
const sb = supabase.createClient("https://lmqvpndbuakwimgcijmc.supabase.co", "sb_publishable_oyfR_ghnsI-Z2V-ErunvEA_N9k59dhd", {
  // Nombre propio, para no pisar la sesion de weep en el mismo navegador.
  auth: { storageKey: "mis-apuestas-sesion", detectSessionInUrl: false }
});
const BASE = 1000; // los ejemplos se explican con una apuesta de $1.000
const $ = i => document.getElementById(i);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt() + ";");
const num = s => { s = String(s).trim(); return parseFloat(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); };
const entero = s => parseInt(String(s).replace(/\D/g, ""), 10) || 0;
const money = n => (Math.round(n) < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("es-AR");
const pct = p => Math.round(p * 100) + "%";
const dec = (n, d = 2) => Number(n).toFixed(d).replace(".", ",");
const cerrada = r => r.resultado === "ganada" || r.resultado === "perdida";
const gan = r => r.resultado === "ganada" ? r.monto * (r.cuota - 1) : r.resultado === "perdida" ? -r.monto : 0;

let registro = [], borradas = [], propias = [], ver = "mias", fil = "todas", cuantasApp = 12, exacta = null, ajustes = { banca: 100000, limite_semanal: 10000 }, per = "todo", cuantas = 15, ocupado = false, leido = 0;
let uid = null, deshacer = null, timer, espera;

function say(t, undo) {
  clearTimeout(timer);
  $("msg").textContent = t;
  deshacer = undo || null;
  if (undo) { const b = document.createElement("button"); b.id = "undo"; b.textContent = "Deshacer"; $("msg").append(b); }
  timer = setTimeout(() => { $("msg").textContent = ""; deshacer = null; }, undo ? 9000 : 5000);
}
async function db(q, err) { const { data, error } = await q; if (error) { console.error(error); say(err); return null; } return data ?? []; }

/* ---------- sesion ---------- */
async function entrar(session) {
  const id = session?.user?.id || null;
  if (id === uid && id) return;
  uid = id;
  $("login").hidden = !!uid; $("app").hidden = !uid;
  if (!uid) { registro = []; borradas = []; propias = []; T.cargar([]); return; }
  ruta(); await cargar(); actualizar(false);
}
const AJ = "banca,limite_semanal,conectado,ultima,creditos";
async function cargar() {
  const [p, r, a, k] = await Promise.all([
    db(sb.from("apuestas_tablero").select("id,ext,deporte,liga,local,visita,empieza,nota,datos,tucan,actualizado").gte("empieza", new Date().toISOString()).order("empieza").limit(500), "No se pudieron leer los partidos."),
    db(sb.from("apuestas_registro").select("*").order("creada", { ascending: false }).limit(1000), "No se pudo leer tu registro."),
    db(sb.from("apuestas_ajustes").select(AJ), "No se pudieron leer tus ajustes."),
    db(sb.from("apuestas_combinadas").select("*").order("dia", { ascending: false }).order("estilo").limit(1000), "No se pudieron leer las combinadas de la app.")
  ]);
  leido = Date.now();
  if (r) { registro = r.filter(x => !x.borrada); borradas = r.filter(x => x.borrada); }
  if (a && a[0]) ajustes = a[0];
  if (k) { propias = k; T.fijar(k.filter(x => x.dia === hoyAR())); }
  // Lo que pagaba TucánWin hace más de 12 horas ya no sirve para decidir.
  if (p) T.cargar(p.map(x => ({ id: x.id, ext: x.ext, deporte: x.deporte, liga: x.liga, a: x.local, h: x.visita, t: x.empieza, nota: x.nota, datos: x.datos, tucan: Date.now() - new Date(x.tucan?.at || x.actualizado) < 432e5 ? x.tucan : {} })));
  $("a1").value = Math.round(ajustes.banca).toLocaleString("es-AR"); $("a2").value = Math.round(ajustes.limite_semanal).toLocaleString("es-AR");
  verConexion(); todo();
  if (p && k) await guardarPropuestas();
}
const hoyAR = () => new Date().toLocaleDateString("sv", { timeZone: "America/Argentina/Buenos_Aires" });
// Cada día se guardan hasta 15 que propone la app, las juegues o no, para ver después si acertó.
async function guardarPropuestas() {
  const dia = hoyAR(), u = ajustes.ultima && new Date(ajustes.ultima).toLocaleDateString("sv", { timeZone: "America/Argentina/Buenos_Aires" });
  if (u !== dia) return; // con datos de ayer no se propone nada
  const nuevas = T.propuestas().filter(x => !propias.some(y => y.dia === dia && y.estilo === x.estilo)).map(x => ({ user_id: uid, dia, ...x }));
  if (!nuevas.length) return;
  const d = await db(sb.from("apuestas_combinadas").upsert(nuevas, { onConflict: "user_id,dia,estilo", ignoreDuplicates: true }).select(), "No se pudieron guardar las combinadas de hoy.");
  if (d) { propias = [...d, ...propias]; T.fijar(propias.filter(x => x.dia === dia)); T.combi(); verHistorial(); }
}

function verConexion() {
  const u = ajustes.ultima && new Date(ajustes.ultima), hoy = u && u.toDateString() === new Date().toDateString(), hora = u && u.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
  $("falta").hidden = !!ajustes.conectado; $("actu").hidden = !ajustes.conectado; $("dllave").open = !ajustes.conectado; $("ddatos").open = !ajustes.conectado;
  $("fresco").textContent = u ? `Datos de ${hoy ? "hoy" : "el " + u.toLocaleDateString("es-AR", { day: "numeric", month: "numeric" })} a las ${hora}` : ajustes.conectado ? "" : "Partidos cargados a mano";
  $("estado").textContent = !ajustes.conectado ? "Todavía no están conectados." : `Conectados.${u ? ` Última carga: ${u.toLocaleDateString("es-AR")} a las ${hora}.` : ""}${ajustes.creditos != null ? ` Te quedan ${ajustes.creditos} consultas este mes.` : ""}`;
}
const ESTADOS = { llave_mala: "La llave no funciona. Revisala en Más.", sin_creditos: "Se terminaron las consultas gratis de este mes. Vuelven cuando se renueva.", espera: "Recién se actualizó. Probá en un minuto." };
async function actualizar(forzar) {
  if (!ajustes.conectado || ocupado) return;
  ocupado = true; const b = $("actu"); b.disabled = true; b.textContent = "Actualizando…";
  const { data, error } = await sb.functions.invoke("apuestas-actualizar", { body: { forzar } });
  ocupado = false; b.disabled = false; b.textContent = "Actualizar";
  if (error || data?.estado === "error") { console.error(error); return say("No se pudieron traer los datos. Estás viendo los últimos guardados."); }
  if (data.estado === "ok") {
    await cargar();
    const c = data.cerradas ? ` ${data.cerradas === 1 ? "Se cerró 1 apuesta." : `Se cerraron ${data.cerradas} apuestas.`}` : "";
    say(data.fallas?.length ? `No llegaron datos de ${data.fallas.join(", ")}.${c}` : (data.partidos ? `Listo: ${data.partidos} partidos.` : "Todo al día.") + c);
  } else if (ESTADOS[data.estado]) { if (forzar || data.estado !== "espera") say(ESTADOS[data.estado]); }
  else if (forzar) say("Ya están al día. Podés actualizar cada 10 minutos.");
}
$("actu").addEventListener("click", () => actualizar(true));
document.addEventListener("visibilitychange", async () => { if (!document.hidden && uid && Date.now() - leido > 18e5) { await cargar(); actualizar(false); } });
$("fllave").addEventListener("submit", async e => {
  e.preventDefault(); const llave = $("k1").value.trim(); if (!/^[\w-]{10,100}$/.test(llave)) return say("Esa llave no parece completa. Copiala de nuevo del mail.");
  const d = await db(sb.from("apuestas_ajustes").upsert({ user_id: uid, llave, ultima: null, creditos: null }).select(AJ), "No se pudo guardar la llave.");
  if (d) { $("k1").value = ""; ajustes = d[0]; verConexion(); location.hash = "hoy"; actualizar(true); }
});
$("flogin").addEventListener("submit", async e => {
  e.preventDefault();
  const b = e.submitter || e.target.querySelector("button"), u = $("lu").value.trim().toLowerCase();
  b.disabled = true; $("lerr").textContent = "";
  const { error } = await sb.auth.signInWithPassword({ email: u.includes("@") ? u : u + "@weep.local", password: $("lp").value });
  b.disabled = false; $("lp").value = "";
  if (error) $("lerr").textContent = error.status === 400 ? "Usuario o clave incorrectos." : "No se pudo entrar. Revisá tu conexión.";
});
// scope local: cierra solo esta pagina, no la sesion de weep.
$("out").addEventListener("click", () => sb.auth.signOut({ scope: "local" }));

/* ---------- tablero ---------- */
const banca = () => +ajustes.banca + registro.reduce((a, r) => a + gan(r), 0);
const T = Tablero.crear($("tab"), $("combi"), {
  resumen(c, t, x) { $("cab").className = "band " + (c ? "ve" : "court"); $("ver").textContent = t; $("ver2").textContent = x; },
  guardar: g => db(sb.from("apuestas_tablero").update({ tucan: g.tucan }).eq("id", g.id).select("id"), "No se pudo guardar la cuota."),
  jugar: anotar, calcular({ p, cuota, monto }) { $("r2").value = monto.toLocaleString("es-AR"); $("r4").value = dec(cuota); $("r5").value = Math.max(1, Math.min(95, Math.round(p * 100))); exacta = p; location.hash = "calcular"; }, plan: () => ({ banca: Math.max(0, banca()), queda: Math.max(0, ajustes.limite_semanal - semana()) })
});

Vivo.crear($("vivo"), {
  jugar: anotar,
  async pedir() {
    if (!ajustes.conectado) return { error: "Primero conectá los datos en Más." };
    const { data, error } = await sb.functions.invoke("apuestas-actualizar", { body: { vivo: true } });
    if (data?.creditos != null) { ajustes.creditos = data.creditos; verConexion(); }
    if (error || !data || data.estado === "error") return { error: "No se pudieron traer. Probá en un minuto." };
    if (data.estado === "sin_vivo") return { lista: [] };
    return data.estado === "ok" ? { lista: data.lista } : { error: ESTADOS[data.estado] || "No se pudieron traer." };
  }
});

/* ---------- otra apuesta ---------- */
function verCalc() { const c = num($("c4").value); $("cr").textContent = c > 1 ? `Para no perder plata, tiene que ganar ${dec(100 / c, 1)} de cada 100 veces.` : ""; }
$("fcalc").addEventListener("submit", async e => {
  e.preventDefault(); const c = num($("c4").value), monto = entero($("c6").value);
  if (!(c > 1 && monto > 0)) return say("Revisá la cuota y cuánto pusiste.");
  if (await anotar({ descripcion: $("c1").value.trim() || "Otra apuesta", deporte: $("c3").value, tipo: $("c2").value, cuota: +c.toFixed(2), monto }, e.submitter || e.target.querySelector("button"))) { e.target.reset(); verCalc(); $("dotra").open = false; }
});

/* ---------- ejemplo de la moneda ---------- */
function verEjemplo() {
  const g = +$("e1").value, c = $("e2").value / 100, t = g * BASE * (c - 1) - (100 - g) * BASE;
  $("e1o").textContent = g; $("e2o").textContent = dec(c);
  $("cien").innerHTML = Array.from({ length: 100 }, (_, i) => `<i class="${i < g ? "y" : ""}"></i>`).join("");
  $("ecta").innerHTML = `Ganás ${g} veces ${money(BASE * (c - 1))}: <b>${money(g * BASE * (c - 1))}</b><br>Perdés ${100 - g} veces ${money(BASE)}: <b>${money((100 - g) * BASE)}</b><br><strong class="num ${t < 0 ? "a" : ""}">${Math.round(t) === 0 ? "Quedás igual" : (t < 0 ? "Perdés " : "Ganás ") + money(Math.abs(t))}</strong>Con esa cuota necesitás ganar ${dec(100 / c, 1)} de cada 100.`;
}

/* ---------- registro y limite ---------- */
function semana() {
  const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  return registro.filter(r => r.resultado !== "anulada" && new Date(r.creada) >= d).reduce((a, r) => a + r.monto, 0);
}
async function anotar(r, b) {
  const total = semana() + r.monto, clave = r.descripcion + r.monto;
  if (total > ajustes.limite_semanal && b.dataset.ok !== clave) {
    b.dataset.ok = clave; b.dataset.txt = b.textContent; b.textContent = "Pasarme del límite y anotar";
    say(`Frená: con esta llegás a ${money(total)} y tu máximo por semana es ${money(ajustes.limite_semanal)}.`);
    return false;
  }
  b.disabled = true;
  const d = await db(sb.from("apuestas_registro").insert(r).select(), "No se pudo guardar. Probá de nuevo.");
  b.disabled = false;
  if (d) { if (b.dataset.ok) b.textContent = b.dataset.txt; delete b.dataset.ok; registro.unshift(...d); verPlata(); say("Anotada. La ves en Historial."); }
  return !!d;
}
function barras(campo, valores) {
  const g = valores.map(v => { const l = registro.filter(r => r[campo] === v && cerrada(r)); return { v, n: l.length, g: l.reduce((a, r) => a + gan(r), 0), m: l.reduce((a, r) => a + r.monto, 0) }; }).filter(x => x.n);
  const max = Math.max(1, ...g.map(x => Math.abs(x.g)));
  return g.map(x => `<div class="br"><div><b>${x.v}</b><span class="${x.g < 0 ? "a" : ""}">${money(x.g)} en ${x.n} (${dec(x.g / x.m * 100, 1)}%)</span></div><div class="tr"><i style="width:${Math.abs(x.g) / max * 100}%;${x.g < 0 ? "background:var(--clay)" : ""}"></i></div></div>`).join("") || "<p>Todavía no hay apuestas cerradas.</p>";
}
function grafico() {
  const c = registro.filter(cerrada).reverse(), el = $("chart");
  if (!c.length) { el.innerHTML = "<p>Cuando se cierre tu primera apuesta vas a ver la línea acá.</p>"; return; }
  let b = +ajustes.banca; const todos = [b, ...c.map(r => b += gan(r))], d = desde(), n = c.filter(r => new Date(r.creada) >= d).length, y = todos.slice(-(n + 1)), W = Math.max(280, el.clientWidth), H = 240;
  if (!n) { el.innerHTML = "<p>No hay apuestas cerradas en este período.</p>"; return; }
  let lo = Math.min(...y), hi = Math.max(...y); const pad = (hi - lo || 1) * .15; lo -= pad; hi += pad;
  const X = i => 10 + i / (y.length - 1) * (W - 20), Y = v => 24 + (hi - v) / (hi - lo) * (H - 52), base = Y(y[0]), u = y[y.length - 1];
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Banca de ${money(y[0])} a ${money(u)}"><line x1="10" x2="${W - 10}" y1="${base}" y2="${base}" stroke="var(--line)" stroke-width="2" stroke-dasharray="5 5"/><polyline points="${y.map((v, i) => X(i) + "," + Y(v)).join(" ")}" fill="none" stroke="var(--mark)" stroke-width="3" stroke-linejoin="round"/><circle cx="${X(y.length - 1)}" cy="${Y(u)}" r="6" fill="var(--mark)"/><text x="10" y="${H - 4}">Inicio: ${money(y[0])}</text><text x="${W - 10}" y="${H - 4}" text-anchor="end">Ahora: ${money(u)}</text></svg>`;
}
function desde() { const d = new Date(); d.setHours(0, 0, 0, 0); if (per === "todo") return new Date(0); if (per === "mes") d.setDate(1); else d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; }
const suma = (l, f) => l.reduce((a, r) => a + f(r), 0), cada100 = l => suma(l, gan) / suma(l, r => +r.monto) * 100;
function verPlata() {
  const D = desde(), en = registro.filter(r => new Date(r.creada) >= D), c = en.filter(cerrada), g = suma(c, gan), pend = en.filter(r => r.resultado === "pendiente"), w = c.filter(r => r.resultado === "ganada").length;
  document.querySelectorAll("[data-per]").forEach(b => b.setAttribute("aria-pressed", b.dataset.per === per));
  $("ph").textContent = !c.length ? "Todavía no hay resultados" : Math.round(g) === 0 ? "Estás igual" : g < 0 ? `Vas perdiendo ${money(-g)}` : `Vas ganando ${money(g)}`;
  ["per", "tot", "week", "chart"].forEach(i => $(i).hidden = !registro.length); $("vacia").hidden = !!registro.length; document.querySelectorAll("#v-plata .band + .band").forEach(x => x.hidden = !registro.length);
  if (!registro.length) $("ph").textContent = "Mi plata";
  let pico = 0, ac = 0, caida = 0; [...c].reverse().forEach(r => { ac += gan(r); pico = Math.max(pico, ac); caida = Math.max(caida, pico - ac); });
  $("tot").innerHTML = [[money(banca()), "te queda"], [c.length ? (cada100(c) > 0 ? "+" : "") + dec(cada100(c), 1) + "%" : "–", "rendimiento"], [c.length ? `${w} de ${c.length}` : "0", "ganadas"], [money(suma(c, r => +r.monto)), "apostado"], [money(suma(pend, r => +r.monto)), `en juego (${pend.length})`], [money(caida), "peor caída"]].map(([a, b]) => `<div><span class="num">${a}</span>${b}</div>`).join("");
  $("ojo").textContent = c.length && c.length < 200 ? "Con menos de 200 apuestas, el resultado puede ser solo suerte." : "";
  const s = semana(), L = +ajustes.limite_semanal;
  $("week").innerHTML = `<b>Esta semana apostaste ${money(s)} de ${money(L)}</b>${s >= L ? ` <b class="a">Llegaste a tu límite.</b>` : ""}<div class="tr ${s >= L ? "over" : ""}"><i style="width:${Math.min(100, L ? s / L * 100 : 100)}%"></i></div>`;
  $("bysport").innerHTML = barras("deporte", ["NBA", "Fútbol", "Tenis", "Otro"]); $("bytype").innerHTML = barras("tipo", ["Ganador", "Hándicap", "Total", "Jugador", "Combinada", "Otro"]);
  verHistorial();
  verMeses(); verLecturas(); T.plan();
  if (!$("v-plata").hidden) grafico();
}
const NOM = { ganada: "Ganada", perdida: "Perdida", anulada: "Anulada", pendiente: "Pendiente" }, EST = { s: "Más segura", a: "Tranquila", b: "Media", c: "Arriesgada", d: "Bombazo" };
const fecha = d => new Date(d).toLocaleDateString("es-AR", { day: "numeric", month: "numeric" });
const cifras = l => l.map(([a, b, c]) => `<div><span class="num ${c || ""}">${a}</span>${b}</div>`).join("");
// Cada partido de la apuesta, con cómo salió y el marcador.
const partes = P => `<ul class="partes">${P.map(p => `<li class="${p.r || ""}"><b aria-hidden="true">${{ g: "✓", p: "✕", a: "=" }[p.r] || "·"}</b><span>${esc(p.t)}${p.f ? `, terminó ${esc(p.f)}` : ""}</span></li>`).join("")}</ul>`;
const misma = (a, b) => { const k = l => l.map(p => p.ext + p.k + p.i + (p.l ?? "")).sort().join(); return !!a && !!b && a.length === b.length && k(a) === k(b); };
// Pago aproximado: lo justo menos un 5% de comisión por partido.
const cuotaAprox = x => Math.max(1.01, .95 ** x.patas.length / x.prob);
function verHistorial() {
  document.querySelectorAll("[data-ver]").forEach(b => b.setAttribute("aria-pressed", b.dataset.ver === ver));
  document.querySelectorAll("[data-fil]").forEach(b => b.setAttribute("aria-pressed", b.dataset.fil === fil));
  $("h-mias").hidden = ver !== "mias"; $("h-app").hidden = ver !== "app";
  const c = registro.filter(cerrada), g = suma(c, gan), pend = registro.filter(r => r.resultado === "pendiente"), gd = c.filter(r => r.resultado === "ganada").length;
  $("hm").innerHTML = cifras([[registro.length, "jugaste"], [`${gd} y ${c.length - gd}`, "ganadas y perdidas"], [(g > 0 ? "+" : "") + money(g), "resultado", g < 0 ? "a" : g > 0 ? "bien" : ""]]);
  $("hm").hidden = $("filtro").hidden = !registro.length;
  const L = registro.filter(r => fil === "todas" || r.resultado === fil).sort((a, b) => (b.resultado === "pendiente") - (a.resultado === "pendiente"));
  $("log").innerHTML = L.slice(0, cuantas).map(r => `<div class="row"><div><b>${esc(r.descripcion)}</b><br><span class="s">${fecha(r.creada)}. ${esc(r.tipo)}, cuota ${dec(r.cuota)}, pusiste ${money(r.monto)}${r.prob ? `, sale ${Modelo.de100(r.prob)} de cada 100` : ""}</span><br><span class="est ${r.resultado}">${NOM[r.resultado]}${cerrada(r) ? ` ${gan(r) > 0 ? "+" : ""}${money(gan(r))}` : r.resultado === "pendiente" ? `, si sale ganás ${money(r.monto * (r.cuota - 1))}` : ""}</span>${r.automatica ? `<span class="s"> (cerrada sola)</span>` : ""}${r.patas && (r.patas.length > 1 || r.patas[0].f) ? partes(r.patas) : ""}</div><div class="acts">${[["ganada", "Gané"], ["perdida", "Perdí"], ["anulada", "Anulada"]].map(([v, l]) => `<button data-b="${r.id}" data-r="${v}" aria-pressed="${r.resultado === v}">${l}</button>`).join("")}<button data-del="${r.id}">Borrar</button></div></div>`).join("") || `<p>${registro.length ? "No hay ninguna en este grupo." : "Todavía no anotaste ninguna. En Hoy o en Combinadas, escribí cuánto paga y cuánto ponés, y tocá “La jugué”."}</p>`;
  $("vermas").hidden = L.length <= cuantas;
  $("dbor").hidden = !borradas.length; $("borr").innerHTML = borradas.map(r => `<div class="row"><div><b>${esc(r.descripcion)}</b><br><span class="s">${fecha(r.creada)}, ${money(r.monto)}</span></div><button data-rec="${r.id}">Recuperar</button></div>`).join("");

  const P = propias, pc = P.filter(cerrada), ok = pc.filter(x => x.resultado === "ganada").length, esp = suma(pc, x => +x.prob), jug = P.filter(x => registro.some(r => misma(r.patas, x.patas)));
  $("ha").innerHTML = cifras([[P.length, "armó la app"], [pc.length ? `${ok} de ${pc.length}` : "–", "salieron"], [jug.length, "jugaste vos"]]);
  const sup = suma(pc, x => x.resultado === "ganada" ? 1000 * (cuotaAprox(x) - 1) : -1000);
  $("hap").innerHTML = !P.length ? "Desde hoy la app guarda 15 apuestas cada día, las juegues o no. Así vemos cuáles salen." : !pc.length ? "Todavía no terminó ninguna. Cuando haya resultados vas a ver cuáles salieron." : `Esperábamos que salieran ${dec(esp, 1)}. Si hubieras puesto $1.000 en cada una, ${sup < 0 ? "perdías" : "ganabas"} unos <b>${money(Math.abs(sup))}</b>. Es aproximado: no sabemos cuánto pagaba TucánWin.${pc.length < 100 ? " Son pocas para sacar una conclusión." : ""}`;
  $("haest").innerHTML = pc.length ? `<table class="meses"><thead><tr><th>Combinada</th><th>Salieron</th><th>Esperadas</th></tr></thead><tbody>${Object.keys(EST).map(e => [e, pc.filter(x => x.estilo[0] === e)]).filter(x => x[1].length).map(([e, l]) => `<tr><td>${EST[e]}</td><td>${l.filter(x => x.resultado === "ganada").length} de ${l.length}</td><td>${dec(suma(l, x => +x.prob), 1)}</td></tr>`).join("")}</tbody></table>` : "";
  $("halog").innerHTML = P.slice(0, cuantasApp).map(x => { const si = jug.includes(x), nom = { ganada: "Salió", perdida: "No salió", anulada: "Anulada", pendiente: "Pendiente" }[x.resultado]; return `<div class="row uno"><div><b>${EST[x.estilo[0]]}</b> <span class="tag ${si ? "i" : ""}">${si ? "La jugaste" : "No la jugaste"}</span><br><span class="s">${fecha(x.dia + "T12:00:00")}. Sale ${Modelo.de100(x.prob)} de cada 100</span><br><span class="est ${x.resultado}">${nom}</span>${partes(x.patas)}</div></div>`; }).join("") || "<p>Todavía no hay ninguna guardada.</p>";
  $("masapp").hidden = P.length <= cuantasApp;
}
function verMeses() {
  const m = new Map(); registro.filter(cerrada).forEach(r => { const d = new Date(r.creada), k = d.toLocaleDateString("es-AR", { month: "short", year: "numeric" }); m.set(k, [...(m.get(k) || []), r]); });
  $("meses").innerHTML = m.size ? `<table class="meses"><thead><tr><th>Mes</th><th>Apostado</th><th>Resultado</th><th>Rinde</th></tr></thead><tbody>${[...m].map(([k, l]) => `<tr><td>${k}</td><td>${money(suma(l, r => +r.monto))}</td><td class="${suma(l, gan) < 0 ? "a" : ""}">${money(suma(l, gan))}</td><td>${dec(cada100(l), 1)}%</td></tr>`).join("")}</tbody></table>` : "<p>Todavía no hay meses para comparar.</p>";
}
// Conclusiones solo cuando hay cantidad suficiente; la excepción es el precio, que se sabe al apostar.
function verLecturas() {
  const l = [], v = registro.filter(r => r.prob && r.resultado !== "anulada"), c = registro.filter(cerrada), MIN = 20;
  if (v.length) { const e = suma(v, r => r.monto * (r.prob * r.cuota - 1)) / suma(v, r => +r.monto) * 100, mal = v.filter(r => r.prob * r.cuota < 1).length; l.push(`<b>Lo que se puede esperar:</b> con las cuotas que tomaste, ${Math.abs(e) < .5 ? "a la larga quedás igual" : `a la larga ${e > 0 ? "ganarías" : "perderías"} unos $${dec(Math.abs(e), 1)} cada $100`}.${mal ? ` ${mal} de ${v.length} no convenían cuando las jugaste.` : ""}`); }
  const G = [["En " , "deporte"], ["En el tipo ", "tipo"]].flatMap(([t, k]) => [...new Set(c.map(r => r[k]))].map(x => [t + x, c.filter(r => r[k] === x)]));
  [["Con cuotas hasta 1,60", 1, 1.6], ["Con cuotas de 1,60 a 2,50", 1.6, 2.5], ["Con cuotas de más de 2,50", 2.5, 1e9]].forEach(([t, a, b]) => G.push([t, c.filter(r => r.cuota > a && r.cuota <= b)]));
  const ok = G.filter(x => x[1].length >= MIN).sort((a, b) => cada100(b[1]) - cada100(a[1]));
  if (ok.length > 1) [["Donde mejor te va", ok[0]], ["Donde peor te va", ok[ok.length - 1]]].forEach(([t, [n, x]]) => l.push(`<b>${t}:</b> ${esc(n[0].toLowerCase() + n.slice(1))}, ${cada100(x) >= 0 ? "ganás" : "perdés"} $${dec(Math.abs(cada100(x)), 1)} cada $100 (${x.length} apuestas).`));
  else l.push(`<b>Dónde te va mejor:</b> te lo digo cuando tengas al menos ${MIN} apuestas cerradas en más de un grupo. Llevás ${c.length} en total.`);
  $("lect").innerHTML = `<ul class="lista">${l.map(x => `<li>${x}</li>`).join("")}</ul>`;
}
$("copia").addEventListener("click", () => {
  const q = x => { x = String(x ?? ""); if (/^[=+\-@]/.test(x) && isNaN(+x.replace(",", "."))) x = "'" + x; return `"${x.replace(/"/g, '""')}"`; };
  const f = [["Fecha", "Apuesta", "Deporte", "Tipo", "Cuota", "Monto", "Chance", "Resultado", "Ganancia", "Borrada"], ...[...registro, ...borradas].map(r => [new Date(r.creada).toLocaleString("es-AR"), r.patas?.map(p => p.t).join(" + ") || r.descripcion, r.deporte, r.tipo, dec(r.cuota), Math.round(r.monto), r.prob ? dec(r.prob * 100, 1) : "", r.resultado, Math.round(gan(r)), r.borrada ? "sí" : ""])];
  const a = document.createElement("a"), u = URL.createObjectURL(new Blob(["\ufeff" + f.map(x => x.map(q).join(";")).join("\r\n")], { type: "text/csv" }));
  a.href = u; a.download = `mis-apuestas-${new Date().toLocaleDateString("sv")}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
});
/* ---------- simulador ---------- */
function simular(banca, monto, n, cuota, p, veces = 2000) {
  let s = 12345; // semilla fija: los mismos datos dan siempre el mismo resultado
  const rnd = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const pasos = Array.from({ length: n + 1 }, () => new Float64Array(veces)), rachas = [], caidas = []; let pierde = 0, quiebra = 0;
  for (let v = 0; v < veces; v++) {
    let b = banca, r = 0, mr = 0, pico = banca, c = 0; pasos[0][v] = b;
    for (let i = 1; i <= n; i++) {
      if (b >= monto) { if (rnd() < p) { b += monto * (cuota - 1); r = 0; } else { b -= monto; if (++r > mr) mr = r; } }
      pico = Math.max(pico, b); c = Math.max(c, pico - b); pasos[i][v] = b;
    }
    if (b < banca) pierde++; if (b < monto) quiebra++; rachas.push(mr); caidas.push(c);
  }
  const q = (a, x) => a[Math.floor(x * (a.length - 1))], ord = a => a.sort((x, y) => x - y);
  return { pierde: pierde / veces, quiebra: quiebra / veces, racha: q(ord(rachas), .5), rachaMala: q(rachas, .95), caida: q(ord(caidas), .5), curvas: pasos.map(a => { a.sort(); return [q(a, .05), q(a, .5), q(a, .95)]; }) };
}
function verRiesgo() {
  if ($("v-calcular").hidden) return;
  const monto = entero($("r2").value), n = +$("r3").value, c = num($("r4").value), g = +$("r5").value, p = exacta ?? g / 100, uno = $("uno"), el = $("sim");
  $("r5o").textContent = `${g} de cada 100`; $("r3o").textContent = n;
  document.querySelectorAll("[data-pon]").forEach(b => b.setAttribute("aria-pressed", +b.dataset.pon === monto));
  if (!(monto > 0 && c > 1)) { uno.innerHTML = "<p>Escribí cuánto ponés y una cuota mayor a 1.</p>"; el.innerHTML = ""; return; }
  const e = p * c - 1, nec = 100 / c, est = e >= .03 - 1e-9 ? "v" : e >= 0 ? "m" : "r";
  uno.innerHTML = `<div class="pago"><div class="si"><span>Si sale, cobrás</span><b class="num">${money(monto * c)}</b><span>ganás ${money(monto * (c - 1))}</span></div><div class="no"><span>Si no sale</span><b class="num">${money(-monto)}</b><span>perdés lo que pusiste</span></div></div>
<div class="cien" aria-hidden="true">${Array.from({ length: 100 }, (_, i) => `<i class="${i < g ? "y" : ""}"></i>`).join("")}</div><p class="s">Verde: las ${g} veces que sale. Gris: las ${100 - g} que no.</p>
<div class="fallo ${est}"><b>${{ v: "Conviene", m: "Casi", r: "No conviene" }[est]}</b><p>Para no perder tiene que salir ${dec(nec, 0)} de cada 100, y sale ${g}. A la larga ${Math.abs(e) < .005 ? "quedás igual" : `${e > 0 ? "ganás" : "perdés"} unos ${money(Math.abs(e) * monto)} por apuesta`}.</p></div>${(() => { const b = banca(), x = b > 0 ? monto / b * 100 : 0, cinco = Math.round(p ** 5 * 100); return x < 5 ? "" : `<div class="fallo m"><b>Ojo con el monto</b><p>Es ${x >= 100 ? "toda tu plata para apostar" : `el ${dec(x, 0)}% de tu plata para apostar`}. Si la repetís 5 veces, la chance de que salgan las 5 es de ${cinco < 1 ? "menos de 1" : cinco} en 100: en algún momento perdés una.</p></div>`; })()}`;
  const total = monto * n, s = simular(total, monto, n, c, p), k = s.curvas.map(x => x.map(v => v - total)), fin = k[n], W = Math.max(280, el.clientWidth), H = 210;
  const paso = Math.max(1, Math.round(n / 10)), I = []; for (let i = 0; i < n; i += paso) I.push(i); I.push(n); // pocos puntos: la curva queda limpia
  const lo = Math.min(0, ...I.map(i => k[i][0])), hi = Math.max(0, ...I.map(i => k[i][2])), X = i => 4 + i / n * (W - 8), Y = v => 8 + (hi - v) / (hi - lo || 1) * (H - 16), pts = j => I.map(i => X(i).toFixed(1) + "," + Y(k[i][j]).toFixed(1));
  const sg = v => (v > 0 ? "+" : "") + money(v), diez = Math.round(s.pierde * 10);
  el.innerHTML = `<p>Poniendo ${money(monto)} cada vez, ${n} veces (${money(total)} en total):</p><div class="tres3">${[["Si va mal", fin[0]], ["Lo típico", fin[1]], ["Si va bien", fin[2]]].map(([t, v]) => `<div><span>${t}</span><b class="num ${v < 0 ? "a" : v > 0 ? "bien" : ""}">${sg(v)}</b></div>`).join("")}</div>
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Resultado entre ${money(fin[0])} y ${money(fin[2])}, lo típico ${money(fin[1])}"><polygon points="${pts(2).concat(pts(0).reverse()).join(" ")}" fill="var(--mark)" opacity=".16"/><line x1="4" x2="${W - 4}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--soft)" stroke-width="1.5" stroke-dasharray="4 5"/><polyline points="${pts(1).join(" ")}" fill="none" stroke="var(--mark)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg><p class="s pie"><span>Primera apuesta</span><span>Apuesta ${n}</span></p>
<ul class="lista"><li><b>${diez === 0 ? "Menos de 1" : diez} de cada 10 veces</b> terminás perdiendo plata.</li><li>Es normal perder <b>${s.racha} seguidas</b>. Puede llegar a ${s.rachaMala}.</li></ul><p class="s">Es una simulación de 2.000 series. “Mal” y “bien” son el peor y el mejor 5%.</p>`;
}
$("mios").addEventListener("click", () => {
  const c = registro.filter(cerrada); if (c.length < 20) return say(`Necesitás al menos 20 apuestas cerradas. Tenés ${c.length}.`);
  exacta = null; const m = f => c.reduce((a, r) => a + f(r), 0) / c.length;
  $("r2").value = Math.round(m(r => r.monto)).toLocaleString("es-AR"); $("r4").value = dec(m(r => +r.cuota)); $("r5").value = Math.max(1, Math.min(95, Math.round(m(r => r.resultado === "ganada" ? 100 : 0)))); verRiesgo();
});
function verModelo() {
  const j = registro.filter(r => cerrada(r) && r.prob), n = j.length;
  if (!n) { $("mod").innerHTML = "<p>Todavía no hay apuestas con resultado.</p>"; return; }
  const esp = j.reduce((a, r) => a + +r.prob, 0), hubo = j.filter(r => r.resultado === "ganada").length;
  $("mod").innerHTML = `<div class="tot"><div><span class="num">${dec(esp, 1)}</span>esperábamos que ganaras</div><div><span class="num">${hubo}</span>ganaste de verdad</div><div><span class="num">${n}</span>apuestas medidas</div></div>${n < 100 ? `<p class="s">Con menos de 100 apuestas todavía no se puede sacar una conclusión.</p>` : ""}`;
}
function todo() { verCalc(); verEjemplo(); verPlata(); verModelo(); }

// Borrar no elimina: marca la fecha, así siempre se puede recuperar.
async function marcar(id, borrada, err) {
  if (!await db(sb.from("apuestas_registro").update({ borrada }).eq("id", id).select("id"), err)) return false;
  const r = [...registro, ...borradas].find(x => x.id === id); r.borrada = borrada;
  const l = [...registro, ...borradas].sort((a, c) => c.creada < a.creada ? -1 : 1); registro = l.filter(x => !x.borrada); borradas = l.filter(x => x.borrada);
  verPlata(); verModelo(); return true;
}
/* ---------- eventos ---------- */
document.addEventListener("click", async e => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.modo) { document.querySelectorAll("[data-modo]").forEach(x => x.setAttribute("aria-pressed", x === b)); $("tab").hidden = d.modo !== "antes"; $("vivo").hidden = d.modo !== "vivo"; }
  else if (d.pon) { $("r2").value = (+d.pon).toLocaleString("es-AR"); verRiesgo(); }
  else if (d.ver) { ver = d.ver; verHistorial(); }
  else if (d.fil) { fil = d.fil; cuantas = 15; verHistorial(); }
  else if (b.id === "masapp") { cuantasApp += 30; verHistorial(); }
  else if (d.per) { per = d.per; verPlata(); }
  else if (b.id === "vermas") { cuantas += 30; verPlata(); }
  else if (d.ej) { const [g, c] = d.ej.split(","); $("e1").value = g; $("e2").value = c; verEjemplo(); }
  else if (d.b) {
    const r = registro.find(x => x.id === d.b), v = r.resultado === d.r ? "pendiente" : d.r;
    if (await db(sb.from("apuestas_registro").update({ resultado: v, cerrada: v === "pendiente" ? null : new Date().toISOString(), automatica: false }).eq("id", r.id).select("id"), "No se pudo guardar el resultado.")) { r.resultado = v; r.automatica = false; verPlata(); verModelo(); }
  }
  else if (d.del) { if (await marcar(d.del, new Date().toISOString(), "No se pudo borrar.")) say("Apuesta borrada.", d.del); }
  else if (d.rec) { if (await marcar(d.rec, null, "No se pudo recuperar.")) say("Recuperada."); }
  else if (b.id === "undo" && deshacer) { if (await marcar(deshacer, null, "No se pudo recuperar.")) say("Recuperada."); }
});
document.addEventListener("input", e => { const t = e.target; if (t.id === "c4") verCalc(); else if (/^e[12]$/.test(t.id)) verEjemplo(); else if (/^r[1-5]$/.test(t.id)) { if (t.id === "r5") exacta = null; clearTimeout(espera); espera = setTimeout(verRiesgo, 250); } });
$("fset").addEventListener("submit", async e => {
  e.preventDefault();
  const v = { user_id: uid, banca: entero($("a1").value), limite_semanal: entero($("a2").value) };
  const d = await db(sb.from("apuestas_ajustes").upsert(v).select(AJ), "No se pudieron guardar los ajustes.");
  if (d) { ajustes = d[0] || v; verPlata(); say("Ajustes guardados."); }
});
function ruta() {
  const v = ["hoy", "combinadas", "calcular", "historial", "plata", "aprender", "mas"].find(x => "#" + x === location.hash) || "hoy";
  document.querySelectorAll(".view").forEach(x => x.hidden = x.id !== "v-" + v);
  document.querySelectorAll("#tabs a, .tuerca").forEach(a => a.hash === "#" + (v === "aprender" ? "mas" : v) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  if (v === "plata") grafico(); if (v === "calcular") verRiesgo(); scrollTo(0, 0);
}
addEventListener("hashchange", ruta);
addEventListener("resize", () => { if (!$("v-plata").hidden) grafico(); verRiesgo(); });
sb.auth.onAuthStateChange((_, s) => setTimeout(() => entrar(s), 0)); // fuera del callback: evita trabar la libreria
sb.auth.getSession().then(({ data }) => { if (!data.session) $("login").hidden = false; });
