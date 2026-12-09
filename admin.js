// Panel de noticias y vídeos: habla con api/noticias.js, que hace el commit en GitHub (Vercel republica en ~1 minuto).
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
function opcionesPartido(equipoId, elegido = "", form = editor) {
  const hoyMs = Date.now();
  const ps = EQUIPOS.filter((e) => !equipoId || e.id === equipoId).flatMap((e) => e.partidos
    .filter((p) => Math.abs(Date.parse(p.fecha) - hoyMs) <= 60 * DIA)
    .map((p) => ({ v: `${e.id}|${p.fecha}`, t: `${equipoId ? "" : `${nombreEquipo(e)} · `}vs ${p.rival} · ${p.fecha}${p.resultado ? ` · ${p.resultado}` : ""}` })))
    .sort((a, b) => b.v.split("|")[1].localeCompare(a.v.split("|")[1]));
  // Si la noticia ya tenía un partido fuera de la ventana de ±60 días, se conserva en la lista
  if (elegido && !ps.some((p) => p.v === elegido)) ps.unshift({ v: elegido, t: elegido.replace("|", " · ") });
  form.partido.innerHTML = `<option value="">Ninguno</option>${ps.map((p) => `<option value="${esc(p.v)}">${esc(p.t)}</option>`).join("")}`;
  form.partido.value = elegido;
}
const editorV = $("#editor-v"), listaV = $("#lista-v");
const catDe = (id) => (EQUIPOS.find((e) => e.id === id) || {}).categoria || "";
for (const f of [editor, editorV]) {
  f.equipo.insertAdjacentHTML("beforeend", EQUIPOS.map((e) => `<option value="${esc(e.id)}">${esc(nombreEquipo(e))}</option>`).join(""));
  f.equipo.addEventListener("change", () => { opcionesPartido(f.equipo.value, "", f); if (f === editorV && f.equipo.value) f.categoria.value = catDe(f.equipo.value); });
  f.partido.addEventListener("change", () => {
    if (!f.partido.value || f.equipo.value) return;
    const id = f.partido.value.split("|")[0]; f.equipo.value = id; opcionesPartido(id, f.partido.value, f);
    if (f === editorV) f.categoria.value = catDe(id);
  });
}
editorV.categoria.insertAdjacentHTML("beforeend", CATEGORIAS.filter((c) => EQUIPOS.some((e) => e.categoria === c.id)).map((c) => `<option value="${c.id}">${esc(c.nombre)}</option>`).join(""));
editorV.categoria.addEventListener("change", () => { if (editorV.equipo.value && catDe(editorV.equipo.value) !== editorV.categoria.value) { editorV.equipo.value = ""; opcionesPartido("", "", editorV); } });
const modoExterna = () => {
  const ext = editor.externa.checked;
  $("#externa-campos").hidden = !ext; $("#cuerpo-l").hidden = ext;
  $("#resumen-l").textContent = ext ? "Descripción de la noticia externa" : "Resumen";
};
editor.externa.addEventListener("change", modoExterna);
const rutaFoto = (f) => /^https?:/.test(f) ? f : `/${f}`;
let clave = sessionStorage.getItem("ural-admin") || "";
let noticias = [], editando = null, videos = [], editandoV = null;

let borrarAviso;
const aviso = (form, txt, ok, segundos = 0) => {
  const p = form.querySelector(".adm-msg"); p.textContent = txt; p.className = `adm-msg ${ok ? "ok" : "mal"}`;
  clearTimeout(borrarAviso); if (segundos) borrarAviso = setTimeout(() => (p.textContent = ""), segundos * 1000);
};

// Pestañas Escribir / Lista dentro de cada zona (en ordenador se ven las dos a la vez)
function verTab(id) {
  const zona = $(`[data-tab="${id}"]`).closest("[data-zona]");
  zona.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === id));
  zona.querySelectorAll(".adm-vista-movil").forEach((el) => (el.hidden = el.id !== id));
  scrollTo({ top: 0 });
}
document.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => verTab(b.dataset.tab)));
// Zonas Noticias / Partidos
document.querySelectorAll("[data-zona-btn]").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll("[data-zona-btn]").forEach((x) => x.setAttribute("aria-selected", x === b));
  document.querySelectorAll("[data-zona]").forEach((z) => (z.hidden = z.dataset.zona !== b.dataset.zonaBtn));
  scrollTo({ top: 0 });
}));
const ponerVista = (src) => { vista.src = src; vista.hidden = !src; $("#foto-txt").hidden = Boolean(src); };
const FECHA = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" });

