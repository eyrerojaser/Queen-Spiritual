// Clases en vivo: información pública, inscripción con pago y confirmación al volver de Stripe.
import { deps, json, manejar, origen, texto, Fallo, cuandoCliente, zonaValida } from "../lib/comun.mjs";
import { leerClases, buscarClase, estadoClase, lugaresLibres, confirmarClase } from "../lib/clases.mjs";

const publica = async (c) => ({ id: c.id, titulo: c.titulo, descripcion: c.descripcion, materiales: c.materiales, foto: c.foto, fecha: c.fecha, hora: c.hora, duracion: c.duracion, precio: c.precio, cupo: c.cupo, libres: await lugaresLibres(c), estado: estadoClase(c) });

export default manejar(async (req) => {
  const o = origen(req), u = new URL(req.url);
  if (req.method === "GET") {
    const ok = u.searchParams.get("ok");
    if (ok) {
      if (!/^cs_[\w]+$/.test(ok)) throw new Fallo(400, "Enlace no válido.");
      const s = await deps.stripe().checkout.sessions.retrieve(ok);
      const ins = await confirmarClase(s, o);
      if (!ins) return json({ listo: false });
      return json({ listo: true, nombre: ins.nombre, email: ins.email, titulo: ins.titulo });
    }
    const doc = await leerClases(o), id = u.searchParams.get("c");
    const lista = (doc.lista || []).filter((c) => c.visible !== false && (id ? c.id === id : estadoClase(c) !== "pasado"));
    return json({ intro: doc.intro || "", clases: await Promise.all(lista.map(publica)) });
  }
  if (req.method !== "POST") throw new Fallo(405, "Método no permitido.");
  const b = await req.json().catch(() => ({}));
  const c = await buscarClase(o, texto(b.c, 60));
  if (!c || c.visible === false) throw new Fallo(404, "No encontré esa clase.");
  if (estadoClase(c) === "pasado") throw new Fallo(410, "Esta clase ya pasó.");
  const nombre = texto(b.nombre, 80), email = texto(b.email, 120).toLowerCase(), telefono = texto(b.telefono, 30);
  if (!nombre) throw new Fallo(400, "Escribe tu nombre.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) throw new Fallo(400, "Escribe un correo válido: ahí te llega tu enlace para entrar.");
  if ((await lugaresLibres(c)) <= 0) throw new Fallo(409, "Ya no quedan lugares en esta clase. Escríbeme y te aviso de la próxima.");
  const zona = zonaValida(b.zona);
  const s = await deps.stripe().checkout.sessions.create({
    mode: "payment", locale: "es", customer_email: email,
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: Math.round(c.precio * 100), product_data: { name: `${c.titulo} · ${cuandoCliente(c.fecha, c.hora, zona)}` } } }],
    metadata: { tipo: "clase", clase: c.id, titulo: c.titulo.slice(0, 120), nombre, email, telefono, zona },
    expires_at: Math.floor(deps.ahora().getTime() / 1000) + 31 * 60,
    success_url: `${o}/clases.html?c=${encodeURIComponent(c.id)}&ok={CHECKOUT_SESSION_ID}`,
    cancel_url: `${o}/clases.html?c=${encodeURIComponent(c.id)}&cancelado=1`,
  });
  return json({ url: s.url });
});
export const config = { path: "/api/clase" };
