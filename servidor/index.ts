// Función "apuestas-actualizar". Trabaja siempre como el usuario que entró: solo ve y toca sus filas de apuestas_*.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { LIGAS, anotar, cierre, consenso, enVivo, verificado } from "./nucleo.js";

const API = "https://api.the-odds-api.com/v4/sports";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const sale = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const HORA = 3600e3, DIA = 24 * HORA;
const diaAR = (t: number) => new Date(t - 3 * HORA).toISOString().slice(0, 10);
class Corte extends Error {}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const auth = req.headers.get("Authorization") || "";
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u } = await db.auth.getUser(auth.replace(/^Bearer /i, ""));
  if (!u?.user) return sale({ error: "sesion" }, 401);
  const uid = u.user.id, ahora = Date.now(), iso = (t: number) => new Date(t).toISOString().slice(0, 19) + "Z";
  try {
    const { forzar, vivo } = await req.json().catch(() => ({ forzar: false }));
    const { data: aj, error: e0 } = await db.from("apuestas_ajustes").select("llave,ultima,ultimos_resultados,ultimas_combinadas,intento,creditos,ultimo_vivo").eq("user_id", uid).maybeSingle();
    if (e0) throw e0;
    if (!aj?.llave) return sale({ estado: "sin_llave" });
    let creditos: number | null = aj.creditos;
    const pedir = async (ruta: string, q: Record<string, string> = {}) => {
      const r = await fetch(`${API}${ruta}?${new URLSearchParams({ apiKey: aj.llave, ...q })}`, { signal: AbortSignal.timeout(15000) })
        .catch(() => { throw new Error("la fuente no responde"); }); // el error original puede traer la llave en la dirección
      const c = r.headers.get("x-requests-remaining"); if (c !== null) creditos = Math.floor(+c);
      if (r.status === 401) { const j = await r.json().catch(() => ({})); throw new Corte(j.error_code === "OUT_OF_USAGE_CREDITS" ? "sin_creditos" : "llave_mala"); }
      if (!r.ok) throw new Error("fuente " + r.status);
      return r.json();
    };
    if (vivo) { // solo cuando se pide: 3 consultas por liga que esté jugando
      if (aj.ultimo_vivo && ahora - +new Date(aj.ultimo_vivo) < 45e3) return sale({ estado: "espera" });
      const { data: jug, error } = await db.from("apuestas_tablero").select("ext,deporte,liga").not("ext", "is", null).lt("empieza", iso(ahora)).gt("empieza", iso(ahora - 3.5 * HORA));
      if (error) throw error;
      const ligas = [...new Set((jug || []).map((x: any) => x.deporte))].filter((s: any) => s in LIGAS) as string[];
      if (!ligas.length) return sale({ estado: "sin_vivo", creditos });
      await db.from("apuestas_ajustes").update({ ultimo_vivo: new Date(ahora).toISOString() }).eq("user_id", uid);
      const lista: unknown[] = []; let corte = "", mal = 0;
      for (const s of ligas) try {
        const ev = await pedir(`/${s}/odds`, { regions: "eu", oddsFormat: "decimal", markets: "h2h,totals", commenceTimeTo: iso(ahora) });
        if (!ev.length) continue;
        const tanteo = new Map((await pedir(`/${s}/scores/`)).map((g: any) => [g.id, g]));
        for (const g of ev) {
          const datos = enVivo(g, Date.now()), t: any = tanteo.get(g.id), n = (x: string) => t?.scores?.find((y: any) => y.name === x)?.score;
          if (t?.completed) continue;
          lista.push({ ext: g.id, deporte: s, liga: LIGAS[s as keyof typeof LIGAS], a: g.home_team, h: g.away_team, t: g.commence_time, tanteo: n(g.home_team) == null ? null : [n(g.home_team), n(g.away_team)], datos });
        }
      } catch (e) { if (e instanceof Corte) { corte = e.message; break; } console.error("vivo", s, (e as Error).message); mal++; }
      await db.from("apuestas_ajustes").update({ creditos }).eq("user_id", uid);
      if (corte) return sale({ estado: corte, creditos });
      return sale({ estado: mal === ligas.length ? "error" : "ok", lista, creditos, at: new Date().toISOString() });
    }
    if (aj.intento && ahora - +new Date(aj.intento) < 60e3) return sale({ estado: "espera" });

    const edad = aj.ultima ? ahora - +new Date(aj.ultima) : Infinity;
    const tocaCuotas = forzar ? edad > 10 * 60e3 : !aj.ultima || diaAR(+new Date(aj.ultima)) !== diaAR(ahora);
    const { data: pend, error: e1 } = await db.from("apuestas_registro").select("id,patas,empieza").eq("resultado", "pendiente").is("borrada", null).not("patas", "is", null).lt("empieza", iso(ahora - 2 * HORA)).gt("empieza", iso(ahora - 4 * DIA));
    if (e1) throw e1;
    const edadR = aj.ultimos_resultados ? ahora - +new Date(aj.ultimos_resultados) : Infinity;
    const tocaRes = !!pend?.length && edadR > (forzar ? 10 * 60e3 : 6 * HORA);
    // Las combinadas que propuso la app se revisan cada dos días, para gastar menos consultas.
    const { data: prop, error: e2 } = await db.from("apuestas_combinadas").select("id,patas,empieza").eq("resultado", "pendiente").lt("empieza", iso(ahora - 2 * HORA)).gt("empieza", iso(ahora - 4 * DIA));
    if (e2) throw e2;
    const edadC = aj.ultimas_combinadas ? ahora - +new Date(aj.ultimas_combinadas) : Infinity;
    const viejas = !!prop?.some((p: any) => +new Date(p.empieza) < ahora - 30 * HORA); // si no, se pierde el resultado
    const tocaProp = !!prop?.length && (aj.creditos ?? 500) > 30 && (forzar ? edadC > 6 * HORA : edadC > 44 * HORA || (viejas && edadC > 20 * HORA));
    if (!tocaCuotas && !tocaRes && !tocaProp) return sale({ estado: "al_dia", creditos: aj.creditos });
    await db.from("apuestas_ajustes").update({ intento: new Date(ahora).toISOString() }).eq("user_id", uid);

    const fallas: string[] = [], cambios: Record<string, unknown> = {}; let partidos = 0, cerradas = 0, corte = "";
    try {
      if (tocaRes || tocaProp) {
        const deportes = [...new Set([...(tocaRes ? pend! : []), ...(tocaProp ? prop! : [])].flatMap(p => p.patas.filter((q: any) => !q.r).map((q: any) => q.s)))].filter(s => s in LIGAS), finales = new Map<string, number[]>();
        let bien = true;
        for (const s of deportes) try {
          for (const g of await pedir(`/${s}/scores/`, { daysFrom: "3" })) {
            const t = (n: string) => g.scores?.find((x: any) => x.name === n)?.score;
            const f = [t(g.home_team), t(g.away_team)];
            if (g.completed && f.every(x => x !== undefined && x !== null && x !== "")) finales.set(g.id, f.map(Number));
          }
        } catch (e) { if (e instanceof Corte) throw e; bien = false; fallas.push("resultados de " + LIGAS[s as keyof typeof LIGAS]); }
        for (const [tabla, lista] of [["apuestas_registro", pend!], ["apuestas_combinadas", prop!]] as const) for (const p of lista) {
          const patas = anotar(p.patas, finales), r = cierre(patas);
          if (!r && JSON.stringify(patas) === JSON.stringify(p.patas)) continue;
          const mia = tabla === "apuestas_registro";
          const { error } = await db.from(tabla).update({ patas, ...(r ? { resultado: r, cerrada: new Date().toISOString(), ...(mia ? { automatica: true } : {}) } : {}) }).eq("id", p.id).eq("resultado", "pendiente");
          if (!error && r && mia) cerradas++;
        }
        if (bien && tocaProp) cambios.ultimas_combinadas = new Date().toISOString();
        if (bien && tocaRes) cambios.ultimos_resultados = new Date().toISOString();
      }
      if (tocaCuotas) {
        const activos = new Set((await pedir("/")).filter((s: any) => s.active).map((s: any) => s.key)); // no gasta créditos
        const { data: hay } = await db.from("apuestas_tablero").select("liga").not("ext", "is", null).gt("empieza", iso(ahora));
        const con = new Set((hay || []).map(x => x.liga));
        for (const [s, liga] of Object.entries(LIGAS)) {
          if (!activos.has(s)) continue;
          try {
            // Mirar la agenda es gratis: si la liga no juega en 3 días y ya está cargada, se ahorra la consulta.
            const ag = await pedir(`/${s}/events`, { commenceTimeFrom: iso(ahora), commenceTimeTo: iso(ahora + 8 * DIA) });
            if (!ag.length || (con.has(liga) && !ag.some((g: any) => +new Date(g.commence_time) < ahora + 3 * DIA))) continue;
            const nba = s === "basketball_nba";
            const ev = await pedir(`/${s}/odds`, { regions: "eu", oddsFormat: "decimal", markets: nba ? "h2h,spreads,totals" : "h2h,totals", commenceTimeFrom: iso(ahora), commenceTimeTo: iso(ahora + (nba ? 3 : 8) * DIA) });
            const filas = ev.map((g: any) => ({ g, datos: consenso(g) })).filter((x: any) => x.datos).map(({ g, datos }: any) => ({ user_id: uid, ext: g.id, deporte: s, liga, local: g.home_team, visita: g.away_team, empieza: g.commence_time, datos, actualizado: new Date().toISOString() }));
            if (!filas.length) continue;
            // Lo verificado hoy se conserva al actualizar de nuevo.
            const { data: antes } = await db.from("apuestas_tablero").select("ext,datos").eq("liga", liga).gt("empieza", iso(ahora));
            const V = new Map((antes || []).map((x: any) => [x.ext, x.datos?.v])); filas.forEach((f: any) => { const v = V.get(f.ext); if (v && ahora - +new Date(v.at) < 12 * HORA) f.datos.v = v; });
            const { error } = await db.from("apuestas_tablero").upsert(filas, { onConflict: "user_id,ext" });
            if (error) throw error;
            // Los partidos cargados a mano se reemplazan por los automáticos.
            await db.from("apuestas_tablero").delete().eq("user_id", uid).eq("liga", liga).is("ext", null);
            partidos += filas.length;
          } catch (e) { if (e instanceof Corte) throw e; console.error(liga, (e as Error).message); fallas.push(liga); }
        }
        // Con lo que sobra del mes se verifican goles y ambos marcan de los partidos más cercanos (2 consultas cada uno).
        try {
          const h = new Date(ahora - 3 * HORA), dias = new Date(h.getUTCFullYear(), h.getUTCMonth() + 1, 0).getDate() - h.getUTCDate();
          const cupo = Math.min(6, Math.floor(((creditos ?? 0) - 14 * dias - 20) / 2));
          const { data: prox } = await db.from("apuestas_tablero").select("id,ext,deporte,datos").not("ext", "is", null).gt("empieza", iso(ahora)).lt("empieza", iso(ahora + 40 * HORA)).order("empieza");
          const faltan = (prox || []).filter((x: any) => x.deporte !== "basketball_nba" && !x.datos.v).slice(0, Math.max(0, cupo));
          for (const x of faltan) {
            const v = verificado(await pedir(`/${x.deporte}/events/${x.ext}/odds`, { regions: "eu", oddsFormat: "decimal", markets: "alternate_totals,btts" }));
            if (v) await db.from("apuestas_tablero").update({ datos: { ...x.datos, v: { ...v, at: new Date().toISOString() } } }).eq("id", x.id);
          }
        } catch (e) { if (e instanceof Corte) throw e; console.error("verificar", (e as Error).message); } // si falla, queda la estimación
        if (partidos || !fallas.length) cambios.ultima = new Date().toISOString();
      }
    } catch (e) { if (!(e instanceof Corte)) throw e; corte = e.message; }
    await db.from("apuestas_ajustes").update({ ...cambios, creditos, intento: null }).eq("user_id", uid);
    if (corte) return sale({ estado: corte, cerradas, partidos, creditos });
    return sale({ estado: "ok", partidos, cerradas, creditos, fallas });
  } catch (e) {
    console.error((e as Error).message); // nunca se registra la llave
    await db.from("apuestas_ajustes").update({ intento: null }).eq("user_id", uid);
    return sale({ estado: "error" }, 500);
  }
});
