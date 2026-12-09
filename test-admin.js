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
  eval(archivos["noticias.js"].texto.replace("const NOTICIAS_ADMIN", "global.N")); // el archivo generado es JS válido
  assert.equal(N.length, r.d.noticias.length);
  console.log("ok");
})();
