// Panel /admin: lee y guarda las noticias de noticias.js haciendo commits en GitHub; Vercel republica la web sola.
// Variables en Vercel: ADMIN_PASSWORD (la contraseña del panel) y GITHUB_TOKEN (token fine-grained con
// "Contents: read and write" solo sobre este repo).
const crypto = require("crypto");

const REPO = "diegodepor3-arch/Ural-web-";
const RAMA = "main";
const ARCHIVO = "noticias.js";
const CABECERA = "// Lo escribe el panel /admin (api/noticias.js) con un commit. Mejor no editarlo a mano.\nconst NOTICIAS_ADMIN = ";
const MAX_FOTO = 3 * 1024 * 1024;

const hash = (s) => crypto.createHash("sha256").update(String(s)).digest();
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function autorizado(req) {
  const clave = process.env.ADMIN_PASSWORD;
  const dada = (req.headers.authorization || "").replace(/^Bearer /, "");
  return Boolean(clave && dada) && crypto.timingSafeEqual(hash(clave), hash(dada));
}

async function github(ruta, opciones = {}) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${ruta}`, {
    ...opciones,
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json", "User-Agent": "ural-admin" },
  });
  const datos = await r.json().catch(() => ({}));
  return { estado: r.status, datos };
}

async function leer() {
  const { estado, datos } = await github(`${ARCHIVO}?ref=${RAMA}`);
  if (estado === 404) return { noticias: [], sha: undefined };
  if (estado !== 200) throw new Error(`GitHub respondió ${estado} al leer las noticias`);
  const texto = Buffer.from(datos.content, "base64").toString("utf8");
  const json = texto.slice(texto.indexOf("=") + 1).trim().replace(/;$/, "");
  return { noticias: JSON.parse(json), sha: datos.sha };
}

const subir = (ruta, contenido, mensaje, sha) => github(ruta, {
  method: "PUT",
  body: JSON.stringify({ message: mensaje, content: Buffer.from(contenido).toString("base64"), branch: RAMA, sha }),
});

// Aplica `cambio` a la lista y la sube; si otro commit se cuela entre medias (409), lo reintenta una vez sobre lo nuevo.
async function escribir(cambio, mensaje) {
  for (let intento = 0; intento < 2; intento++) {
    const { noticias, sha } = await leer();
    const nuevas = cambio(noticias);
    nuevas.sort((a, b) => b.fecha.localeCompare(a.fecha));
    const { estado } = await subir(ARCHIVO, `${CABECERA}${JSON.stringify(nuevas, null, 1)};\n`, mensaje, sha);
    if (estado === 200 || estado === 201) return nuevas;
    if (estado !== 409 && estado !== 422) throw new Error(`GitHub respondió ${estado} al guardar`);
  }
  throw new Error("Otro cambio se cruzó al guardar; vuelve a intentarlo");
}

const slug = (s) => String(s).toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
const texto = (v, max) => (typeof v === "string" ? v.trim() : "").slice(0, max);

function validar(n) {
  const titulo = texto(n.titulo, 160), cuerpo = texto(n.cuerpo, 20000), fecha = texto(n.fecha, 10);
  if (!titulo) return { error: "Falta el título." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || isNaN(Date.parse(fecha))) return { error: "La fecha no es válida." };
  if (!cuerpo) return { error: "Falta el texto de la noticia." };
  const resumen = texto(n.resumen, 300) || (cuerpo.length > 160 ? `${cuerpo.slice(0, 157).trim()}…` : cuerpo);
  return { titulo, fecha, resumen, cuerpo, publicada: n.publicada !== false };
}

function fotoJpeg(f) {
  if (!f || typeof f.datos !== "string") return null;
  const bytes = Buffer.from(f.datos, "base64");
  // El panel convierte toda foto a JPEG antes de enviarla: se comprueba la firma para no subir otra cosa
  if (bytes.length > MAX_FOTO || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return false;
  return bytes;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!process.env.ADMIN_PASSWORD || !process.env.GITHUB_TOKEN) return res.status(500).json({ error: "Falta configurar ADMIN_PASSWORD y GITHUB_TOKEN en Vercel." });
  if (!autorizado(req)) {
    await espera(1500); // ponytail: frena fuerza bruta sin guardar estado; con varios admins o abusos, pasar a límite por IP en KV
    return res.status(401).json({ error: "Contraseña incorrecta." });
  }

  try {
    if (req.method === "GET") return res.json({ noticias: (await leer()).noticias });
    if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido." });

    const { accion, noticia = {}, id, foto, quitarFoto } = req.body || {};

    if (accion === "borrar") {
      if (typeof id !== "string") return res.status(400).json({ error: "Falta la noticia." });
      // ponytail: la foto de la noticia borrada se queda en img/noticias; borrarla si el repo crece demasiado
      const noticias = await escribir((ns) => ns.filter((n) => n.id !== id), `Admin: borrar noticia ${id}`);
      return res.json({ noticias });
    }

    if (accion !== "guardar") return res.status(400).json({ error: "Acción desconocida." });
    const v = validar(noticia);
    if (v.error) return res.status(400).json(v);
    const bytes = fotoJpeg(foto);
    if (bytes === false) return res.status(400).json({ error: "La foto no es válida o pasa de 3 MB." });

    const { noticias: actuales } = await leer();
    const existente = typeof noticia.id === "string" && actuales.find((n) => n.id === noticia.id);
    let nuevoId = existente ? existente.id : `${v.fecha}-${slug(v.titulo)}`;
    for (let i = 2; !existente && actuales.some((n) => n.id === nuevoId); i++) nuevoId = `${v.fecha}-${slug(v.titulo)}-${i}`;

    let rutaFoto = quitarFoto ? undefined : existente && existente.foto;
    if (bytes) {
      rutaFoto = `img/noticias/${nuevoId}-${Date.now().toString(36)}.jpg`;
      const { estado } = await subir(rutaFoto, bytes, `Admin: foto de ${v.titulo}`);
      if (estado !== 201) throw new Error(`GitHub respondió ${estado} al subir la foto`);
    }

    const guardada = { id: nuevoId, ...v, ...(rutaFoto ? { foto: rutaFoto } : {}) };
    const noticias = await escribir(
      (ns) => [...ns.filter((n) => n.id !== nuevoId), guardada],
      `Admin: ${existente ? "editar" : "nueva"} noticia «${v.titulo}»`,
    );
    return res.json({ noticias, id: nuevoId });
  } catch (e) {
    return res.status(502).json({ error: e.message });
  }
};
