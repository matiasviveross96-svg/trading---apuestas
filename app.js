"use strict";
// La clave "publishable" es publica por diseño: los datos los protegen las reglas de la base (RLS).
const sb = supabase.createClient("https://lmqvpndbuakwimgcijmc.supabase.co", "sb_publishable_oyfR_ghnsI-Z2V-ErunvEA_N9k59dhd", {
  // Nombre propio, para no pisar la sesion de weep en el mismo navegador.
  auth: { storageKey: "mis-apuestas-sesion", detectSessionInUrl: false }
});
const PESO = 0.35; // cuanto pesa tu chance frente a la que indican las cuotas
const $ = i => document.getElementById(i);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt() + ";");
const num = s => { s = String(s).trim(); return parseFloat(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); };
const entero = s => parseInt(String(s).replace(/\D/g, ""), 10) || 0;
const money = n => (Math.round(n) < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("es-AR");
const pct = p => Math.round(p * 100) + "%";
const dec = (n, d = 2) => Number(n).toFixed(d).replace(".", ",");
const ev = m => m.prob * m.cuota - 1;
const cerrada = r => r.resultado === "ganada" || r.resultado === "perdida";
const gan = r => r.resultado === "ganada" ? r.monto * (r.cuota - 1) : r.resultado === "perdida" ? -r.monto : 0;

let partidos = [], registro = [], ajustes = { banca: 100000, limite_semanal: 10000 };
let filtro = "Todos", orden = "p", legs = {}, uid = null, deshacer = null, timer;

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
  if (!uid) { partidos = []; registro = []; legs = {}; return; }
  ruta(); await cargar();
}
async function cargar() {
  const [p, r, a] = await Promise.all([
    db(sb.from("apuestas_partidos").select("*").order("empieza", { ascending: false }).limit(300), "No se pudieron leer los partidos."),
    db(sb.from("apuestas_registro").select("*").order("creada", { ascending: false }).limit(1000), "No se pudo leer tu registro."),
    db(sb.from("apuestas_ajustes").select("*"), "No se pudieron leer tus ajustes.")
  ]);
  if (p) partidos = p; if (r) registro = r; if (a && a[0]) ajustes = a[0];
  $("a1").value = Math.round(ajustes.banca).toLocaleString("es-AR"); $("a2").value = Math.round(ajustes.limite_semanal).toLocaleString("es-AR");
  todo();
}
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

