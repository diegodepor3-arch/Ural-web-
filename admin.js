// Panel de noticias: habla con api/noticias.js, que hace el commit en GitHub (Vercel republica en ~1 minuto).
const $ = (s) => document.querySelector(s);
const login = $("#login"), panel = $("#panel"), editor = $("#editor"), lista = $("#lista"), vista = $("#vista");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hoy = () => new Date().toLocaleDateString("sv-SE"); // AAAA-MM-DD en hora local
let clave = sessionStorage.getItem("ural-admin") || "";
let noticias = [], editando = null;

const aviso = (form, txt, ok) => { const p = form.querySelector(".adm-msg"); p.textContent = txt; p.className = `adm-msg ${ok ? "ok" : "mal"}`; };

async function api(cuerpo) {
  const r = await fetch("/api/noticias", {
    method: cuerpo ? "POST" : "GET",
    headers: { Authorization: `Bearer ${clave}`, ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const datos = await r.json().catch(() => ({ error: `Error ${r.status}` }));
  if (r.status === 401) salir();
  if (!r.ok) throw new Error(datos.error || `Error ${r.status}`);
  return datos;
}

function pintar() {
  lista.innerHTML = noticias.length ? noticias.map((n) => `
    <li><strong>${esc(n.titulo)}</strong>
      <span class="acciones"><button type="button" data-editar="${esc(n.id)}">Editar</button><button type="button" class="peligro" data-borrar="${esc(n.id)}">Borrar</button></span>
      <span><time>${esc(n.fecha)}</time> · <span class="estado ${n.publicada === false ? "borrador" : ""}">${n.publicada === false ? "Borrador" : "Publicada"}</span></span></li>`).join("")
    : "<li>Todavía no hay noticias publicadas desde el panel.</li>";
}

function vaciar(n = null) {
  editando = n;
  editor.reset();
  editor.titulo.value = n?.titulo || "";
  editor.fecha.value = n?.fecha || hoy();
  editor.resumen.value = n?.resumen || "";
  editor.cuerpo.value = n?.cuerpo || "";
  editor.publicada.checked = n ? n.publicada !== false : true;
  vista.hidden = !n?.foto; if (n?.foto) vista.src = `/${n.foto}`;
  $("#quitar-l").hidden = !n?.foto;
  $("#editor-t").textContent = n ? "Editar noticia" : "Nueva noticia";
  aviso(editor, "", true);
}

async function entrar() {
  try {
    noticias = (await api()).noticias;
    sessionStorage.setItem("ural-admin", clave);
    login.hidden = true; panel.hidden = false; $("#salir").hidden = false;
    pintar(); vaciar();
  } catch (e) { aviso(login, e.message, false); }
}

function salir() {
  clave = ""; sessionStorage.removeItem("ural-admin");
  login.hidden = false; panel.hidden = true; $("#salir").hidden = true;
}

// Reduce la foto a 1600 px de lado y la pasa a JPEG: pesa poco y el servidor solo acepta JPEG
async function fotoJpeg(archivo) {
  const img = await createImageBitmap(archivo);
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement("canvas"), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const url = c.toDataURL("image/jpeg", 0.85);
  return { url, datos: url.split(",")[1] };
}

login.addEventListener("submit", (e) => { e.preventDefault(); clave = login.clave.value; entrar(); });
$("#salir").addEventListener("click", salir);
$("#nueva").addEventListener("click", () => vaciar());

editor.foto.addEventListener("change", async () => {
  const f = editor.foto.files[0];
  if (!f) return;
  try { vista.src = (await fotoJpeg(f)).url; vista.hidden = false; } catch { aviso(editor, "No se pudo leer esa imagen.", false); }
});

editor.addEventListener("submit", async (e) => {
  e.preventDefault();
  const boton = editor.querySelector("button[type=submit]");
  boton.disabled = true; aviso(editor, "Guardando…", true);
  try {
    const f = editor.foto.files[0];
    const r = await api({
      accion: "guardar",
      noticia: { id: editando?.id, titulo: editor.titulo.value, fecha: editor.fecha.value, resumen: editor.resumen.value, cuerpo: editor.cuerpo.value, publicada: editor.publicada.checked },
      foto: f ? { datos: (await fotoJpeg(f)).datos } : undefined,
      quitarFoto: editor.quitarFoto.checked,
    });
    noticias = r.noticias; pintar();
    vaciar(noticias.find((n) => n.id === r.id));
    aviso(editor, "Guardada. La web se actualiza en un minuto más o menos.", true);
  } catch (err) { aviso(editor, err.message, false); }
  boton.disabled = false;
});

lista.addEventListener("click", async (e) => {
  const ed = e.target.closest("[data-editar]"), bo = e.target.closest("[data-borrar]");
  if (ed) { vaciar(noticias.find((n) => n.id === ed.dataset.editar)); editor.scrollIntoView({ behavior: "smooth" }); }
  if (bo) {
    const n = noticias.find((x) => x.id === bo.dataset.borrar);
    if (!confirm(`¿Borrar «${n.titulo}»? No se puede deshacer desde aquí.`)) return;
    bo.disabled = true;
    try { noticias = (await api({ accion: "borrar", id: n.id })).noticias; pintar(); if (editando?.id === n.id) vaciar(); }
    catch (err) { alert(err.message); bo.disabled = false; }
  }
});

if (clave) entrar();