async function api(cuerpo, col = "noticias") {
  const r = await fetch(`/api/noticias?col=${col}`, {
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
const SIN_FOTO = '<span class="mini"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7 9h7M7 13h7" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></span>';
function pintar() {
  $("#cuenta").textContent = noticias.length;
  lista.innerHTML = noticias.length ? noticias.map((n) => {
    const est = estado(n), clase = { Publicada: "pub", Borrador: "bor", Programada: "pro" }[est];
    return `<li>
      ${n.foto ? `<img class="mini" src="${esc(rutaFoto(n.foto))}" alt="" loading="lazy">` : SIN_FOTO}
      <div><strong>${esc(n.titulo)}</strong>
        <div class="meta"><span class="chip ${clase}">${est}</span>${n.destacada ? '<span class="chip">★ Destacada</span>' : ""}${n.externa ? '<span class="chip">Externa</span>' : ""}
          <span>${esc(FECHA.format(new Date(`${n.fecha}T${n.hora || "00:00"}`)))}${n.hora ? ` · ${esc(n.hora)}` : ""}${n.categoria ? ` · ${esc(n.categoria)}` : ""}</span></div></div>
      <div class="acciones"><button type="button" data-editar="${esc(n.id)}">Editar</button><button type="button" class="peligro" data-borrar="${esc(n.id)}">Borrar</button></div>
    </li>`;
  }).join("") : '<li class="vacia">Todavía no hay noticias publicadas desde el panel.</li>';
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
  ponerVista(n?.foto ? rutaFoto(n.foto) : "");
  $("#quitar-l").hidden = !n?.foto;
  $("#editor-t").textContent = n ? "Editando noticia" : "Nueva noticia";
  aviso(editor, "", true);
}

async function entrar() {
  try {
    [{ noticias }, { videos }] = await Promise.all([api(), api(null, "videos")]);
    sessionStorage.setItem("ural-admin", clave);
    login.hidden = true; panel.hidden = false; $("#salir").hidden = false;
    pintar(); vaciar(); pintarV(); vaciarV();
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
$("#nueva").addEventListener("click", () => { vaciar(); scrollTo({ top: 0, behavior: "smooth" }); });

editor.foto.addEventListener("change", async () => {
  const f = editor.foto.files[0];
  if (!f) return;
  try { ponerVista((await fotoJpeg(f)).url); editor.fotoUrl.value = ""; editor.quitarFoto.checked = false; } catch { aviso(editor, "No se pudo leer esa imagen.", false, 4); }
});
editor.fotoUrl.addEventListener("change", () => { const u = editor.fotoUrl.value.trim(); if (/^https:\/\//.test(u)) ponerVista(u); });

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
    aviso(editor, "✓ Guardada. Sale en la web en un minuto.", true, 6);
  } catch (err) { aviso(editor, err.message, false, 8); }
  boton.disabled = false;
});

lista.addEventListener("click", async (e) => {
  const ed = e.target.closest("[data-editar]"), bo = e.target.closest("[data-borrar]");
  if (ed) { vaciar(noticias.find((n) => n.id === ed.dataset.editar)); verTab("editor"); }
  if (bo) {
    const n = noticias.find((x) => x.id === bo.dataset.borrar);
    if (!confirm(`¿Borrar «${n.titulo}»? No se puede deshacer desde aquí.`)) return;
    bo.disabled = true;
    try { noticias = (await api({ accion: "borrar", id: n.id })).noticias; pintar(); if (editando?.id === n.id) vaciar(); }
    catch (err) { alert(err.message); bo.disabled = false; }
  }
});


// --- Partidos: vídeos y directos (videos.js) ----------------------------
const TIPOS = { directo: "Directo", resumen: "Resumen", partido: "Partido completo", entrevista: "Entrevista", otro: "Vídeo" };
const PLATAFORMAS = { youtube: "YouTube", "youtube-canal": "YouTube", twitch: "Twitch", "twitch-video": "Twitch", vimeo: "Vimeo", facebook: "Facebook", enlace: "Enlace" };
const SIN_MINI = '<span class="mini"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg></span>';
function pintarV() {
  $("#cuenta-v").textContent = videos.length;
  listaV.innerHTML = videos.length ? videos.map((v) => {
    const donde = v.equipo ? nombreEquipo(EQUIPOS.find((e) => e.id === v.equipo) || { categoria: "", liga: "", letra: v.equipo }) : (CATEGORIAS.find((c) => c.id === v.categoria) || {}).nombre || "General";
    return `<li>
      ${v.plataforma === "youtube" ? `<img class="mini" src="https://i.ytimg.com/vi/${esc(v.ref)}/mqdefault.jpg" alt="" loading="lazy">` : SIN_MINI}
      <div><strong>${esc(v.titulo)}</strong>
        <div class="meta"><span class="chip ${v.publicada === false ? "bor" : v.tipo === "directo" ? "pro" : "pub"}">${v.publicada === false ? "Oculto" : TIPOS[v.tipo]}</span><span class="chip">${PLATAFORMAS[v.plataforma] || "Enlace"}</span>
          <span>${esc(FECHA.format(new Date(`${v.fecha}T${v.hora || "00:00"}`)))}${v.hora ? ` · ${esc(v.hora)}` : ""} · ${esc(donde)}</span></div></div>
      <div class="acciones"><button type="button" data-editar="${esc(v.id)}">Editar</button><button type="button" class="peligro" data-borrar="${esc(v.id)}">Borrar</button></div>
    </li>`;
  }).join("") : '<li class="vacia">Todavía no hay vídeos ni directos.</li>';
}

function vaciarV(v = null) {
  editandoV = v;
  editorV.reset();
  editorV.titulo.value = v?.titulo || ""; editorV.url.value = v?.url || ""; editorV.tipo.value = v?.tipo || "directo";
  editorV.cuando.value = v ? `${v.fecha}T${v.hora || "00:00"}` : ahora();
  editorV.estado.value = v?.publicada === false ? "borrador" : "publicada";
  editorV.categoria.value = v?.categoria || ""; editorV.equipo.value = v?.equipo || "";
  opcionesPartido(editorV.equipo.value, v?.partido || "", editorV);
  $("#editor-v-t").textContent = v ? "Editando vídeo" : "Nuevo vídeo o directo";
  aviso(editorV, "", true);
}

$("#nuevo-v").addEventListener("click", () => { vaciarV(); scrollTo({ top: 0, behavior: "smooth" }); });
editorV.addEventListener("submit", async (e) => {
  e.preventDefault();
  const boton = editorV.querySelector("button[type=submit]");
  boton.disabled = true; aviso(editorV, "Guardando…", true);
  try {
    const r = await api({ accion: "guardar", video: {
      id: editandoV?.id, titulo: editorV.titulo.value, url: editorV.url.value, tipo: editorV.tipo.value,
      fecha: editorV.cuando.value.slice(0, 10), hora: editorV.cuando.value.slice(11, 16) === "00:00" ? "" : editorV.cuando.value.slice(11, 16),
      categoria: editorV.categoria.value, equipo: editorV.equipo.value, partido: editorV.partido.value, publicada: editorV.estado.value === "publicada",
    } }, "videos");
    videos = r.videos; pintarV();
    const v = videos.find((x) => x.id === r.id); vaciarV(v);
    aviso(editorV, v.plataforma === "enlace" ? "✓ Guardado. Esa plataforma no se puede ver dentro de la web: saldrá como botón." : "✓ Guardado. Sale en la web en un minuto.", true, 8);
  } catch (err) { aviso(editorV, err.message, false, 8); }
  boton.disabled = false;
});

listaV.addEventListener("click", async (e) => {
  const ed = e.target.closest("[data-editar]"), bo = e.target.closest("[data-borrar]");
  if (ed) { vaciarV(videos.find((v) => v.id === ed.dataset.editar)); verTab("editor-v"); }
  if (bo) {
    const v = videos.find((x) => x.id === bo.dataset.borrar);
    if (!confirm(`¿Borrar «${v.titulo}»?`)) return;
    bo.disabled = true;
    try { videos = (await api({ accion: "borrar", id: v.id }, "videos")).videos; pintarV(); if (editandoV?.id === v.id) vaciarV(); }
    catch (err) { alert(err.message); bo.disabled = false; }
  }
});

if (clave) entrar();
