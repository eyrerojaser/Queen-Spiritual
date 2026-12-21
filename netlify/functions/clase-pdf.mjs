// Guía en PDF de una clase: solo la descargan las inscritas, con su enlace personal.
import { deps, manejar, origen, texto, Fallo } from "../lib/comun.mjs";
import { buscarClase, stC } from "../lib/clases.mjs";

export default manejar(async (req) => {
  const u = new URL(req.url), c = await buscarClase(origen(req), texto(u.searchParams.get("c"), 60)), t = texto(u.searchParams.get("t"), 40);
  const ins = c && /^[\w-]{10,40}$/.test(t) ? await stC().get(`i/${c.id}/${t}`, { type: "json" }) : null;
  if (!c || !ins) throw new Fallo(404, "Este enlace no es válido. Revisa el correo de tu inscripción.");
  if (!c.pdf) throw new Fallo(404, "Esta clase todavía no tiene guía en PDF.");
  const a = await deps.abrirArchivo(c.pdf);
  if (!a) throw new Fallo(404, "No encontré la guía. Escríbeme y te la envío.");
  const nombre = (c.archivoNombre || c.titulo || "guia").replace(/\.pdf$/i, "").normalize("NFD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-") || "guia";
  return new Response(a.cuerpo, { headers: { "content-type": "application/pdf", "content-length": String(a.tamano), "content-disposition": `attachment; filename="${nombre}.pdf"`, "cache-control": "private, no-store" } });
});
export const config = { path: "/api/clase/pdf" };
