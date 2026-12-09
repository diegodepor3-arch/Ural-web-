// Panel /admin: lee y guarda las noticias (noticias.js) y los vídeos y directos (videos.js, ?col=videos)
// haciendo commits en GitHub; Vercel republica la web sola.
// Variables en Vercel: ADMIN_PASSWORD (la contraseña del panel) y GITHUB_TOKEN (token fine-grained con
// "Contents: read and write" solo sobre este repo).
const crypto = require("crypto");

const REPO = "diegodepor3-arch/Ural-web-";
const RAMA = "main";
const AVISO = "// Lo escribe el panel /admin (api/noticias.js) con un commit. Mejor no editarlo a mano.\n";
const COLECCIONES = {
  noticias: { archivo: "noticias.js", cabecera: `${AVISO}const NOTICIAS_ADMIN = ` },
  videos: { archivo: "videos.js", cabecera: `${AVISO}const VIDEOS_ADMIN = ` },
};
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

async function leer(col = "noticias") {
  const { estado, datos } = await github(`${COLECCIONES[col].archivo}?ref=${RAMA}`);
  if (estado === 404) return { lista: [], sha: undefined };
  if (estado !== 200) throw new Error(`GitHub respondió ${estado} al leer ${col}`);
  const texto = Buffer.from(datos.content, "base64").toString("utf8");
  const json = texto.slice(texto.indexOf("=") + 1).trim().replace(/;$/, "");
  return { lista: JSON.parse(json), sha: datos.sha };
}

const subir = (ruta, contenido, mensaje, sha) => github(ruta, {
  method: "PUT",
  body: JSON.stringify({ message: mensaje, content: Buffer.from(contenido).toString("base64"), branch: RAMA, sha }),
});

// Aplica `cambio` a la lista y la sube; si otro commit se cuela entre medias (409), lo reintenta una vez sobre lo nuevo.
async function escribir(cambio, mensaje, col = "noticias") {
  for (let intento = 0; intento < 2; intento++) {
    const { lista, sha } = await leer(col);
    const nuevas = cambio(lista);
    nuevas.sort((a, b) => `${b.fecha}${b.hora || ""}`.localeCompare(`${a.fecha}${a.hora || ""}`));
    const { estado } = await subir(COLECCIONES[col].archivo, `${COLECCIONES[col].cabecera}${JSON.stringify(nuevas, null, 1)};\n`, mensaje, sha);
    if (estado === 200 || estado === 201) return nuevas;
    if (estado !== 409 && estado !== 422) throw new Error(`GitHub respondió ${estado} al guardar`);
  }
  throw new Error("Otro cambio se cruzó al guardar; vuelve a intentarlo");
}

const slug = (s) => String(s).toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
const texto = (v, max) => (typeof v === "string" ? v.trim() : "").slice(0, max);


// Solo http(s): nada de javascript: ni data: en enlaces que acaban en un href o un src
function urlWeb(v, max = 2000) {
  const s = texto(v, max);
  if (!s) return "";
  try { const u = new URL(s); return u.protocol === "https:" || u.protocol === "http:" ? u.href : null; } catch { return null; }
}

