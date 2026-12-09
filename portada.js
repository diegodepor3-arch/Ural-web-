// Lo que usan todas las portadas
function datosPortada() {
  const { esta, pasada } = semanas();
  const principal = equipo(PRINCIPAL), pp = principal && proximo(principal);
  // Cuenta atrás: los próximos partidos de los equipos que sigue el visitante (el más cercano primero);
  // si no sigue ninguno (o no les queda partido), el del primer equipo
  const mios = seguidos().map(equipo).filter(Boolean).map((e) => proximo(e) && { ...proximo(e), e, mio: true }).filter(Boolean)
    .sort((a, b) => (a.fecha + (a.hora || "99")).localeCompare(b.fecha + (b.hora || "99")));
  return { esta, pasada, principal, bandas: mios.length ? mios : pp ? [{ ...pp, e: principal }] : [], pendientes: esta.filter((p) => !p.resultado),
    pos: principal ? filaPropia(principal) : -1, ganados: pasada.filter((p) => marcador(p).res === "G").length,
    goles: pasada.reduce((s, p) => s + marcador(p).nos, 0) };
}
const seccionNoticias = () => `<section class="bloque" aria-labelledby="not-t"><div class="bloque-cab"><h2 class="titulo" id="not-t">Noticias</h2><a href="#/noticias">Ver todas</a></div>${listaNoticias(NOTICIAS.slice(0, 3))}</section>`;
// Varias bandas (sigues más de un equipo): carrusel con desplazamiento nativo; avanza solo cada 6 s y con los puntos
const bandas = (ps) => ps.length < 2 ? ps.map(bandaPartido).join("") : `<div class="bandas" aria-roledescription="carrusel">
  <div class="bandas-pista">${ps.map(bandaPartido).join("")}</div>
  <p class="bandas-puntos">${ps.map((p, i) => `<button type="button" data-banda="${i}" aria-label="${esc(nombreEquipo(p.e))}" aria-current="${i === 0}"></button>`).join("")}</p></div>`;