/* ---------- partidos ---------- */
const empezo = m => new Date(m.empieza) < new Date();
const cuando = m => new Date(m.empieza).toLocaleString("es-AR", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
function precio(e) {
  const v = "$" + dec(Math.abs(e * 100), 1);
  if (e >= .03) return ["Buen precio: ganarías " + v, ""];
  if (e > -.01) return ["Precio casi justo", ""];
  return [(e > -.05 ? "Algo caro" : "Caro") + ": perderías " + v, "a"];
}
function verPartidos() {
  const prox = partidos.filter(m => !empezo(m)).sort((x, y) => y.prob - x.prob);
  $("three").innerHTML = prox.length ? prox.slice(0, 3).map(m => `<div><span class="num">${pct(m.prob)}</span><b>${esc(m.favorito)}</b><span>le gana a ${esc(m.rival)}. Cuota ${dec(m.cuota)}</span></div>`).join("") : "<p>No hay partidos próximos. Agregá uno abajo.</p>";
  $("flt").innerHTML = [["o", "p", "Más probables"], ["o", "e", "Mejor precio"], ["f", "Todos", "Todos"], ["f", "NBA", "NBA"], ["f", "Tenis", "Tenis"], ["f", "Jugados", "Ya empezaron"]].map(([k, v, l]) => `<button data-${k}="${v}" aria-pressed="${(k === "o" ? orden : filtro) === v}">${l}</button>`).join("");
  let l = filtro === "Jugados" ? partidos.filter(empezo).slice(0, 60) : prox.filter(m => filtro === "Todos" || m.deporte === filtro);
  if (filtro !== "Jugados" && orden === "e") l.sort((x, y) => ev(y) - ev(x));
  $("list").innerHTML = l.map(m => {
    const [t, c] = precio(ev(m)), on = m.id in legs, j = empezo(m);
    return `<article class="m ${on ? "on" : ""}"><div class="hd"><div><h3>${esc(m.favorito)}</h3><span class="s">contra ${esc(m.rival)}<br>${esc(m.deporte)}, ${cuando(m)}</span></div><span class="num">${pct(m.prob)}</span></div><div class="tr"><i style="width:${m.prob * 100}%"></i></div><div><span class="pr ${c}">${t}</span><br><span class="s">Cuota ${dec(m.cuota)}</span></div>${m.nota ? `<p>${esc(m.nota)}</p>` : ""}<div class="acts">${j ? [["gano", "Ganó"], ["perdio", "Perdió"]].map(([v, x]) => `<button data-p="${m.id}" data-r="${v}" aria-pressed="${m.resultado === v}">${x}</button>`).join("") : `<button data-leg="${m.id}" aria-pressed="${on}">${on ? "Quitar" : "Probar"}</button>`}</div></article>`;
  }).join("") || "<p>No hay partidos para mostrar acá.</p>";
}
$("fnew").addEventListener("submit", async e => {
  e.preventDefault();
  const o = num($("n5").value), r = num($("n6").value), t = $("n7").value.trim(), mia = num(t) / 100;
  if (!(o > 1 && r > 1)) return say("Las cuotas tienen que ser mayores a 1.");
  if (t && !(mia > 0 && mia < 1)) return say("Tu chance tiene que estar entre 1 y 99.");
  const casa = (1 / o) / (1 / o + 1 / r), prob = t ? PESO * mia + (1 - PESO) * casa : casa;
  const d = await db(sb.from("apuestas_partidos").insert({ favorito: $("n1").value.trim(), rival: $("n2").value.trim(), deporte: $("n3").value, empieza: new Date($("n4").value).toISOString(), cuota: o, prob: +prob.toFixed(4), nota: $("n8").value.trim() || null }).select(), "No se pudo agregar el partido.");
  if (d) { partidos.unshift(...d); e.target.reset(); $("dnew").open = false; verPartidos(); say("Partido agregado."); }
});

/* ---------- prueba y calculadora ---------- */
function verLegs() {
  $("legs").innerHTML = Object.keys(legs).map(i => { const m = partidos.find(x => x.id === i); return `<div class="leg"><span><b>${esc(m.favorito)}</b><br><span class="s">${pct(m.prob)} de chance</span></span><input type="text" inputmode="decimal" data-cuota="${i}" aria-label="Cuota de ${esc(m.favorito)}" value="${esc(legs[i])}"><button data-leg="${i}" aria-label="Quitar ${esc(m.favorito)}">✕</button></div>`; }).join("") || "<p style='margin-bottom:14px'>Tocá “Probar” en algún partido de arriba.</p>";
}
function prueba() {
  const k = Object.keys(legs), monto = entero($("stake").value); let p = 1, c = 1;
  k.forEach(i => { p *= partidos.find(m => m.id === i).prob; c *= num(legs[i]); });
  return { k, p, c, monto, ok: k.length > 0 && monto > 0 && k.every(i => num(legs[i]) > 1) };
}
function verPrueba() {
  const t = prueba();
  if (!t.ok) { $("res").innerHTML = "<p>Elegí un partido, y revisá la cuota y el monto.</p>"; return; }
  const e = t.monto * (t.p * t.c - 1), n = Math.round(t.p * 10);
  $("res").innerHTML = `<div><span class="num">${pct(t.p)}</span><br>de chance de ganar</div><div class="dots" aria-hidden="true">${Array.from({ length: 10 }, (_, i) => `<i class="${i < n ? "y" : ""}"></i>`).join("")}</div><p>Si sale, ganás <b>${money(t.monto * (t.c - 1))}</b>. Si no, perdés <b>${money(t.monto)}</b>.</p><p>Repetida muchas veces, ${e < 0 ? "perderías" : "ganarías"} en promedio <b>${money(Math.abs(e))}</b> por apuesta.${t.k.length > 1 ? ` Tienen que salir las ${t.k.length}.` : ""}</p><button class="go" id="save">Anotar en mi registro</button>`;
}
function calc() { const c = num($("c4").value), p = num($("c5").value) / 100, monto = entero($("c6").value); return { c, p, monto, ok: c > 1 && p > 0 && p < 1 }; }
function verCalc() {
  const { c, p, ok } = calc();
  if (!ok) { $("cr").textContent = "Poné una cuota mayor a 1 y una chance entre 1 y 99."; return; }
  const e = p * c - 1;
  $("cr").textContent = `Para no perder necesitás acertar más del ${dec(100 / c, 1)}%. ` + (e >= .03 ? "Si tu número es correcto, el precio es bueno." : e >= 0 ? "Está muy justo: mejor dejarla pasar." : "Con tu chance, no conviene.");
}
$("fcalc").addEventListener("submit", async e => {
  e.preventDefault(); const t = calc();
  if (!t.ok || !t.monto) return say("Revisá la cuota, la chance y el monto.");
  await anotar({ descripcion: $("c1").value.trim() || "Otra apuesta", deporte: $("c3").value, tipo: $("c2").value, cuota: +t.c.toFixed(2), monto: t.monto, prob: +t.p.toFixed(4) }, e.submitter || e.target.querySelector("button"));
});

/* ---------- registro y limite ---------- */
function semana() {
  const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  return registro.filter(r => r.resultado !== "anulada" && new Date(r.creada) >= d).reduce((a, r) => a + r.monto, 0);
}
async function anotar(r, b) {
  const total = semana() + r.monto, clave = r.descripcion + r.monto;
  if (total > ajustes.limite_semanal && b.dataset.ok !== clave) {
    b.dataset.ok = clave; b.textContent = "Pasarme del límite y anotar";
    return say(`Frená: con esta llegás a ${money(total)} y tu límite semanal es ${money(ajustes.limite_semanal)}.`);
  }
  b.disabled = true;
  const d = await db(sb.from("apuestas_registro").insert(r).select(), "No se pudo guardar. Probá de nuevo.");
  b.disabled = false;
  if (d) { delete b.dataset.ok; b.textContent = "Anotar en mi registro"; registro.unshift(...d); verPlata(); say("Anotada en Mi plata."); }
}
function barras(campo, valores) {
  const g = valores.map(v => { const l = registro.filter(r => r[campo] === v && cerrada(r)); return { v, n: l.length, g: l.reduce((a, r) => a + gan(r), 0), m: l.reduce((a, r) => a + r.monto, 0) }; }).filter(x => x.n);
  const max = Math.max(1, ...g.map(x => Math.abs(x.g)));
  return g.map(x => `<div class="br"><div><b>${x.v}</b><span class="${x.g < 0 ? "a" : ""}">${money(x.g)} en ${x.n} (${dec(x.g / x.m * 100, 1)}%)</span></div><div class="tr"><i style="width:${Math.abs(x.g) / max * 100}%;${x.g < 0 ? "background:var(--clay)" : ""}"></i></div></div>`).join("") || "<p>Todavía no hay apuestas cerradas.</p>";
}
function grafico() {
  const c = registro.filter(cerrada).reverse(), el = $("chart");
  if (!c.length) { el.innerHTML = "<p>Cuando cierres tu primera apuesta vas a ver la línea acá.</p>"; return; }
  let b = +ajustes.banca; const y = [b, ...c.map(r => b += gan(r))], W = Math.max(280, el.clientWidth), H = 240;
  let lo = Math.min(...y), hi = Math.max(...y); const pad = (hi - lo || 1) * .15; lo -= pad; hi += pad;
  const X = i => 10 + i / (y.length - 1) * (W - 20), Y = v => 24 + (hi - v) / (hi - lo) * (H - 52), base = Y(y[0]), u = y[y.length - 1];
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Banca de ${money(y[0])} a ${money(u)}"><line x1="10" x2="${W - 10}" y1="${base}" y2="${base}" stroke="var(--line)" stroke-width="2" stroke-dasharray="5 5"/><polyline points="${y.map((v, i) => X(i) + "," + Y(v)).join(" ")}" fill="none" stroke="var(--mark)" stroke-width="3" stroke-linejoin="round"/><circle cx="${X(y.length - 1)}" cy="${Y(u)}" r="6" fill="var(--mark)"/><text x="10" y="${H - 4}">Inicio: ${money(y[0])}</text><text x="${W - 10}" y="${H - 4}" text-anchor="end">Ahora: ${money(u)}</text></svg>`;
}
function verPlata() {
  const c = registro.filter(cerrada), g = c.reduce((a, r) => a + gan(r), 0), ap = c.reduce((a, r) => a + r.monto, 0), w = c.filter(r => r.resultado === "ganada").length;
  $("ph").textContent = !c.length ? "Tu banca" : g < 0 ? `Vas perdiendo ${money(-g)}` : `Vas ganando ${money(g)}`;
  $("tot").innerHTML = [[money(+ajustes.banca + g), "tu banca hoy"], [ap ? dec(g / ap * 100, 1) + "%" : "–", "rendimiento sobre lo apostado"], [c.length ? `${w} de ${c.length}` : "0", "apuestas ganadas"]].map(([a, b]) => `<div><span class="num">${a}</span>${b}</div>`).join("") + (c.length && c.length < 200 ? `<p class="s" style="grid-column:1/-1;margin:0">Con menos de 200 apuestas, el resultado puede ser solo suerte.</p>` : "");
  const s = semana(), L = +ajustes.limite_semanal;
  $("week").innerHTML = `<b>Esta semana: ${money(s)} de ${money(L)}</b>${s >= L ? ` <b class="a">Llegaste a tu límite.</b>` : ""}<div class="tr ${s >= L ? "over" : ""}"><i style="width:${Math.min(100, L ? s / L * 100 : 100)}%"></i></div>`;
  $("bysport").innerHTML = barras("deporte", ["NBA", "Tenis", "Otro"]); $("bytype").innerHTML = barras("tipo", ["Ganador", "Hándicap", "Total", "Jugador", "Combinada", "Otro"]);
  $("log").innerHTML = registro.map(r => `<div class="row"><div><b>${esc(r.descripcion)}</b><br><span class="s">${new Date(r.creada).toLocaleDateString("es-AR")}. ${esc(r.tipo)}, cuota ${dec(r.cuota)}, ${money(r.monto)}</span></div><div class="acts">${[["ganada", "Gané"], ["perdida", "Perdí"], ["anulada", "Anulada"]].map(([v, l]) => `<button data-b="${r.id}" data-r="${v}" aria-pressed="${r.resultado === v}">${l}</button>`).join("")}<button data-del="${r.id}">Borrar</button></div></div>`).join("") || "<p>Todavía no anotaste ninguna.</p>";
  if (!$("v-plata").hidden) grafico();
}
function verModelo() {
  const j = partidos.filter(m => m.resultado), n = j.length;
  if (!n) { $("mod").innerHTML = "<p>Todavía no hay resultados. En Partidos, tocá “Ya empezaron” y marcá quién ganó.</p>"; return; }
  const esp = j.reduce((a, m) => a + m.prob, 0), hubo = j.filter(m => m.resultado === "gano").length;
  $("mod").innerHTML = `<div class="tot"><div><span class="num">${dec(esp, 1)}</span>aciertos esperados</div><div><span class="num">${hubo}</span>aciertos reales</div><div><span class="num">${n}</span>partidos medidos</div></div>${n < 100 ? `<p class="s">Con menos de 100 partidos todavía no se puede sacar una conclusión.</p>` : ""}<div class="cal">` + [[0, .6, "Menos de 60%"], [.6, .7, "De 60% a 70%"], [.7, 1, "70% o más"]].map(([a, b, t]) => { const l = j.filter(m => m.prob >= a && m.prob < b); if (!l.length) return ""; const p = l.reduce((x, m) => x + m.prob, 0) / l.length, r = l.filter(m => m.resultado === "gano").length / l.length; return `<div><h3 style="margin-bottom:8px">${t} (${l.length})</h3><div class="l"><span>Dijo</span><div class="tr"><i style="width:${p * 100}%"></i></div><b>${pct(p)}</b></div><div class="l real"><span>Pasó</span><div class="tr"><i style="width:${r * 100}%"></i></div><b>${pct(r)}</b></div></div>`; }).join("") + "</div>";
}
function todo() { verPartidos(); verLegs(); verPrueba(); verCalc(); verPlata(); verModelo(); }

/* ---------- eventos ---------- */
document.addEventListener("click", async e => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.o) { orden = d.o; if (filtro === "Jugados") filtro = "Todos"; verPartidos(); }
  else if (d.f) { filtro = d.f; verPartidos(); }
  else if (d.leg) { if (d.leg in legs) delete legs[d.leg]; else legs[d.leg] = dec(partidos.find(m => m.id === d.leg).cuota); verPartidos(); verLegs(); verPrueba(); }
  else if (b.id === "save") {
    const t = prueba(), ms = t.k.map(i => partidos.find(m => m.id === i)), dep = new Set(ms.map(m => m.deporte));
    await anotar({ descripcion: ms.map(m => m.favorito).join(" + ").slice(0, 200), deporte: dep.size === 1 ? ms[0].deporte : "Otro", tipo: ms.length > 1 ? "Combinada" : "Ganador", cuota: +t.c.toFixed(2), monto: t.monto, prob: +t.p.toFixed(4) }, b);
  }
  else if (d.p) {
    const m = partidos.find(x => x.id === d.p), v = m.resultado === d.r ? null : d.r;
    if (await db(sb.from("apuestas_partidos").update({ resultado: v }).eq("id", m.id).select("id"), "No se pudo guardar el resultado.")) { m.resultado = v; verPartidos(); verModelo(); }
  }
  else if (d.b) {
    const r = registro.find(x => x.id === d.b), v = r.resultado === d.r ? "pendiente" : d.r;
    if (await db(sb.from("apuestas_registro").update({ resultado: v }).eq("id", r.id).select("id"), "No se pudo guardar el resultado.")) { r.resultado = v; verPlata(); }
  }
  else if (d.del) {
    const r = registro.find(x => x.id === d.del);
    if (await db(sb.from("apuestas_registro").delete().eq("id", r.id).select("id"), "No se pudo borrar.")) { registro = registro.filter(x => x !== r); verPlata(); say("Apuesta borrada.", r); }
  }
  else if (b.id === "undo" && deshacer) {
    const r = deshacer, x = await db(sb.from("apuestas_registro").insert(r).select(), "No se pudo recuperar.");
    if (x) { registro.push(...x); registro.sort((a, c) => c.creada < a.creada ? -1 : 1); verPlata(); say("Recuperada."); }
  }
});
document.addEventListener("input", e => { const t = e.target; if (t.dataset.cuota) { legs[t.dataset.cuota] = t.value; verPrueba(); } else if (t.id === "stake") verPrueba(); else if (/^c[456]$/.test(t.id)) verCalc(); });
$("fset").addEventListener("submit", async e => {
  e.preventDefault();
  const v = { user_id: uid, banca: entero($("a1").value), limite_semanal: entero($("a2").value) };
  const d = await db(sb.from("apuestas_ajustes").upsert(v).select(), "No se pudieron guardar los ajustes.");
  if (d) { ajustes = d[0] || v; verPlata(); say("Ajustes guardados."); }
});
function ruta() {
  const v = ["partidos", "plata", "modelo", "ajustes"].find(x => "#" + x === location.hash) || "partidos";
  document.querySelectorAll(".view").forEach(x => x.hidden = x.id !== "v-" + v);
  document.querySelectorAll("#tabs a").forEach(a => a.hash === "#" + v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  if (v === "plata") grafico(); scrollTo(0, 0);
}
addEventListener("hashchange", ruta);
addEventListener("resize", () => { if (!$("v-plata").hidden) grafico(); });
sb.auth.onAuthStateChange((_, s) => setTimeout(() => entrar(s), 0)); // fuera del callback: evita trabar la libreria
sb.auth.getSession().then(({ data }) => { if (!data.session) $("login").hidden = false; });