function validar(n) {
  const titulo = texto(n.titulo, 200), cuerpo = texto(n.cuerpo, 20000), fecha = texto(n.fecha, 10), hora = texto(n.hora, 5);
  const externa = n.externa === true, url = urlWeb(n.url), fotoUrl = urlWeb(n.fotoUrl);
  const equipo = texto(n.equipo, 40), partido = texto(n.partido, 60);
  if (!titulo) return { error: "Falta el título." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || isNaN(Date.parse(fecha))) return { error: "La fecha no es válida." };
  if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return { error: "La hora no es válida." };
  if (externa && !url) return { error: "Falta un enlace válido (https://…) para la noticia externa." };
  if (url === null) return { error: "El enlace de la noticia no es válido." };
  if (fotoUrl === null) return { error: "La URL de la imagen no es válida." };
  if (!externa && !cuerpo) return { error: "Falta el texto de la noticia." };
  if (equipo && !/^[a-z0-9-]+$/.test(equipo)) return { error: "El equipo no es válido." };
  if (partido && !/^[a-z0-9-]+\|\d{4}-\d{2}-\d{2}$/.test(partido)) return { error: "El partido no es válido." };
  const resumen = texto(n.resumen, 300) || (cuerpo.length > 160 ? `${cuerpo.slice(0, 157).trim()}…` : cuerpo);
  const opcionales = {
    hora, externa: externa || undefined, url: externa ? url : "", categoria: texto(n.categoria, 60), equipo, partido,
    fuente: texto(n.fuente, 100), autor: texto(n.autor, 100), seo: texto(n.seo, 160), destacada: n.destacada === true || undefined,
  };
  // Solo se guardan los campos con valor, para que noticias.js no se llene de vacíos
  const limpios = Object.fromEntries(Object.entries(opcionales).filter(([, v]) => v));
  return { v: { titulo, fecha, resumen, cuerpo: externa ? "" : cuerpo, publicada: n.publicada !== false, ...limpios }, fotoUrl, slugPedido: slug(texto(n.slug, 120)) };
}

// De qué plataforma es un enlace de vídeo y qué hace falta para incrustarlo (app.js monta el reproductor).
// Lo que no se reconoce se guarda como "enlace": en la web sale un botón que abre la otra plataforma.
function plataforma(url) {
  const u = new URL(url), h = u.hostname.replace(/^(www|m)\./, ""), ruta = u.pathname;
  const yt = (id) => /^[\w-]{11}$/.test(id || "") ? { plataforma: "youtube", ref: id } : null;
  let m;
  if (h === "youtu.be") return yt(ruta.slice(1)) || { plataforma: "enlace" };
  if (h === "youtube.com") {
    if (u.searchParams.get("v")) return yt(u.searchParams.get("v")) || { plataforma: "enlace" };
    if ((m = ruta.match(/^\/(?:live|shorts|embed)\/([\w-]{11})/))) return yt(m[1]);
    // Canal: incrusta el directo que tenga en marcha ese canal
    if ((m = ruta.match(/^\/channel\/(UC[\w-]{22})/))) return { plataforma: "youtube-canal", ref: m[1] };
  }
  if (h === "twitch.tv") {
    if ((m = ruta.match(/^\/videos\/(\d+)/))) return { plataforma: "twitch-video", ref: m[1] };
    if ((m = ruta.match(/^\/([a-z0-9_]{3,25})\/?$/i)) && !["videos", "directory", "search"].includes(m[1])) return { plataforma: "twitch", ref: m[1].toLowerCase() };
  }
  if (h === "vimeo.com" && (m = ruta.match(/^\/(\d+)/))) return { plataforma: "vimeo", ref: m[1] };
  if (h === "facebook.com" && /\/(videos|watch|reel|live)/.test(u.href)) return { plataforma: "facebook", ref: u.href };
  return { plataforma: "enlace" };
}

const TIPOS = ["directo", "resumen", "partido", "entrevista", "otro"];
function validarVideo(n) {
  const titulo = texto(n.titulo, 200), url = urlWeb(n.url), fecha = texto(n.fecha, 10), hora = texto(n.hora, 5);
  const tipo = TIPOS.includes(n.tipo) ? n.tipo : "otro", categoria = texto(n.categoria, 40), equipo = texto(n.equipo, 40), partido = texto(n.partido, 60);
  if (!titulo) return { error: "Falta el título." };
  if (!url) return { error: "Falta un enlace válido (https://…) al vídeo o directo." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || isNaN(Date.parse(fecha))) return { error: "La fecha no es válida." };
  if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return { error: "La hora no es válida." };
  if ([categoria, equipo].some((x) => x && !/^[a-z0-9-]+$/.test(x))) return { error: "La categoría o el equipo no son válidos." };
  if (partido && !/^[a-z0-9-]+\|\d{4}-\d{2}-\d{2}$/.test(partido)) return { error: "El partido no es válido." };
  const opcionales = { hora, categoria, equipo, partido, ref: undefined, ...plataforma(url) };
  return { v: { titulo, url, tipo, fecha, publicada: n.publicada !== false, ...Object.fromEntries(Object.entries(opcionales).filter(([, x]) => x)) } };
}

