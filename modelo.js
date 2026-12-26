"use strict";
// Las cuentas de la web: chances de cada mercado, cuándo conviene y las combinadas.
const Modelo = (() => {
  const EXTRA = 1.03, SD = { hc: 13, to: 18 };
  const num = s => { s = String(s ?? "").trim(); return parseFloat(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); };
  const dec = (n, d = 2) => Number(n).toFixed(d).replace(".", ","), lin = n => String(n).replace(".", ",");
  const minimo = p => Math.ceil(EXTRA / p * 100 - 1e-9) / 100;
  const de100 = p => p > 0 && p < .01 ? "menos de 1" : Math.round(p * 100);
  const cdf = z => { const t = 1 / (1 + .2316419 * Math.abs(z)), d = .3989423 * Math.exp(-z * z / 2), p = d * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
  const inv = p => { let a = -5, b = 5; for (let i = 0; i < 50; i++) { const m = (a + b) / 2; cdf(m) < p ? a = m : b = m; } return (a + b) / 2; };
  const mover = (p, d, sd) => cdf(inv(p) + d / sd);
  // En números enteros el empate devuelve la plata: se comparan solo ganar y perder.
  const lado = (f, l) => { if (!Number.isInteger(l)) return f(l); const a = f(l - .5), b = f(l + .5), g = Math.min(a, b), p = 1 - Math.max(a, b); return g / (g + p); };
  const porCuanto = (eq, l) => l < 0 ? `${eq} gana por ${Math.floor(-l) + 1} o más` : l > 0 ? `${eq} gana, o pierde por ${Math.ceil(l) - 1} o menos` : `${eq} gana`;

  // Fútbol: busca los goles esperados de cada equipo que explican las chances de ganar, empatar y de goles.
  // Con eso estima los otros mercados (Poisson con la corrección Dixon-Coles para marcadores bajos).
  const N = 11;
  function tabla(l, v, r) {
    const pm = m => { const a = [Math.exp(-m)]; for (let i = 1; i < N; i++) a.push(a[i - 1] * m / i); return a; }, A = pm(l), B = pm(v), o = { l: 0, e: 0, v: 0, gol: new Float64Array(2 * N), ambos: 0 };
    let t = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const c = i > 1 || j > 1 ? 1 : i ? (j ? 1 - r : 1 + v * r) : (j ? 1 + l * r : 1 - l * v * r), p = Math.max(0, A[i] * B[j] * c);
      t += p; i > j ? o.l += p : i === j ? o.e += p : o.v += p; o.gol[i + j] += p; if (i && j) o.ambos += p;
    }
    o.l /= t; o.e /= t; o.v /= t; o.ambos /= t; o.mas = x => { let s = 0; for (let k = Math.ceil(x); k < 2 * N; k++) s += o.gol[k]; return s / t; };
    return o;
  }
  function goles([p1, px, p2], pg, linea = 2.5) {
    let T = 2.6, D = 0, r = 0;
    const bis = (a, b, f) => { for (let i = 0; i < 22; i++) { const m = (a + b) / 2; f(m) ? a = m : b = m; } return (a + b) / 2; }, tb = (t, d, q) => tabla((t + d) / 2, (t - d) / 2, q);
    for (let k = 0; k < 6; k++) {
      T = bis(Math.abs(D) + .1, 8, t => tb(t, D, r).mas(linea) < pg);
      D = bis(-T + .1, T - .1, d => { const o = tb(T, d, r); return o.l - o.v < p1 - p2; });
      r = bis(-.2, .2, q => tb(T, D, q).e > px);
    }
    return tb(T, D, r);
  }
  const memo = new WeakMap();
  // Cada pregunta: k clave, t título, tipo para el registro, est = chance estimada, o = [texto, probabilidad, nombre en TucánWin]
  function preguntas(g, l = g.tucan?.l || {}) {
    const d = g.datos;
    if (d.tipo === "fut") {
      if (memo.has(d)) return memo.get(d);
      const [p1, px, p2] = d.p, q = [
        { k: "x", t: "¿Quién gana?", en: "Resultado final", tipo: "Ganador", o: [[g.a + " gana", p1], ["Empatan", px], [g.h + " gana", p2]] },
        { k: "dc", t: "¿Quién no pierde?", en: "Doble oportunidad", tipo: "Ganador", o: [[`${g.a} gana o empatan`, p1 + px], ["Gana cualquiera, no empatan", p1 + p2], [`${g.h} gana o empatan`, px + p2]] }];
      if (d.g) {
        const m = goles(d.p, d.g, d.gl), dos = (k, x, p, est) => q.push({ k, l: x, est, t: `¿Hay ${Math.ceil(x)} goles o más?`, en: "Total", tipo: "Total", o: [[`${Math.ceil(x)} goles o más`, p, `Más de ${x}`], [`${Math.floor(x)} ${Math.floor(x) === 1 ? "gol" : "goles"} o menos`, 1 - p, `Menos de ${x}`]] });
        d.gl && d.gl !== 2.5 ? dos("g", 2.5, m.mas(2.5), true) : dos("g", 2.5, d.g);
        dos("ga", 1.5, m.mas(1.5), true); dos("gc", 3.5, m.mas(3.5), true);
        const b = d.b ?? m.ambos;
        q.push({ k: "b", t: "¿Los dos equipos hacen un gol?", en: "Ambos marcan", tipo: "Otro", est: !d.b, o: [["Los dos hacen un gol", b], ["Alguno se queda en cero", 1 - b]] });
      }
      memo.set(d, q); return q;
    }
    const q = [{ k: "x", t: "¿Quién gana?", en: "Ganador", tipo: "Ganador", o: [[g.a + " gana", d.ml], [g.h + " gana", 1 - d.ml]] }], L = k => { const v = num(l[k]); return Number.isFinite(v) ? v : d[k][0]; };
    if (d.hc) { const hl = L("hc"), p = lado(x => mover(d.hc[1], x - d.hc[0], SD.hc), hl); q.push({ k: "hc", t: "¿Por cuánto?", en: "Hándicap", tipo: "Hándicap", l: hl, mov: hl !== d.hc[0], e: Number.isInteger(hl) ? `Si la diferencia es justo ${Math.abs(hl)}, te devuelven la plata.` : "", o: [[porCuanto(g.a, hl), p, (hl > 0 ? "+" : "") + lin(hl)], [porCuanto(g.h, -hl), 1 - p, (hl < 0 ? "+" : "") + lin(-hl)]] }); }
    if (d.to) { const tl = L("to"), p = lado(x => mover(d.to[1], d.to[0] - x, SD.to), tl); q.push({ k: "to", t: "¿Cuántos puntos suman entre los dos?", en: "Total", tipo: "Total", l: tl, mov: tl !== d.to[0], e: Number.isInteger(tl) ? `Si suman justo ${tl}, te devuelven la plata.` : "", o: [[`${Math.floor(tl) + 1} puntos o más`, p, "Más de " + lin(tl)], [`${Math.ceil(tl) - 1} puntos o menos`, 1 - p, "Menos de " + lin(tl)]] }); }
    return q;
  }
  // Veredicto. c = lo que paga TucánWin; mejor = lo máximo que paga otra casa.
  function veredicto(p, c, mejor) {
    if (c > 1) { const e = p * c - 1; return e >= EXTRA - 1 - 1e-9 ? { n: 3, c: "v", t: "Conviene", x: "Paga más de lo justo. Confirmá lesiones y formaciones." } : e >= 0 ? { n: 1, c: "m", t: "Casi", x: "Está justa: en promedio quedás igual." } : { n: 0, c: "r", t: "No conviene", x: `Perdés unos $${dec(-e * 100, 1)} cada $100.` }; }
    if (mejor > 1) return mejor >= minimo(p) ? { n: 2, c: "i", t: "Mirala", x: `Otra casa paga ${dec(mejor)}. Fijate si TucánWin llega a ${dec(minimo(p))}.` } : { n: 0, c: "", t: "Difícil", x: `La mejor casa que vimos paga ${dec(mejor)} y hace falta ${dec(minimo(p))}.` };
    return { n: 1, c: "", t: "", x: `Solo si paga ${dec(minimo(p))} o más.` };
  }
  const opciones = g => preguntas(g).flatMap(q => q.o.map((o, i) => ({ g, q, k: q.k, i, txt: o[0], cod: o[2], p: o[1], c: num(g.tucan?.c?.[q.k + i]), mejor: q.mov ? null : g.datos.m?.[q.k + i] })));
  // Combinadas: una apuesta por partido, porque dos del mismo partido no son independientes.
  const ESTILOS = [{ id: "a", t: "La tranquila", n: 2, de: .68, a: .9 }, { id: "b", t: "La del medio", n: 3, de: .55, a: .75 }, { id: "c", t: "La arriesgada", n: 4, de: .4, a: .6 }];
  function combinada(juegos, e, giro = 0) {
    const nota = o => o.c > 1 ? o.p * o.c + .001 : o.mejor > 1 ? o.p * o.mejor - .02 : .94; // prefiere las que mejor pagan
    const por = juegos.map(g => opciones(g).filter(o => o.p >= e.de && o.p <= e.a).sort((x, y) => nota(y) - nota(x) || y.p - x.p)[0]).filter(Boolean).sort((x, y) => nota(y) - nota(x));
    if (por.length < e.n) return null;
    const s = giro % Math.max(1, Math.floor(por.length / e.n)) * e.n;
    const ls = Array.from({ length: e.n }, (_, i) => por[(s + i) % por.length]).sort((x, y) => new Date(x.g.t) - new Date(y.g.t));
    ls.va = giro % Math.max(1, Math.floor(por.length / e.n)) + 1; ls.de = Math.max(1, Math.floor(por.length / e.n));
    return ls;
  }
  const junta = ls => ls.reduce((a, o) => a * o.p, 1);
  // Monto prudente: un cuarto de Kelly, tope 2% de la banca y lo que queda de la semana.
  function monto(p, c, banca, queda) { const e = p * c - 1; if (e < EXTRA - 1 - 1e-9) return 0; return Math.max(0, Math.floor(Math.min(banca * Math.min(.02, e / (c - 1) / 4), queda) / 100) * 100); }
  return { num, dec, lin, minimo, de100, preguntas, veredicto, opciones, ESTILOS, combinada, junta, monto, goles };
})();
if (typeof module !== "undefined") module.exports = Modelo;
