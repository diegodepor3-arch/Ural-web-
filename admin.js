// Panel de noticias: habla con api/noticias.js, que hace el commit en GitHub (Vercel republica en ~1 minuto).
const $ = (s) => document.querySelector(s);
const login = $("#login"), panel = $("#panel"), editor = $("#editor"), lista = $("#lista"), vista = $("#vista");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ahora = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }; // AAAA-MM-DDTHH:MM local

// Equipos y partidos salen de data.js y federacion.js, los mismos que usa la web
const nombreEquipo = (e) => {
  const c = CATEGORIAS.find((x) => x.id === e.categoria);
  const mod = e.liga.includes("F-11") ? " F-11" : e.liga.includes("F-7") ? " F-7" : e.liga.includes("F.S") ? " sala" : "";
  return e.categoria === "veteranos" ? "Veteranos" : `${c ? c.singular : e.categoria} ${e.letra}${mod}`;
};
const DIA = 86400000;
function opcionesPartido(equipoId, elegido = "") {
  const hoyMs = Date.now();
  const ps = EQUIPOS.filter((e) => !equipoId || e.id === equipoId).flatMap((e) => e.partidos
    .filter((p) => Math.abs(Date.parse(p.fecha) - hoyMs) <= 60 * DIA)
    .map((p) => ({ v: `${e.id}|${p.fecha}`, t: `${equipoId ? "" : `${nombreEquipo(e)} · `}vs ${p.rival} · ${p.fecha}${p.resultado ? ` · ${p.resultado}` : ""}` })))
    .sort((a, b) => b.v.split("|")[1].localeCompare(a.v.split("|")[1]));
  // Si la noticia ya tenía un partido fuera de la ventana de ±60 días, se conserva en la lista
  if (elegido && !ps.some((p) => p.v === elegido)) ps.unshift({ v: elegido, t: elegido.replace("|", " · ") });
  editor.partido.innerHTML = `<option value="">Ninguno</option>${ps.map((p) => `<option value="${esc(p.v)}">${esc(p.t)}</option>`).join("")}`;
  editor.partido.value = elegido;
}
editor.equipo.insertAdjacentHTML("beforeend", EQUIPOS.map((e) => `<option value="${esc(e.id)}">${esc(nombreEquipo(e))}</option>`).join(""));
editor.equipo.addEventListener("change", () => opcionesPartido(editor.equipo.value));
editor.partido.addEventListener("change", () => { if (editor.partido.value && !editor.equipo.value) { const id = editor.partido.value.split("|")[0]; editor.equipo.value = id; opcionesPartido(id, editor.partido.value); } });
const modoExterna = () => {
  const ext = editor.externa.checked;
  $("#externa-campos").hidden = !ext; $("#cuerpo-l").hidden = ext;
  $("#resumen-l").textContent = ext ? "Descripción de la noticia externa" : "Resumen";
};
editor.externa.addEventListener("change", modoExterna);
const rutaFoto = (f) => /^https?:/.test(f) ? f : `/${f}`;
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

const estado = (n) => n.publicada === false ? "Borrador" : `${n.fecha}T${n.hora || "00:00"}` > ahora() ? "Programada" : "Publicada";
function pintar() {
  lista.innerHTML = noticias.length ? noticias.map((n) => `
    <li><strong>${esc(n.titulo)}</strong>
      <span class="acciones"><button type="button" data-editar="${esc(n.id)}">Editar</button><button type="button" class="peligro" data-borrar="${esc(n.id)}">Borrar</button></span>
      <span><time>${esc(n.fecha)}${n.hora ? ` ${esc(n.hora)}` : ""}</time> · <span class="estado ${n.publicada === false ? "borrador" : ""}">${estado(n)}</span>${n.destacada ? " · ★ Destacada" : ""}${n.externa ? " · Externa" : ""}${n.categoria ? ` · ${esc(n.categoria)}` : ""}</span></li>`).join("")
    : "<li>Todavía no hay noticias publicadas desde el panel.</li>";
}

function vaciar(n = null) {
  editando = n;
  editor.reset();
  for (const k of ["titulo", "categoria", "fuente", "autor", "resumen", "seo", "cuerpo", "url"]) editor[k].value = n?.[k] || "";
  editor.slug.value = n?.id || "";
  editor.externa.checked = Boolean(n?.externa); editor.destacada.checked = Boolean(n?.destacada);
  editor.cuando.value = n ? `${n.fecha}T${n.hora || "00:00"}` : ahora();
  editor.estado.value = n?.publicada === false ? "borrador" : "publicada";
  editor.equipo.value = n?.equipo || ""; opcionesPartido(editor.equipo.value, n?.partido || "");
  modoExterna();
  vista.hidden = !n?.foto; if (n?.foto) vista.src = rutaFoto(n.foto);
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
  try { vista.src = (await fotoJpeg(f)).url; vista.hidden = false; editor.fotoUrl.value = ""; } catch { aviso(editor, "No se pudo leer esa imagen.", false); }
});
editor.fotoUrl.addEventListener("change", () => { const u = editor.fotoUrl.value.trim(); if (/^https:\/\//.test(u)) { vista.src = u; vista.hidden = false; } });

editor.addEventListener("submit", async (e) => {
  e.preventDefault();
  const boton = editor.querySelector("button[type=submit]");
  boton.disabled = true; aviso(editor, "Guardando…", true);
  try {
    const f = editor.foto.files[0];
    const r = await api({
      accion: "guardar",
      noticia: {
        id: editando?.id, slug: editor.slug.value, titulo: editor.titulo.value,
        fecha: editor.cuando.value.slice(0, 10), hora: editor.cuando.value.slice(11, 16) === "00:00" ? "" : editor.cuando.value.slice(11, 16),
        externa: editor.externa.checked, destacada: editor.destacada.checked, url: editor.url.value,
        categoria: editor.categoria.value, equipo: editor.equipo.value, partido: editor.partido.value,
        fuente: editor.fuente.value, autor: editor.autor.value, seo: editor.seo.value,
        resumen: editor.resumen.value, cuerpo: editor.cuerpo.value, publicada: editor.estado.value === "publicada",
        fotoUrl: f ? "" : editor.fotoUrl.value,
      },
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
