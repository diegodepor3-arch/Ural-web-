// Prueba de api/noticias.js con GitHub simulado: node test-admin.js
const assert = require("assert");
process.env.ADMIN_PASSWORD = "clave-buena"; process.env.GITHUB_TOKEN = "x";
let archivos = {}; // ruta -> { texto, sha }
global.fetch = async (url, o = {}) => {
  const ruta = decodeURIComponent(url.split("/contents/")[1].split("?")[0]);
  const json = (status, d) => ({ status, json: async () => d });
  if (!o.method) return archivos[ruta] ? json(200, { content: Buffer.from(archivos[ruta].texto).toString("base64"), sha: archivos[ruta].sha }) : json(404, {});
  const b = JSON.parse(o.body);
  if (archivos[ruta] && b.sha !== archivos[ruta].sha) return json(409, {});
  archivos[ruta] = { texto: Buffer.from(b.content, "base64").toString("utf8"), sha: Math.random().toString(36) };
  return json(201, {});
};
const api = require("./api/noticias.js");
const llamar = (metodo, cuerpo, clave = "clave-buena") => new Promise((fin) => {
  const res = { c: 200, setHeader() {}, status(c) { this.c = c; return this; }, json(d) { fin({ c: this.c, d }); } };
  api({ method: metodo, headers: { authorization: `Bearer ${clave}` }, body: cuerpo }, res);
});