async function guardarVideo(res, video) {
  const r = validarVideo(video);
  if (r.error) return res.status(400).json(r);
  const { lista } = await leer("videos");
  const existente = typeof video.id === "string" && lista.find((x) => x.id === video.id);
  let id = existente ? existente.id : `${r.v.fecha}-${slug(r.v.titulo)}`;
  for (let i = 2; !existente && lista.some((x) => x.id === id); i++) id = `${r.v.fecha}-${slug(r.v.titulo)}-${i}`;
  const videos = await escribir((vs) => [...vs.filter((x) => x.id !== id), { id, ...r.v }], `Admin: ${existente ? "editar" : "nuevo"} vídeo «${r.v.titulo}»`, "videos");
  return res.json({ videos, id });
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
    const col = new URL(req.url || "/", "http://x").searchParams.get("col") === "videos" ? "videos" : "noticias";
    if (req.method === "GET") return res.json({ [col]: (await leer(col)).lista });
    if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido." });

    const { accion, noticia = {}, id, foto, quitarFoto, video = {} } = req.body || {};

    if (col === "videos") {
      if (accion === "guardar") return await guardarVideo(res, video);
      if (accion !== "borrar" || typeof id !== "string") return res.status(400).json({ error: "Acción desconocida." });
      return res.json({ videos: await escribir((vs) => vs.filter((x) => x.id !== id), `Admin: borrar vídeo ${id}`, "videos") });
    }

    if (accion === "borrar") {
      if (typeof id !== "string") return res.status(400).json({ error: "Falta la noticia." });
      // ponytail: la foto de la noticia borrada se queda en img/noticias; borrarla si el repo crece demasiado
      const noticias = await escribir((ns) => ns.filter((n) => n.id !== id), `Admin: borrar noticia ${id}`);
      return res.json({ noticias });
    }

    if (accion !== "guardar") return res.status(400).json({ error: "Acción desconocida." });
    const r = validar(noticia);
    if (r.error) return res.status(400).json(r);
    const { v, fotoUrl, slugPedido } = r;
    const bytes = fotoJpeg(foto);
    if (bytes === false) return res.status(400).json({ error: "La foto no es válida o pasa de 3 MB." });

    const { lista: actuales } = await leer();
    const existente = typeof noticia.id === "string" && actuales.find((n) => n.id === noticia.id);
    const libre = (id) => !actuales.some((n) => n.id === id && n !== existente);
    let nuevoId;
    if (slugPedido) {
      // Slug elegido a mano: se respeta tal cual, y si ya lo usa otra noticia se avisa en vez de inventar otro
      if (!libre(slugPedido)) return res.status(400).json({ error: `Ya hay otra noticia con la URL «${slugPedido}».` });
      nuevoId = slugPedido;
    } else if (existente) nuevoId = existente.id;
    else {
      const base = `${v.fecha}-${slug(v.titulo)}`;
      nuevoId = base;
      for (let i = 2; !libre(nuevoId); i++) nuevoId = `${base}-${i}`;
    }

    let rutaFoto = quitarFoto ? undefined : fotoUrl || (existente && existente.foto);
    if (bytes) {
      rutaFoto = `img/noticias/${nuevoId}-${Date.now().toString(36)}.jpg`;
      const { estado } = await subir(rutaFoto, bytes, `Admin: foto de ${v.titulo}`);
      if (estado !== 201) throw new Error(`GitHub respondió ${estado} al subir la foto`);
    }

    const guardada = { id: nuevoId, ...v, ...(rutaFoto ? { foto: rutaFoto } : {}) };
    const noticias = await escribir(
      // Quita también la versión anterior si se le cambió el slug
      (ns) => [...ns.filter((n) => n.id !== nuevoId && !(existente && n.id === existente.id)), guardada],
      `Admin: ${existente ? "editar" : "nueva"} noticia «${v.titulo}»`,
    );
    return res.json({ noticias, id: nuevoId });
  } catch (e) {
    return res.status(502).json({ error: e.message });
  }
};
