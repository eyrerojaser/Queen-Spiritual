// Entrar a una clase en vivo con el enlace personal de cada inscrita.
import { json, manejar, origen, texto, Fallo, cuandoCliente } from "../lib/comun.mjs";
import { buscarClase, estadoClase, stC } from "../lib/clases.mjs";
import { salaDeClase, asegurarRoom, tokenDaily, estadoSala } from "../lib/sala.mjs";

export default manejar(async (req) => {
  const u = new URL(req.url), id = texto(u.searchParams.get("c"), 60), t = texto(u.searchParams.get("t"), 40);
  const c = await buscarClase(origen(req), id);
  const ins = c && /^[\w-]{10,40}$/.test(t) ? await stC().get(`i/${c.id}/${t}`, { type: "json" }) : null;
  if (!c || !ins) throw new Fallo(404, "Este enlace no es válido. Revisa el correo de tu inscripción.");
  const estado = estadoClase(c);
  const base = { nombre: ins.nombre, tema: c.titulo, fecha: c.fecha, hora: c.hora, estado, clase: true, pdf: c.pdf ? `/api/clase/pdf?c=${encodeURIComponent(c.id)}&t=${encodeURIComponent(t)}` : "" };
  if (!u.searchParams.get("entrar")) return json(base);
  if (estado === "proximo") throw new Fallo(409, `La sala se abre 30 minutos antes de la clase (${cuandoCliente(c.fecha, c.hora, ins.zona)}).`);
  if (estado === "pasado") throw new Fallo(410, "Esta clase ya terminó. ¡Gracias por acompañarme! 🌸");
  const s = await salaDeClase(c);
  if (estadoSala(s) === "terminada") throw new Fallo(410, "Esta clase ya terminó. ¡Gracias por acompañarme! 🌸");
  await asegurarRoom(s);
  return json({ ...base, url: s.url, token: await tokenDaily(s, { duena: false, nombre: ins.nombre }) });
});
export const config = { path: "/api/clase/sala" };