let girarBandas;
function alPintarPortada() {
  clearInterval(girarBandas);
  const c = app.querySelector(".bandas");
  if (!c) return;
  const pista = c.querySelector(".bandas-pista"), puntos = [...c.querySelectorAll("[data-banda]")];
  const actual = () => Math.round(pista.scrollLeft / pista.clientWidth);
  const ir = (i) => pista.scrollTo({ left: i * pista.clientWidth, behavior: "smooth" });
  pista.addEventListener("scroll", () => puntos.forEach((b, i) => b.setAttribute("aria-current", i === actual())), { passive: true });
  puntos.forEach((b, i) => b.addEventListener("click", () => { clearInterval(girarBandas); ir(i); }));
  // Se para al tocarlo, y si el visitante prefiere menos movimiento no gira solo
  pista.addEventListener("pointerdown", () => clearInterval(girarBandas), { once: true });
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) girarBandas = setInterval(() => ir((actual() + 1) % puntos.length), 6000);
}
// Cabecera: la franja anuncia el próximo partido y Equipos despliega los 23 equipos
function cabeceraComun() {
  const p = datosPortada().bandas[0], j = p && p.e; // el de tu equipo si sigues alguno; si no, el del primer equipo
  if (p) document.querySelector(".franja span").innerHTML = `<a href="${rutaEquipo(j)}">${p.mio ? "Tu equipo" : "Próximo"} · ${esc(nombreEquipo(j))}: ${esc(cruce(p))} · ${esc(mayus(fechaCorta(p.fecha)))}${p.hora ? `, ${esc(p.hora)}` : ""}</a>`;
  const menu = document.querySelector(".menu"), equipos = menu.querySelector('[data-seccion="cantera"]');
  menu.insertAdjacentHTML("beforeend", `<div class="mega" hidden>${CATEGORIAS.filter((c) => EQUIPOS.some((e) => e.categoria === c.id)).map((c) => `<div><h3><a href="#/cantera/${c.id}">${esc(c.nombre)}</a></h3><ul>${EQUIPOS.filter((e) => e.categoria === c.id).map((e) => `<li><a href="${rutaEquipo(e)}">${esc(nombreEquipo(e))}</a></li>`).join("")}</ul></div>`).join("")}</div>`);
  const mega = menu.querySelector(".mega"), ver = (si) => { mega.hidden = !si; };
  menu.querySelectorAll(".menu-enlaces a").forEach((l) => ["mouseenter", "focus"].forEach((t) => l.addEventListener(t, () => ver(l === equipos))));
  menu.addEventListener("mouseleave", () => ver(false));
  addEventListener("hashchange", () => ver(false));
  addEventListener("keydown", (ev) => { if (ev.key === "Escape") ver(false); });
}
// Centenario: el club y su historia por delante. Escudo, 97 años, podio de goleadores y la escalera de la cantera.
function alArrancar() {
  const nav = document.querySelector(".menu-enlaces"), l = [...nav.children], noticias = document.createElement("a");
  noticias.href = "#/noticias"; noticias.dataset.seccion = "noticias"; noticias.textContent = "Noticias";
  l.splice(4, 0, noticias);
  const lado = (hijos) => { const d = document.createElement("div"); d.className = "menu-lado"; d.append(...hijos); return d; };
  nav.replaceChildren(lado(l.slice(0, 3)), lado(l.slice(3)));
  cabeceraComun();
}
function inicio() {
  const d = datosPortada(), j = d.principal, top = goleadoresClub(3);
  const anios = hoy().getFullYear() - CLUB.fundado;
  const cats = CATEGORIAS.filter((c) => c.id !== "veteranos" && EQUIPOS.some((e) => e.categoria === c.id)).reverse();
  const podio = [top[1], top[0], top[2]];
  return `
    <section class="cent" aria-labelledby="h">
      ${foto(FOTO.niebla, "cent-foto", false)}
      <div class="cent-dentro">
        <img class="cent-escudo" src="img/escudo.png" alt="Escudo del Ural Español" width="397" height="376">
        <h1 id="h">Ural Español</h1>
        <p class="cent-lema"><b data-cuenta="${anios}">${anios}</b> años de fútbol en Santa Lucía</p>
        <p class="cent-acc"><a class="boton" href="#/partidos">Partidos de esta semana</a><a class="boton boton--claro" href="#/mi-equipo">Mi equipo</a></p>
      </div>
    </section>
    ${seccionVideos(VIDEOS.filter(enDirecto), "En directo", "bloque")}
    ${bandas(d.bandas)}
    ${cinta(mioPrimero(d.pasada.concat(d.pendientes)))}
    <section class="bloque" data-pestanas aria-labelledby="pes-t">
      <h2 class="titulo" id="pes-t">Esta semana</h2>
      <div class="pestanas" role="tablist">
        <button type="button" role="tab" data-pestana="prox" aria-selected="true">Próximos</button>
        <button type="button" role="tab" data-pestana="res" aria-selected="false">Resultados</button>
        ${j ? `<button type="button" role="tab" data-pestana="tabla" aria-selected="false">División de Honor</button>` : ""}
      </div>
      <div data-panel="prox"><ul>${mioPrimero(d.pendientes).slice(0, 7).map(filaCentro).join("") || `<li>${vacio("Sin partidos publicados.")}</li>`}</ul><a class="enlace" href="#/partidos">Centro de partidos ${icono("i-flecha")}</a></div>
      <div data-panel="res" hidden><div class="partidos">${mioPrimero(d.pasada).slice(0, 9).map((p) => tarjetaPartido(p, false, true)).join("") || vacio("Sin resultados esta semana.")}</div></div>
      ${j ? `<div data-panel="tabla" hidden>${tablaClasificacion(j)}</div>` : ""}
    </section>
    ${top.length === 3 ? `<section class="bloque" aria-labelledby="pod-t"><h2 class="titulo" id="pod-t">El podio del gol</h2>
      <ol class="podio">${podio.map((x) => `<li><a href="${rutaFicha(x.e, x.n)}"><span class="podio-cam">${camiseta(x.g)}</span><b>${esc(x.n.split(" ").slice(0, 2).join(" "))}</b><small>${esc(nombreEquipo(x.e))} · ${plural(x.g, "gol", "goles")}</small></a><i></i></li>`).join("")}</ol></section>` : ""}
    <section class="bloque" aria-labelledby="esc-t"><div class="bloque-cab"><h2 class="titulo" id="esc-t">Del biberón a División de Honor</h2><a href="#/cantera">Los ${EQUIPOS.length} equipos</a></div>
      <ol class="escalera" style="--n:${cats.length}">${cats.map((c, i) => {
        const eqs = EQUIPOS.filter((e) => e.categoria === c.id);
        return `<li style="--i:${i}"><a href="#/cantera/${c.id}"><strong>${esc(c.nombre)}</strong><small>${esc(c.edad || "")}</small><small class="escalera-n">${plural(eqs.length, "equipo")}</small></a></li>`;
      }).join("")}</ol></section>
    <section class="cent-historia" aria-labelledby="his-t">
      <div><h2 class="titulo" id="his-t">Cuatro nombres, un club</h2>
        <ol>${HISTORIA.nombres.map((n) => `<li><b>${n.desde}</b>${esc(n.nombre)}</li>`).join("")}</ol>
        <a class="enlace" href="#/historia">Historia completa ${icono("i-flecha")}</a></div>
      <ul class="palmares">${HISTORIA.palmares.map((p) => `<li><b data-cuenta="${p.veces}">${p.veces}</b><span>${esc(p.titulo)}</span><small>${esc(p.anios)}</small></li>`).join("")}</ul>
    </section>
    ${donde()}
    ${seccionVideos(VIDEOS.filter((v) => !enDirecto(v)).slice(0, 3), "Últimos vídeos", "bloque")}
    ${seccionNoticias()}`;
}
