// Cuentas del servidor, sin red ni base: se pueden probar solas.
export const LIGAS = {
  soccer_epl: "Inglaterra", soccer_spain_la_liga: "España", soccer_italy_serie_a: "Italia",
  soccer_argentina_primera_division: "Argentina", soccer_germany_bundesliga: "Alemania",
  soccer_france_ligue_one: "Francia", basketball_nba: "NBA"
};
const MIN_CASAS = 3, RARA = 1.1; // una cuota 10% arriba de lo justo suele ser un error de la casa
const mediana = a => { const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const r4 = n => Math.round(n * 1e4) / 1e4;

// Saca la comisión de la casa (método de la potencia): busca k para que las chances sumen 1.
export function limpiar(cuotas) {
  if (!cuotas.every(c => c > 1)) return null;
  const q = cuotas.map(c => 1 / c), s = q.reduce((a, b) => a + b, 0);
  if (s < .97 || s > 1.25) return null;
  let a = .5, b = 2;
  for (let i = 0; i < 50; i++) { const k = (a + b) / 2; q.reduce((t, x) => t + x ** k, 0) > 1 ? a = k : b = k; }
  const p = q.map(x => x ** ((a + b) / 2)), t = p.reduce((x, y) => x + y, 0);
  return p.map(x => x / t);
}
// filas = cuotas de cada casa, en el mismo orden. Devuelve la chance promedio y la mejor cuota creíble.
function juntar(filas) {
  const ps = filas.map(limpiar), ok = filas.filter((_, i) => ps[i]), lp = ps.filter(Boolean);
  if (lp.length < MIN_CASAS) return null;
  const m = lp[0].map((_, i) => mediana(lp.map(p => p[i]))), t = m.reduce((a, b) => a + b, 0), p = m.map(x => x / t);
  return { p, n: lp.length, mejor: p.map((x, i) => Math.max(0, ...ok.map(f => f[i]).filter(c => c * x <= RARA)) || null) };
}
const precio = (mk, nombre, punto) => mk.outcomes.find(o => o.name === nombre && (punto === undefined || o.point === punto))?.price;
function masUsada(ls, preferida) {
  if (preferida !== undefined && ls.filter(l => l === preferida).length >= MIN_CASAS) return preferida;
  const n = new Map(); ls.forEach(l => n.set(l, (n.get(l) || 0) + 1));
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
}
// Mercados que se piden partido por partido: goles con otras líneas y ambos marcan.
export function verificado(ev) {
  const de = k => (ev.bookmakers || []).map(b => b.markets.find(m => m.key === k)).filter(Boolean), v = { m: {}, n: 99 };
  const suma = (k, filas) => { const j = juntar(filas); if (!j) return; v[k] = r4(j.p[0]); v.n = Math.min(v.n, j.n); j.mejor.forEach((c, i) => { if (c) v.m[k + i] = c; }); };
  const alt = de("alternate_totals"); for (const [k, l] of [["ga", 1.5], ["g", 2.5], ["gc", 3.5]]) suma(k, alt.map(m => [precio(m, "Over", l) || 0, precio(m, "Under", l) || 0]));
  suma("b", de("btts").map(m => [precio(m, "Yes") || 0, precio(m, "No") || 0]));
  return v.n === 99 ? null : v;
}
// En vivo: solo cuentan los precios vistos hace menos de 4 minutos.
export function enVivo(ev, ahora) {
  const f = m => !m.last_update || ahora - +new Date(m.last_update) < 240e3;
  return consenso({ ...ev, bookmakers: (ev.bookmakers || []).map(b => ({ ...b, markets: b.markets.filter(f) })) }, true);
}
export function consenso(ev, vivo) {
  const fut = ev.sport_key !== "basketball_nba", L = ev.home_team, V = ev.away_team;
  const de = k => (ev.bookmakers || []).map(b => b.markets.find(m => m.key === k)).filter(Boolean);
  const x = juntar(de("h2h").map(m => (fut ? [L, "Draw", V] : [L, V]).map(n => precio(m, n) || 0)));
  if (!x) return null;
  const mejor = {}, pone = (k, j) => j.mejor.forEach((c, i) => { if (c) mejor[k + i] = c; });
  pone("x", x);
  const tot = de("totals"), medio = l => Math.abs(l % 1) === .5;
  let ls = tot.map(m => m.outcomes[0]?.point).filter(l => Number.isFinite(l)); if (fut) ls = ls.filter(medio);
  const tl = masUsada(ls, fut && !vivo ? 2.5 : undefined);
  const t = tl === undefined ? null : juntar(tot.map(m => [precio(m, "Over", tl) || 0, precio(m, "Under", tl) || 0]));
  if (fut) {
    const d = { tipo: "fut", p: x.p.map(r4), n: x.n, m: mejor };
    if (t) { d.g = r4(t.p[0]); d.gl = tl; if (tl === 2.5 || vivo) pone("g", t); }
    return d;
  }
  const sp = de("spreads"), hl = masUsada(sp.map(m => m.outcomes.find(o => o.name === L)?.point).filter(l => Number.isFinite(l)));
  const h = hl === undefined ? null : juntar(sp.map(m => [precio(m, L, hl) || 0, precio(m, V, -hl) || 0]));
  const d = { tipo: "nba", ml: r4(x.p[0]), n: x.n, m: mejor };
  if (h) { d.hc = [hl, r4(h.p[0])]; pone("hc", h); }
  if (t) { d.to = [tl, r4(t.p[0])]; pone("to", t); }
  return d;
}

// Resultado de una parte de la apuesta: "g" ganó, "p" perdió, "a" se devuelve, null no se sabe.
export function parte(q, [l, v]) {
  const signo = (d, i) => d === 0 ? "a" : (d > 0) === (i === 0) ? "g" : "p", si = b => b ? "g" : "p";
  if (q.k === "x") return q.d === "nba" ? signo(l - v, q.i) : si([l > v, l === v, l < v][q.i]);
  if (q.k === "dc") return si([l >= v, l !== v, l <= v][q.i]);
  if (q.k === "b") return si((l > 0 && v > 0) === (q.i === 0));
  if (!Number.isFinite(q.l) || !Number.isInteger(q.l * 2)) return null;
  if (q.k === "hc") return signo(l + q.l - v, q.i);
  if (["g", "ga", "gc", "to"].includes(q.k)) return signo(l + v - q.l, q.i);
  return null;
}
// Anota en cada parte cómo salió y el marcador. Lo ya anotado se conserva.
export function anotar(patas, finales) {
  return patas.map(q => { const f = !q.r && finales.get(q.ext), r = f && parte(q, f); return r ? { ...q, r, f: f.join("-") } : q; });
}
export function cierre(patas) {
  const r = patas.map(q => q.r || null);
  if (r.includes("p")) return "perdida";
  if (r.includes(null)) return null;
  if (r.every(x => x === "a")) return "anulada";
  return r.includes("a") ? null : "ganada"; // combinada con una parte devuelta: la cuota cambia, se cierra a mano
}
