"use strict";
// Pantallas de Hoy y Combinadas.
const Tablero = (() => {
  const { num, dec, lin, minimo, de100, preguntas, veredicto, opciones, junta, monto } = Modelo, CERCA = "Hoy y mañana";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt() + ";"), ent = s => parseInt(String(s ?? "").replace(/\D/g, ""), 10) || 0, plata = n => "$" + Math.round(n).toLocaleString("es-AR");
  function crear(tab, com, { resumen, guardar, jugar, plan }) {
    let J = [], S = { liga: CERCA, id: null, orden: "conv", todas: false }, M = {}, giro = {}, fijas = [], CC = {}, CM = {};
    let mia = []; try { mia = JSON.parse(localStorage.getItem("mis-apuestas-combi")) || []; } catch { }
    const guardaMia = () => { try { localStorage.setItem("mis-apuestas-combi", JSON.stringify(mia)); } catch { } };
    const cta = g => (g.tucan.c ||= {}), linea = g => (g.tucan.l ||= {}), empezo = g => new Date(g.t) < new Date();
    const cuando = g => new Date(g.t).toLocaleString("es-AR", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Argentina/Buenos_Aires" });
    const pasado = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 2); return d; };
    const vivos = () => J.filter(g => !empezo(g)), cerca = () => vivos().filter(g => new Date(g.t) < pasado());
    const visibles = () => S.liga === CERCA ? cerca() : vivos().filter(g => g.liga === S.liga), actual = () => J.find(g => g.id === S.id);
    tab.innerHTML = `<div class="chips" data-z="ligas"></div><section data-z="rk"><h2>Por dónde empezar</h2><div class="chips dos"><button data-orden="conv">Mejor precio</button><button data-orden="prob">Más probables</button></div><p data-z="exp"></p><div data-z="rank"></div><button data-mas="1"></button></section><h2 class="sep">Partidos</h2><div class="games" data-z="games"></div><div data-z="det"></div>`;
    const Z = n => tab.querySelector(`[data-z="${n}"]`);

    function aviso(p, c, mejor) { // texto del veredicto con el monto prudente
      const v = veredicto(p, c, mejor), { banca, queda } = plan(), m = v.c === "v" ? monto(p, c, banca, queda) : 0;
      return [v, v.x + (m ? ` Monto prudente: hasta ${plata(m)}.` : v.c === "v" && queda < 100 ? " Pero ya usaste tu límite de la semana." : "")];
    }
    function pintaResumen() {
      const R = cerca().flatMap(opciones), con = R.filter(o => o.c > 1), si = con.filter(o => veredicto(o.p, o.c).c === "v"), mirar = R.filter(o => veredicto(o.p, o.c, o.mejor).c === "i"), n = cerca().length;
      if (!vivos().length) resumen("", "No hay partidos cargados", "Conectá los datos o tocá Actualizar.");
      else if (!n) resumen("", "No hay partidos hoy ni mañana", "Elegí una liga para ver los próximos.");
      else if (si.length) resumen("v", si.length === 1 ? "Hay 1 que conviene" : `Hay ${si.length} que convienen`, si.slice(0, 3).map(o => `${o.txt} (${o.g.a} - ${o.g.h})`).join(", ") + ".");
      else if (mirar.length) resumen("", mirar.length === 1 ? "Hay 1 para mirar" : `Hay ${mirar.length} para mirar`, `De ${n} partidos. Fijate cuánto paga TucánWin en esas y escribilo: te digo si conviene.`);
      else resumen("", "Por ahora no conviene ninguna", con.length ? `Comparé ${con.length} cuotas de TucánWin con las de otras casas.` : `Revisé ${n} partidos y ninguna casa paga de más.`);
    }
    function pintaRank() {
      const R = visibles().flatMap(opciones).map(o => ({ ...o, v: veredicto(o.p, o.c, o.mejor), e: o.p * (o.c > 1 ? o.c : o.mejor > 1 ? o.mejor : 0) }));
      const L = S.orden === "prob" ? R.filter(o => o.p < .97).sort((a, b) => b.p - a.p) : R.filter(o => o.e).sort((a, b) => b.v.n - a.v.n || b.e - a.e);
      Z("exp").textContent = S.orden === "prob" ? "Que sea probable no alcanza: conviene solo si paga lo que dice “desde” o más." : L.length ? "Primero las que tienen mejor precio. Tocá una para ver el partido." : "Todavía no hay cuotas para comparar en estos partidos. Probá con las más probables.";
      tab.querySelectorAll("[data-orden]").forEach(b => b.setAttribute("aria-pressed", b.dataset.orden === S.orden));
      Z("rank").innerHTML = L.slice(0, S.todas ? 60 : 6).map(o => `<button class="ln" data-g="${o.g.id}" data-abrir="${o.k + o.i}"><span><b>${esc(o.txt)}</b><br><span class="s">${esc(o.g.a)} - ${esc(o.g.h)}. Sale ${de100(o.p)} de cada 100</span></span><span class="der">${o.v.t ? `<b class="tag ${o.v.c}">${o.v.t}</b>` : ""}<span class="s">desde ${dec(minimo(o.p))}</span></span></button>`).join("");
      const b = tab.querySelector("[data-mas]"); b.hidden = L.length <= 6; b.textContent = S.todas ? "Ver menos" : "Ver más";
    }
    function pintaListas() {
      const ligas = [...new Set(vivos().map(g => g.liga))]; if (S.liga !== CERCA && !ligas.includes(S.liga)) S.liga = CERCA;
      Z("ligas").innerHTML = [CERCA, ...ligas].map(l => `<button data-liga="${esc(l)}" aria-pressed="${S.liga === l}">${esc(l)}</button>`).join("");
      const v = visibles(); if (!v.some(g => g.id === S.id)) S.id = v[0]?.id ?? null;
      Z("games").innerHTML = v.map(g => `<button data-g="${g.id}" aria-pressed="${S.id === g.id}">${esc(g.a)} - ${esc(g.h)}<span>${esc(g.liga)}, ${cuando(g)}</span></button>`).join("") || "<p>No hay partidos.</p>";
    }
    const enMia = (g, k) => mia.some(x => x.id === g.id && x.k === k);
    function pintaDetalle() {
      const g = actual(); if (!g) { Z("det").innerHTML = ""; return; }
      Z("det").innerHTML = `<h2 class="sep">${esc(g.a)} - ${esc(g.h)}</h2><p>${esc([cuando(g), g.nota].filter(Boolean).join(". "))}</p>` + preguntas(g).map(q => `<div class="q" data-q="${q.k}"><h3>${esc(q.t)}</h3><p class="s">En TucánWin: ${esc(q.en)}${q.est ? ". Estimado a partir de las otras cuotas" : ""}</p>${q.o.map((o, i) => {
        const k = q.k + i, c = num(cta(g)[k]), [v, t] = aviso(o[1], c, q.mov ? null : g.datos.m?.[k]);
        return `<details class="op ${v.c}" data-op="${k}"><summary><span><b class="nom">${esc(o[0])}</b><span class="tr"><i style="width:${o[1] * 100}%"></i></span><span class="s"><span class="pasa">Sale ${de100(o[1])} de cada 100</span></span></span><span class="der"><b class="tag ${v.c}">${v.t}</b><span class="s">desde</span><span class="num">${dec(minimo(o[1]))}</span></span></summary><div class="cu"><p class="s cod">${o[2] ? "Buscala como: " + esc(o[2]) : ""}</p><p class="luz" aria-live="polite">${t}</p><div class="jug"><label>Paga TucánWin<input type="text" inputmode="decimal" data-c="${k}" value="${esc(cta(g)[k])}" placeholder="${dec(minimo(o[1]))}"></label><label>Cuánto ponés<input type="text" inputmode="numeric" data-m="${k}" value="${esc(M[g.id + k])}" placeholder="$"></label></div><div class="bot"><button class="go" data-jug="${k}">La jugué</button><button data-sumar="${k}" aria-pressed="${enMia(g, k)}">${enMia(g, k) ? "En tu combinada" : "Sumar a combinada"}</button></div></div></details>`;
      }).join("")}${q.k === "hc" || q.k === "to" ? `<p class="s emp">${q.e}</p><label class="s otro">¿TucánWin tiene otro número${q.k === "hc" ? " para " + esc(g.a) : ""}? <input type="text" data-l="${q.k}" value="${esc(linea(g)[q.k] ?? lin(q.l))}"></label>` : ""}</div>`).join("");
    }
    function repinta() { // al escribir cambia solo lo necesario, para no perder el lugar
      const g = actual();
      preguntas(g).forEach(q => {
        q.o.forEach((o, i) => { const k = q.k + i, e = tab.querySelector(`[data-op="${k}"]`), [v, t] = aviso(o[1], num(cta(g)[k]), q.mov ? null : g.datos.m?.[k]), en = s => e.querySelector(s); e.className = "op " + v.c; en(".tag").className = "tag " + v.c; en(".tag").textContent = v.t; en(".luz").textContent = t; en(".num").textContent = dec(minimo(o[1])); en(".nom").textContent = o[0]; en(".pasa").textContent = `Sale ${de100(o[1])} de cada 100`; en(".tr i").style.width = o[1] * 100 + "%"; en(".cod").textContent = o[2] ? "Buscala como: " + o[2] : ""; });
        const em = tab.querySelector(`[data-q="${q.k}"] .emp`); if (em) em.textContent = q.e;
      });
      pintaResumen(); pintaRank();
    }

    /* ---------- combinadas ---------- */
    const paraCombi = () => { const c = cerca(); return c.length >= 4 ? c : vivos().slice(0, 25); };
    const patasMia = () => mia.map(x => { const g = vivos().find(g => g.id === x.id); return g && opciones(g).find(o => o.k + o.i === x.k); }).filter(Boolean);
    // La primera opción es la que quedó guardada hoy, aunque después cambien los precios.
    const guardada = id => { const f = fijas.find(x => x.estilo === id); if (!f) return null; const V = vivos(), ls = f.patas.map(q => { const g = V.find(g => g.ext === q.ext); return g && opciones(g).find(o => o.k === q.k && o.i === q.i && o.q.l === q.l); }); return ls.every(Boolean) ? ls : null; };
    const deCombi = id => { if (id === "mia") return patasMia(); const n = giro[id] || 0, ls = Modelo.combinada(paraCombi(), Modelo.ESTILOS.find(e => e.id === id), n); if (ls && ls.va > 1) return ls; const f = guardada(id); if (f && ls) { f.va = 1; f.de = ls.de; } return f || ls; };
    const claveC = (id, ls) => id + ls.map(o => o.g.id + o.k + o.i + (o.q.l ?? "")).join();
    function tarjeta(id, titulo, ls) {
      if (!ls || !ls.length) return `<div class="cb"><h3>${titulo}</h3><p>${id === "mia" ? "Está vacía. En Hoy, abrí una apuesta y tocá “Sumar a combinada”." : "No hay partidos suficientes para armarla."}</p></div>`;
      const p = junta(ls), k = claveC(id, ls), c = num(CC[k]), [v, t] = aviso(p, c), lista = ls.length > 1;
      return `<div class="cb ${v.c}" data-cb="${id}"><h3>${titulo}</h3><p class="s">Sale ${de100(p)} de cada 100 veces${ls.de > 1 ? `. Opción ${ls.va} de ${ls.de}` : ""}</p>${id === "a" ? `<p><b class="tag i">Mi preferida: la que más chances tiene</b></p>` : ""}<ul>${ls.map(o => `<li><span><b>${esc(o.txt)}</b><br><span class="s">${esc(o.g.a)} - ${esc(o.g.h)}, ${cuando(o.g)}. ${esc(o.cod ? `${o.q.en}: ${o.cod}` : o.q.en)}</span></span><span class="der"><b>${de100(o.p)}%</b>${id === "mia" ? `<button data-sacar="${o.g.id}" aria-label="Sacar ${esc(o.txt)}">✕</button>` : ""}</span></li>`).join("")}</ul>${lista ? `<div class="min"><span class="s">Conviene si<br>paga desde</span><span class="num">${dec(minimo(p))}</span></div><p class="luz" aria-live="polite">${c > 1 ? `${v.t}. ${t}` : ""}</p><div class="jug"><label>Paga TucánWin<input type="text" inputmode="decimal" data-cc="${esc(k)}" value="${esc(CC[k])}" placeholder="${dec(minimo(p))}"></label><label>Cuánto ponés<input type="text" inputmode="numeric" data-cm="${esc(k)}" value="${esc(CM[k])}" placeholder="$"></label></div><div class="bot"><button class="go" data-cjug="${id}">La jugué</button>${id === "mia" ? `<button data-vaciar="1">Vaciar</button>` : ls.de > 1 ? `<button data-giro="${id}">Mostrame otra</button>` : ""}</div>` : `<p>Sumá otra de un partido distinto.</p>`}</div>`;
    }
    function pintaCombi() { com.innerHTML = Modelo.ESTILOS.map(e => tarjeta(e.id, e.t, deCombi(e.id))).join("") + tarjeta("mia", "La tuya", patasMia()); }
    const todo = () => { pintaListas(); pintaResumen(); pintaRank(); pintaDetalle(); pintaCombi(); };
    // Lo que se guarda de cada parte, para poder cerrar la apuesta sola cuando termina el partido.
    const pata = o => ({ ext: o.g.ext, s: o.g.deporte, d: o.g.datos.tipo, k: o.k, i: o.i, ...(o.q.l === undefined ? {} : { l: o.q.l }), t: `${o.txt} (${o.g.a} - ${o.g.h})`, p: +o.p.toFixed(4) });
    function apuesta(ls, c, m) {
      const dep = new Set(ls.map(o => o.g.datos.tipo === "nba" ? "NBA" : "Fútbol")), uno = ls.length === 1, P = ls.map(pata);
      return { descripcion: (uno ? P[0].t : ls.map(o => o.txt).join(" + ")).slice(0, 200), deporte: dep.size === 1 ? [...dep][0] : "Otro", tipo: uno ? ls[0].q.tipo : "Combinada", cuota: +c.toFixed(2), monto: m, prob: Math.max(.0001, +junta(ls).toFixed(4)), patas: P.every(x => x.ext) ? P : null, empieza: new Date(Math.max(...ls.map(o => new Date(o.g.t)))).toISOString() };
    }

    tab.addEventListener("click", async e => {
      const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
      if (d.liga) { S.liga = d.liga; S.id = null; S.todas = false; pintaListas(); pintaRank(); pintaDetalle(); tab.querySelector(`[data-liga="${CSS.escape(d.liga)}"]`).focus({ preventScroll: true }); }
      else if (d.orden) { S.orden = d.orden; S.todas = false; pintaRank(); }
      else if (d.mas) { S.todas = !S.todas; pintaRank(); }
      else if (d.g) { S.id = d.g; pintaListas(); pintaDetalle(); const op = d.abrir && tab.querySelector(`[data-op="${d.abrir}"]`); if (op) op.open = true; (op || Z("det")).scrollIntoView({ block: "start" }); }
      else if (d.sumar) {
        const g = actual(), ya = enMia(g, d.sumar); mia = mia.filter(x => x.id !== g.id); if (!ya) mia.push({ id: g.id, k: d.sumar }); guardaMia(); pintaCombi();
        tab.querySelectorAll("[data-sumar]").forEach(x => { const s = enMia(g, x.dataset.sumar); x.setAttribute("aria-pressed", s); x.textContent = s ? "En tu combinada" : "Sumar a combinada"; });
      }
      else if (d.jug) {
        const g = actual(), o = opciones(g).find(o => o.k + o.i === d.jug), m = ent(M[g.id + d.jug]), l = b.closest(".op").querySelector(".luz");
        if (!(o.c > 1 && m > 0)) { l.textContent = "Escribí cuánto paga y cuánto ponés."; return; }
        if (await jugar(apuesta([o], o.c, m), b)) { delete M[g.id + d.jug]; tab.querySelector(`[data-m="${d.jug}"]`).value = ""; }
      }
    });
    tab.addEventListener("input", e => { const d = e.target.dataset, g = actual(); if (d.c) { cta(g)[d.c] = e.target.value; repinta(); } else if (d.m) M[g.id + d.m] = e.target.value; else if (d.l) { linea(g)[d.l] = e.target.value; repinta(); } });
    tab.addEventListener("change", e => { const d = e.target.dataset; if (d.c || d.l) { const g = actual(); g.tucan.at = new Date().toISOString(); guardar(g); pintaCombi(); } });
    com.addEventListener("click", async e => {
      const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
      if (d.giro) { giro[d.giro] = (giro[d.giro] || 0) + 1; pintaCombi(); com.querySelector(`[data-giro="${d.giro}"]`)?.focus({ preventScroll: true }); }
      else if (d.sacar || d.vaciar) { mia = d.vaciar ? [] : mia.filter(x => x.id !== d.sacar); guardaMia(); pintaCombi(); pintaDetalle(); }
      else if (d.cjug) {
        const ls = deCombi(d.cjug), k = claveC(d.cjug, ls), c = num(CC[k]), m = ent(CM[k]);
        if (!(c > 1 && m > 0)) { b.closest(".cb").querySelector(".luz").textContent = "Escribí cuánto paga y cuánto ponés."; return; }
        if (await jugar(apuesta(ls, c, m), b)) { delete CM[k]; pintaCombi(); }
      }
    });
    com.addEventListener("input", e => {
      const d = e.target.dataset; if (d.cm) { CM[d.cm] = e.target.value; return; } if (!d.cc) return; CC[d.cc] = e.target.value;
      const cb = e.target.closest(".cb"), c = num(e.target.value), [v, t] = aviso(junta(deCombi(cb.dataset.cb)), c); cb.className = "cb " + v.c; cb.querySelector(".luz").textContent = c > 1 ? `${v.t}. ${t}` : "";
    });
    return { fijar(f) { fijas = f; }, propuestas: () => Modelo.ESTILOS.map(e => { const ls = Modelo.combinada(paraCombi(), e, 0); return ls && ls.every(o => o.g.ext) ? { estilo: e.id, patas: ls.map(pata), prob: +junta(ls).toFixed(4), empieza: new Date(Math.max(...ls.map(o => new Date(o.g.t)))).toISOString() } : null; }).filter(Boolean), combi: pintaCombi, cargar(l) { J = l.slice().sort((a, b) => new Date(a.t) - new Date(b.t)); J.forEach(g => g.tucan ||= {}); todo(); }, plan() { if (J.length) { pintaResumen(); } } };
  }
  return { crear };
})();
