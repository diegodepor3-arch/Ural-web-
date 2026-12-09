// /noticia/<id> (ver vercel.json): página mínima con las etiquetas Open Graph de la noticia, para que X, Facebook,
// WhatsApp o Instagram muestren su foto y su título al compartirla; las personas pasan al momento a la web normal.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Lee un archivo de datos de la propia web (noticias.js u hoja.js) y devuelve la lista de noticias
async function lista(origen, archivo, clave) {
  try {
    const r = await fetch(`${origen}/${archivo}`);
    if (!r.ok) return [];
    const t = await r.text();
    const json = JSON.parse(t.slice(t.indexOf("=") + 1).trim().replace(/;\s*$/, ""));
    return clave ? json[clave] || [] : json;
  } catch { return []; }
}

module.exports = async (req, res) => {
  const origen = `https://${req.headers["x-forwarded-host"] || req.headers.host}`;
  const id = String(req.query.id || "");
  const ya = new Date().toISOString().slice(0, 16); // ponytail: compara en UTC; una programada puede asomar aquí 1-2 h antes que en la web
  const ns = [...await lista(origen, "noticias.js"), ...await lista(origen, "hoja.js", "noticias")]
    .filter((n) => n.publicada !== false && `${n.fecha}T${n.hora || "00:00"}` <= ya);
  const n = ns.find((x) => x.id === id);
  if (!n) { res.setHeader("Location", "/#/noticias"); return res.status(302).end(); }

  const destino = `/#/noticia/${encodeURIComponent(n.id)}`;
  const url = `${origen}/noticia/${encodeURIComponent(n.id)}`;
  const foto = n.foto ? (/^https?:/.test(n.foto) ? n.foto : `${origen}/${n.foto}`) : `${origen}/img/compartir.jpg`;
  const desc = n.seo || n.resumen || "";
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=86400");
  res.end(`<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<title>${esc(n.titulo)} · Ural Español C.F.</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Ural Español C.F.">
<meta property="og:locale" content="es_ES">
<meta property="og:url" content="${esc(url)}">
<meta property="og:title" content="${esc(n.titulo)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(foto)}">
<meta property="article:published_time" content="${esc(n.fecha)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@uralespanol">
<meta http-equiv="refresh" content="0;url=${esc(destino)}">
</head><body><p><a href="${esc(destino)}">${esc(n.titulo)}</a></p></body></html>`);
};
