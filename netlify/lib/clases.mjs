// Clases en vivo: inscripción con pago, enlace personal a la sala y recordatorios.
// Las clases las creas en el panel (contenido "clases"); las inscritas se guardan en el almacén "clases".
import crypto from "node:crypto";
import { deps, minutos, ahoraLocal, cuandoCliente, partesCliente, fechaBonita, horaBonita, texto, zonaValida } from "./comun.mjs";
import { avisosDeps, plantilla, nombreNegocio, esc, avisarme } from "./avisos.mjs";

export const stC = () => deps.store("clases");
export const leerClases = async (origen) => (await deps.contenido(origen, "clases")) || { lista: [] };
export async function buscarClase(origen, id) { return ((await leerClases(origen)).lista || []).find((c) => c.id === id) || null; }
// La sala abre 30 minutos antes y se cierra 30 minutos después de terminar.
export function estadoClase(c, ahora = ahoraLocal()) {
  const ini = minutos(c.fecha, c.hora || "19:00");
  if (ahora.min < ini - 30) return "proximo";
  if (ahora.min <= ini + (c.duracion || 90) + 30) return "envivo";
  return "pasado";
}
export async function inscritas(id) {
  const { blobs } = await stC().list({ prefix: `i/${id}/` });
  const l = await Promise.all(blobs.map((b) => stC().get(b.key, { type: "json" })));
  return l.filter(Boolean).sort((a, b) => String(a.creada).localeCompare(String(b.creada)));
}
export const enlacePdf = (c, ins, o) => `${o}/api/clase/pdf?c=${encodeURIComponent(c.id)}&t=${encodeURIComponent(ins.token)}`;
export const enlaceClase = (c, ins, o) => `${o}/sala.html?c=${encodeURIComponent(c.id)}&t=${encodeURIComponent(ins.token)}`;
export const lugaresLibres = async (c) => Math.max(0, (c.cupo || 20) - (await inscritas(c.id)).length);

export async function correoClase(tipo, c, ins, origen) {
  const negocio = await nombreNegocio(), url = enlaceClase(c, ins, origen), cuando = cuandoCliente(c.fecha, c.hora, ins.zona), pc = partesCliente(c.fecha, c.hora, ins.zona);
  const titulos = { confirmada: "¡Ya estás inscrita en la clase! 🌸", dia: "Mañana es nuestra clase 🌸", hora: "Nuestra clase empieza pronto 🌸" };
  const parrafos = [
    tipo === "confirmada" ? `Hola ${esc(ins.nombre)}, gracias por inscribirte en <b>${esc(c.titulo)}</b>. Tu pago quedó confirmado.` : `Hola ${esc(ins.nombre)}, te recuerdo nuestra clase <b>${esc(c.titulo)}</b>.`,
    `📅 <b>${esc(cuando)}</b> · dura unos ${c.duracion || 90} minutos.`,
    "Entras con el botón de abajo: es tu enlace personal, no lo compartas. La sala se abre 30 minutos antes. Funciona desde tu teléfono o tu computadora, sin instalar nada; solo permite la cámara y el micrófono.",
    ...(c.materiales && tipo !== "hora" ? [`<b>Ten listo para la clase:</b><br>${esc(c.materiales).replace(/\n/g, "<br>")}`] : []),
    ...(c.pdf && tipo === "confirmada" ? [`📄 <b>Tu guía de la clase:</b> <a href="${esc(enlacePdf(c, ins, origen))}" style="color:#24407f;font-weight:bold">descárgala aquí</a>.`] : []),
  ];
  const html = plantilla({ negocio, titulo: titulos[tipo] || titulos.confirmada, parrafos, boton: { texto: "Entrar a la clase", url }, pie: `Guarda este correo. Si el botón no abre, copia y pega este enlace en Safari o Chrome:<br><span style="word-break:break-all">${esc(url)}</span>` });
  const asunto = tipo === "confirmada" ? `Tu inscripción: ${c.titulo} · ${pc.fecha}, ${pc.hora}` : `${tipo === "dia" ? "Mañana" : "Hoy"}: ${c.titulo} · ${pc.hora}`;
  try { await avisosDeps.enviarCorreo({ to: ins.email, subject: asunto, text: `${c.titulo}\n${cuando}\n\nEntra a la clase con tu enlace personal: ${url}${c.materiales ? `\n\nTen listo: ${c.materiales}` : ""}${c.pdf && tipo === "confirmada" ? `\n\nTu guía de la clase (PDF): ${enlacePdf(c, ins, origen)}` : ""}`, html, nombre: negocio, replyTo: process.env.AVISOS_EMAIL || process.env.GMAIL_USER }); return true; }
  catch (e) { console.error("correo clase", e.message); return false; }
}

// Después del pago (webhook o al volver de Stripe): inscribe una sola vez, manda su enlace y te avisa.
export async function confirmarClase(s, origen) {
  const m = s && s.metadata || {};
  if (m.tipo !== "clase" || s.payment_status !== "paid") return null;
  const lock = await stC().setJSON(`s/${s.id}`, { clase: m.clase, en: deps.ahora().toISOString() }, { onlyIfNew: true });
  if (lock && lock.modified === false) {
    const ya = await stC().get(`s/${s.id}`, { type: "json" });
    return ya && ya.token ? await stC().get(`i/${ya.clase}/${ya.token}`, { type: "json" }) : null;
  }
  const c = await buscarClase(origen, m.clase);
  const ins = { token: crypto.randomBytes(16).toString("base64url"), clase: m.clase, titulo: c ? c.titulo : m.titulo, nombre: texto(m.nombre, 80), email: texto(m.email, 120).toLowerCase(), telefono: texto(m.telefono, 30), zona: zonaValida(m.zona), pagado: (s.amount_total || 0) / 100, sesion: s.id, creada: deps.ahora().toISOString() };
  await stC().setJSON(`i/${ins.clase}/${ins.token}`, ins);
  await stC().setJSON(`s/${s.id}`, { clase: ins.clase, token: ins.token, en: ins.creada });
  if (c) await correoClase("confirmada", c, ins, origen);
  const n = c ? (await inscritas(c.id)).length : 0;
  await avisarme({ titulo: "🌸 Nueva inscripción a tu clase", cuerpo: `${ins.nombre} se inscribió en ${ins.titulo}${c ? ` (${fechaBonita(c.fecha)}, ${horaBonita(c.hora)})` : ""}. Pagó $${ins.pagado}.${c ? ` Van ${n} de ${c.cupo}.` : ""}`, url: "/admin/#/clases", origen });
  return ins;
}

// Cada hora: recordatorio un día antes y una hora antes a cada inscrita.
export async function recordarClases(origen = process.env.URL || "") {
  const ahora = ahoraLocal(), hechos = [];
  for (const c of (await leerClases(origen)).lista || []) {
    if (!c.fecha) continue;
    const faltan = minutos(c.fecha, c.hora || "19:00") - ahora.min;
    const tipo = faltan >= 20 * 60 && faltan <= 28 * 60 ? "dia" : faltan >= 20 && faltan <= 90 ? "hora" : "";
    if (!tipo) continue;
    const k = `r/${c.id}`, r = (await stC().get(k, { type: "json" })) || {};
    if (r[tipo]) continue;
    r[tipo] = deps.ahora().toISOString(); await stC().setJSON(k, r);
    const l = await inscritas(c.id);
    for (const ins of l) await correoClase(tipo, c, ins, origen);
    hechos.push(`clase ${c.id} ${tipo} (${l.length})`);
  }
  return hechos;
}