(async () => {
  assert.equal((await llamar("GET", null, "mala")).c, 401);
  assert.deepEqual((await llamar("GET")).d, { noticias: [] });
  assert.equal((await llamar("POST", { accion: "guardar", noticia: { titulo: "", fecha: "2026-12-09", cuerpo: "x" } })).c, 400);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString("base64");
  let r = await llamar("POST", { accion: "guardar", noticia: { titulo: "¡Gran victoria del Juvenil!", fecha: "2026-12-09", cuerpo: "Texto" }, foto: { datos: jpeg } });
  assert.equal(r.c, 200); assert.equal(r.d.id, "2026-12-09-gran-victoria-del-juvenil");
  assert.match(r.d.noticias[0].foto, /^img\/noticias\/2026-12-09-gran-victoria-del-juvenil-.*\.jpg$/);
  r = await llamar("POST", { accion: "guardar", noticia: { titulo: "¡Gran victoria del Juvenil!", fecha: "2026-12-09", cuerpo: "Otra" } });
  assert.equal(r.d.id, "2026-12-09-gran-victoria-del-juvenil-2"); // mismo título, nueva: no pisa la otra
  r = await llamar("POST", { accion: "guardar", noticia: { id: "2026-12-09-gran-victoria-del-juvenil", titulo: "Editada", fecha: "2026-12-09", cuerpo: "T", publicada: false } });
  const ed = r.d.noticias.find((n) => n.id === "2026-12-09-gran-victoria-del-juvenil");
  assert.equal(ed.titulo, "Editada"); assert.equal(ed.publicada, false); assert.ok(ed.foto); // conserva la foto
  assert.equal((await llamar("POST", { accion: "guardar", noticia: { titulo: "a", fecha: "2026-12-09", cuerpo: "b" }, foto: { datos: "aGVsbG8=" } })).c, 400);
  r = await llamar("POST", { accion: "borrar", id: "2026-12-09-gran-victoria-del-juvenil" });
  assert.deepEqual(r.d.noticias.map((n) => n.id), ["2026-12-09-gran-victoria-del-juvenil-2"]);
  // Campos nuevos
  const base = { titulo: "Crónica", fecha: "2026-12-06", cuerpo: "Texto" };
  assert.equal((await llamar("POST", { accion: "guardar", noticia: { ...base, externa: true } })).c, 400); // externa sin enlace
  assert.equal((await llamar("POST", { accion: "guardar", noticia: { ...base, externa: true, url: "javascript:alert(1)" } })).c, 400);
  assert.equal((await llamar("POST", { accion: "guardar", noticia: { ...base, fotoUrl: "data:image/png;base64,xx" } })).c, 400);
  assert.equal((await llamar("POST", { accion: "guardar", noticia: { ...base, partido: "<script>" } })).c, 400);
  r = await llamar("POST", { accion: "guardar", noticia: { ...base, slug: "Mi Crónica!", hora: "18:30", categoria: "Crónicas", equipo: "juvenil-a",
    partido: "juvenil-a|2026-12-05", autor: "Dani", fuente: "Club", seo: "SEO", destacada: true, fotoUrl: "https://ejemplo.com/f.jpg" } });
  assert.equal(r.c, 200); assert.equal(r.d.id, "mi-cronica");
  const c = r.d.noticias.find((n) => n.id === "mi-cronica");
  assert.deepEqual([c.hora, c.equipo, c.partido, c.destacada, c.foto, c.seo], ["18:30", "juvenil-a", "juvenil-a|2026-12-05", true, "https://ejemplo.com/f.jpg", "SEO"]);
  assert.equal("url" in c || "externa" in c, false); // no guarda campos vacíos
  assert.equal((await llamar("POST", { accion: "guardar", noticia: { ...base, slug: "mi-cronica" } })).c, 400); // slug ocupado
  r = await llamar("POST", { accion: "guardar", noticia: { ...base, id: "mi-cronica", slug: "cronica-nueva" } }); // renombrar
  assert.ok(r.d.noticias.some((n) => n.id === "cronica-nueva") && !r.d.noticias.some((n) => n.id === "mi-cronica"));
  r = await llamar("POST", { accion: "guardar", noticia: { ...base, titulo: "Fuera", externa: true, url: "https://lavozdegalicia.es/x", cuerpo: "ignorar" } });
  const ex = r.d.noticias.find((n) => n.id === r.d.id);
  assert.equal(ex.url, "https://lavozdegalicia.es/x"); assert.equal(ex.cuerpo, "");
  await llamar("POST", { accion: "borrar", id: "cronica-nueva" }); r = await llamar("POST", { accion: "borrar", id: ex.id });

  // Vídeos y directos (?col=videos)
  const llamarV = (cuerpo) => new Promise((fin) => {
    const res = { c: 200, setHeader() {}, status(c) { this.c = c; return this; }, json(d) { fin({ c: this.c, d }); } };
    api({ method: cuerpo ? "POST" : "GET", url: "/api/noticias?col=videos", headers: { authorization: "Bearer clave-buena" }, body: cuerpo }, res);
  });
  assert.deepEqual((await llamarV()).d, { videos: [] });
  const vid = (url, extra = {}) => llamarV({ accion: "guardar", video: { titulo: "Juvenil A - Celta", url, fecha: "2026-12-13", hora: "11:00", tipo: "directo", categoria: "juvenil", equipo: "juvenil-a", ...extra } });
  const casos = {
    "https://youtu.be/dQw4w9WgXcQ?t=3": ["youtube", "dQw4w9WgXcQ"],
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ": ["youtube", "dQw4w9WgXcQ"],
    "https://youtube.com/live/dQw4w9WgXcQ?si=x": ["youtube", "dQw4w9WgXcQ"],
    "https://m.youtube.com/shorts/dQw4w9WgXcQ": ["youtube", "dQw4w9WgXcQ"],
    "https://www.youtube.com/channel/UCaaaaaaaaaaaaaaaaaaaaaa": ["youtube-canal", "UCaaaaaaaaaaaaaaaaaaaaaa"],
    "https://www.twitch.tv/UralTV": ["twitch", "uraltv"],
    "https://www.twitch.tv/videos/123456": ["twitch-video", "123456"],
    "https://vimeo.com/76979871": ["vimeo", "76979871"],
    "https://www.facebook.com/uralespanol/videos/987/": ["facebook", "https://www.facebook.com/uralespanol/videos/987/"],
    "https://www.footters.com/partido/1": ["enlace", undefined],
  };
  for (const [url, [pl, ref]] of Object.entries(casos)) {
    r = await vid(url, { titulo: url });
    const v = r.d.videos.find((x) => x.id === r.d.id);
    assert.deepEqual([v.plataforma, v.ref], [pl, ref], url);
    await llamarV({ accion: "borrar", id: r.d.id });
  }
  assert.equal((await vid("javascript:alert(1)")).c, 400);
  assert.equal((await vid("")).c, 400);
  assert.equal((await vid("https://youtu.be/dQw4w9WgXcQ", { equipo: "<b>" })).c, 400);
  r = await vid("https://youtu.be/dQw4w9WgXcQ", { partido: "juvenil-a|2026-12-13", tipo: "raro" });
  assert.equal(r.c, 200); assert.equal(r.d.id, "2026-12-13-juvenil-a-celta");
  const v1 = r.d.videos[0]; assert.deepEqual([v1.tipo, v1.categoria, v1.partido, v1.publicada], ["otro", "juvenil", "juvenil-a|2026-12-13", true]);
  r = await vid("https://youtu.be/dQw4w9WgXcQ"); assert.equal(r.d.id, "2026-12-13-juvenil-a-celta-2");
  r = await vid("https://vimeo.com/1", { id: "2026-12-13-juvenil-a-celta", publicada: false });
  assert.equal(r.d.videos.length, 2); assert.equal(r.d.videos.find((x) => x.id === "2026-12-13-juvenil-a-celta").plataforma, "vimeo");
  r = await llamarV({ accion: "borrar", id: "2026-12-13-juvenil-a-celta" }); assert.equal(r.d.videos.length, 1);
  assert.ok(archivos["videos.js"].texto.startsWith("// Lo escribe") && archivos["videos.js"].texto.includes("const VIDEOS_ADMIN = ["));
  const noticiasTrasVideos = (await llamar("GET")).d.noticias;
  assert.ok(!noticiasTrasVideos.some((n) => n.plataforma)); // las noticias no se mezclan con los vídeos

  // Vista previa para redes: etiquetas OG con la noticia, y texto escapado
  const comp = require("./api/compartir.js");
  global.fetch = async (u) => ({ ok: true, text: async () => u.endsWith("noticias.js")
    ? `const NOTICIAS_ADMIN = ${JSON.stringify([{ id: "x", fecha: "2026-01-01", titulo: 'A "<b>"', resumen: "R", foto: "img/noticias/x.jpg" }, { id: "fut", fecha: "2099-01-01", titulo: "F" }])};`
    : "" });
  const html = await new Promise((fin) => comp({ headers: { host: "ural.test" }, query: { id: "x" } },
    { setHeader() {}, end: fin, status() { return this; } }));
  assert.match(html, /og:image" content="https:\/\/ural.test\/img\/noticias\/x.jpg"/); assert.ok(!html.includes("<b>"));
  const loc = await new Promise((fin) => { const h = {}; comp({ headers: { host: "ural.test" }, query: { id: "fut" } },
    { setHeader(k, v) { h[k] = v; }, status() { return { end: () => fin(h.Location) }; } }); });
  assert.equal(loc, "/#/noticias"); // programada: aún no se comparte
  eval(archivos["noticias.js"].texto.replace("const NOTICIAS_ADMIN", "global.N")); // el archivo generado es JS válido
  assert.equal(N.length, noticiasTrasVideos.length);
  eval(archivos["videos.js"].texto.replace("const VIDEOS_ADMIN", "global.V")); assert.equal(V.length, 1);
  console.log("ok");
})();
