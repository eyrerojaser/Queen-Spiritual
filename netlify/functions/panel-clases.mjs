// Panel: inscritas de cada clase, entrar como anfitriona, reenviar enlaces y avisar a todas.
import { json, manejar, origen, texto, Fallo } from "../lib/comun.mjs";
import { requireAdmin } from "../lib/panel.mjs";
import { buscarClase, inscritas, correoClase, enlaceClase, estadoClase, stC } from "../lib/clases.mjs";
import { salaDeClase, asegurarRoom, tokenDaily } from "../lib/sala.mjs";

export default manejar(async (req) => {
  await requireAdmin(req);
  const o = origen(req), u = new URL(req.url);
  if (req.method === "GET") {
    const c = await buscarClase(o, texto(u.searchParams.get("c"), 60));
    if (!c) throw new Fallo(404, "No encontré esa clase. Guárdala primero.");
    const l = await inscritas(c.id);
    const r = { clase: c, estado: estadoClase(c), enlace: `${o}/clases.html?c=${encodeURIComponent(c.id)}`, inscritas: l.map((i) => ({ nombre: i.nombre, email: i.email, telefono: i.telefono, pagado: i.pagado, creada: i.creada, token: i.token, enlace: enlaceClase(c, i, o) })) };
    if (u.searchParams.get("entrar")) { const s = await salaDeClase(c); await asegurarRoom(s); r.sala = { url: s.url, token: await tokenDaily(s, { duena: true, nombre: "Queen" }), id: s.id }; }
    return json(r);
  }
  const b = await req.json().catch(() => ({}));
  const c = await buscarClase(o, texto(b.c, 60));
  if (!c) throw new Fallo(404, "No encontré esa clase.");
  if (b.accion === "reenviar") {
    const ins = await stC().get(`i/${c.id}/${texto(b.token, 40)}`, { type: "json" });
    if (!ins) throw new Fallo(404, "No encontré esa inscripción.");
    if (!(await correoClase("confirmada", c, ins, o))) throw new Fallo(502, "No se pudo mandar el correo. Revisa Cuenta → Correos.");
    return json({ ok: true });
  }
  if (b.accion === "recordar") {
    const l = await inscritas(c.id); let n = 0;
    for (const i of l) if (await correoClase("dia", c, i, o)) n++;
    return json({ ok: true, enviados: n, total: l.length });
  }
  throw new Fallo(400, "Acción no válida.");
});
export const config = { path: "/api/panel/clases" };
