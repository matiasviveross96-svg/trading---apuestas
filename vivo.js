"use strict";
// Apuestas en vivo: se traen al tocar el botón y vencen a los 2 minutos, porque los precios cambian todo el tiempo.
const Vivo = (() => {
  const { num, dec, de100 } = Modelo, MARGEN = 1.05, VENCE = 120e3; // en vivo se pide más ventaja, por la demora
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt() + ";"), ent = s => parseInt(String(s ?? "").replace(/\D/g, ""), 10) || 0, plata = n => "$" + Math.round(n).toLocaleString("es-AR"), minimo = p => Math.ceil(MARGEN / p * 100 - 1e-9) / 100;
  function crear(el, { pedir, jugar }) {
    let L = [], at = 0, reloj = null, C = {}, M = {}, ocupado = false;
    el.innerHTML = `<h2>En vivo</h2><p>Trae los partidos de tus ligas que se están jugando ahora. Los precios duran 2 minutos.</p><button class="go" data-traer="1">Traer cuotas en vivo</button><p class="s" data-z="est" aria-live="polite"></p><div data-z="lista"></div>`;
    const Z = n => el.querySelector(`[data-z="${n}"]`), vencido = () => Date.now() - at > VENCE;
    const ops = g => { const d = g.datos; if (!d) return []; const f = d.tipo === "fut", o = f ? [[g.a + " gana", d.p[0], "x", 0], ["Empatan", d.p[1], "x", 1], [g.h + " gana", d.p[2], "x", 2]] : [[g.a + " gana", d.ml, "x", 0], [g.h + " gana", 1 - d.ml, "x", 1]], l = f ? d.gl : d.to?.[0], p = f ? d.g : d.to?.[1], q = f ? "goles" : "puntos";
      if (p) o.push([`Más de ${dec(l, 1)} ${q}`, p, f ? "g" : "to", 0, l], [`Menos de ${dec(l, 1)} ${q}`, 1 - p, f ? "g" : "to", 1, l]);
      return o.map(([t, p, k, i, l]) => ({ t, p, k, i, l, id: g.ext + k + i })).filter(o => o.p > .03 && o.p < .97); };
    const juicio = o => { const c = num(C[o.id]), m = ent(M[o.id]); if (!(c > 1)) return ["", ""]; if (vencido()) return ["", "Precio vencido. Tocá “Traer de nuevo”."]; const e = o.p * c - 1, s = m > 0 ? ` Si sale, cobrás ${plata(m * c)}.` : ""; return e >= MARGEN - 1 - 1e-9 ? ["v", "Conviene." + s] : e >= 0 ? ["m", "Casi." + s] : ["r", `No conviene: perdés unos $${dec(-e * 100, 1)} cada $100.`]; };
    function pinta() {
      Z("lista").innerHTML = L.map(g => { const O = ops(g); return `<div class="q"><h3>${esc(g.a)}${g.tanteo ? ` ${esc(g.tanteo[0])}` : ""} - ${g.tanteo ? `${esc(g.tanteo[1])} ` : ""}${esc(g.h)}</h3><p class="s">${esc(g.liga)}${g.tanteo ? "" : ". Sin marcador todavía"}</p>${O.length ? O.map(o => { const [c, t] = juicio(o); return `<details class="op ${c}" data-v="${o.id}"><summary><span><b>${esc(o.t)}</b><span class="tr"><i style="width:${o.p * 100}%"></i></span><span class="s">Sale ${de100(o.p)} de cada 100</span></span><span class="der"><span class="s">desde</span><span class="num">${dec(minimo(o.p))}</span></span></summary><div class="cu"><div class="jug"><label>Paga TucánWin<input type="text" inputmode="decimal" data-c="${o.id}" value="${esc(C[o.id])}" placeholder="${dec(minimo(o.p))}"></label><label>Cuánto ponés<input type="text" inputmode="numeric" data-m="${o.id}" value="${esc(M[o.id])}" placeholder="$"></label></div><p class="luz" aria-live="polite">${t}</p><div class="bot"><button class="go" data-j="${o.id}">La jugué</button></div></div></details>`; }).join("") : "<p>Las casas frenaron las apuestas de este partido. Probá en un rato.</p>"}</div>`; }).join("");
    }
    function tic() {
      if (!at) return; const q = Math.ceil((VENCE - (Date.now() - at)) / 1000);
      el.classList.toggle("vencido", q <= 0); Z("est").textContent = !L.length ? "" : q > 0 ? `Vence en ${Math.floor(q / 60)}:${String(q % 60).padStart(2, "0")}` : "Estos precios vencieron. Traelos de nuevo antes de jugar.";
      if (q <= 0) { clearInterval(reloj); el.querySelectorAll("[data-v]").forEach(x => { const [, o] = buscar(x.dataset.v), [c, t] = juicio(o); x.className = "op " + c; x.querySelector(".luz").textContent = t; }); }
    }
    const buscar = id => { for (const g of L) { const o = ops(g).find(o => o.id === id); if (o) return [g, o]; } return []; };
    el.addEventListener("click", async e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.traer) {
        if (ocupado) return; ocupado = true; b.disabled = true; b.textContent = "Trayendo…";
        const r = await pedir(); ocupado = false; b.disabled = false; b.textContent = "Traer de nuevo";
        if (r.error) { Z("est").textContent = r.error; return; }
        L = r.lista; at = Date.now(); C = {}; clearInterval(reloj); pinta(); if (!L.length) { Z("est").textContent = "Ahora no se está jugando ningún partido de tus ligas."; at = 0; el.classList.remove("vencido"); return; }
        reloj = setInterval(tic, 1000); tic();
      } else if (b.dataset.j) {
        const [g, o] = buscar(b.dataset.j), luz = b.closest(".op").querySelector(".luz"), c = num(C[o.id]), m = ent(M[o.id]);
        if (!(c > 1 && m > 0)) { luz.textContent = "Escribí cuánto paga y cuánto ponés."; return; }
        const t = `${o.t} (${g.a} - ${g.h}, en vivo)`;
        // Si el precio venció no se guarda la chance: ya no vale para medir si convenía.
        if (await jugar({ descripcion: t.slice(0, 200), deporte: g.datos.tipo === "nba" ? "NBA" : "Fútbol", tipo: o.k === "x" ? "Ganador" : "Total", cuota: +c.toFixed(2), monto: m, prob: vencido() ? null : +o.p.toFixed(4), patas: [{ ext: g.ext, s: g.deporte, d: g.datos.tipo, k: o.k, i: o.i, ...(o.l === undefined ? {} : { l: o.l }), t, p: +o.p.toFixed(4) }], empieza: g.t }, b)) luz.textContent = "Anotada en Historial.";
      }
    });
    el.addEventListener("input", e => { const d = e.target.dataset, id = d.c || d.m; if (!id) return; (d.c ? C : M)[id] = e.target.value; const [, o] = buscar(id), [c, t] = juicio(o), x = e.target.closest(".op"); x.className = "op " + c; x.querySelector(".luz").textContent = t; });
  }
  return { crear };
})();
