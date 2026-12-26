// Alquileres "dueño directo" en Facebook (Marketplace y publicaciones), vía Apify. Cuesta plata: corre cada 6 días con tope por pedido.
// El token vive en .env (ignorado por git). Lo que se guarda es público (repo público): nada de nombres, teléfonos ni descripciones.
import fs from "node:fs";

const DIAS_MAX = 45; // shortcut: con "solo novedades" no sabemos si un aviso se bajó; vence a los 45 días de publicado
const PARTIDO = { Olivos: "Vicente López", Florida: "Vicente López", "Florida Oeste": "Vicente López", Munro: "Vicente López", "La Lucila": "Vicente López",
  "Villa Martelli": "Vicente López", Carapachay: "Vicente López", "Vicente López": "GBA Norte", "Martínez": "San Isidro", "Villa Adelina": "San Isidro",
  Belgrano: "Capital Federal", "Núñez": "Capital Federal", Saavedra: "Capital Federal" };
const CENTROS = [["Belgrano", -34.5627, -58.4563], ["Núñez", -34.5454, -58.4637], ["Saavedra", -34.5537, -58.487]];
const AREAS = [[-34.515, -58.498, 4], [-34.505, -58.525, 4], [-34.555, -58.47, 3]]; // Vicente López, Martínez/Adelina, Belgrano/Núñez/Saavedra
const PISO = 200_000;

const DUEÑO = /due[ñn][oa]s?\s*(directo|alquila)|sin\s+(inmobiliaria|comisi[oó]n)|alquilo\s+directo|trato directo/i;
const DESCARTAR = /\bbusc(o|amos|ando)\b|necesito alquilar|reservado|resistencia|parque belgrano|neuqu[eé]n|posadas|mar del plata|bah[ií]a blanca|paraguay|paiva|temporari|temporal|por\s+d[ií]a|compartid|habitaci[oó]n en alquiler|alquilo habitaci|los olivos|\bsoles\b|cochera en alquiler/i;

// Barrio nombrado en el texto; "calle/av. Belgrano" no cuenta.
export function zonaDeTexto(t) {
  for (const z of Object.keys(PARTIDO).sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`(?<!(?:calle|av\\.?|avenida|gral\\.?|general|sobre|entre| y)\\s)(?<![\\p{L}])${z.replace("ú", "[uú]").replace("í", "[ií]").replace("é", "[eé]").replace("ñ", "[ñn]").replace("ó", "[oó]")}(?![\\p{L}]|\\s+(?:al\\s+)?\\d{2,}|\\s+y\\s)`, "iu");
    if (re.test(t)) return z;
  }
  return null;
}

export function datosDeTexto(t) {
  const usd = /u\$s|usd|d[oó]lar/i.test(t);
  const sinExp = t.replace(/\bexp(ensas)?\b\.?[^\d\n.,]{0,12}\d[\d.]*(\s?(mil|k)\b)?/gi, ""); // las expensas no son el alquiler
  const m = sinExp.match(/\$\s?(\d{1,3}(?:\.\d{3})+|\d{6,7})/) ?? sinExp.match(/\b(\d{3})\s?(?:mil|lucas|k)\b/i);
  let precio = m ? Number(m[1].replace(/\./g, "")) : null;
  if (precio && precio < 1000) precio *= 1000;
  return {
    precio: usd || !precio || precio < PISO || precio > 20_000_000 ? null : precio,
    amb: Number(t.match(/(\d)\s*amb/i)?.[1]) || (/mono\s?ambiente/i.test(t) ? 1 : null),
    m2: Number(t.match(/\b(\d{2,3})\s*(?:m2|m²|mts|metros)/i)?.[1]) || null,
  };
}

export const sirve = (t) => /alquil/i.test(t) && DUEÑO.test(t) && !DESCARTAR.test(t);
export const titulo = (t) => t.replace(/(\p{Nd}[️⃣\s.-]*){7,}/gu, "").replace(/\S+@\S+/g, "").replace(/\s+/g, " ").trim().slice(0, 90);

function cerca(lat, lon) {
  const d = ([, a, b]) => Math.hypot((lat - a) * 111, (lon - b) * 91); // km
  const [mejor] = [...CENTROS].sort((x, y) => d(x) - d(y));
  return d(mejor) <= 1.5 ? mejor[0] : null;
}

export function deMarket(x) {
  const t = `${x.marketplace_listing_title ?? ""}. ${x.redacted_description?.text ?? ""}`;
  if (x.is_sold || !sirve(t)) return null;
  const g = x.location?.reverse_geocode ?? {};
  const zona = PARTIDO[g.city] && g.city !== "Belgrano" ? g.city : /buenos aires|caba/i.test(g.city ?? "") ? (zonaDeTexto(t) ?? cerca(x.location.latitude, x.location.longitude)) : null;
  if (!zona) return null;
  const d = datosDeTexto(t), p = Number(x.listing_price?.amount);
  return armar(`fb:m${x.id}`, x.listingUrl, zona, t, x.creation_time * 1000, { ...d, precio: x.listing_price?.currency === "ARS" && p >= PISO ? p : d.precio });
}

export function dePost(x) {
  const t = x.message ?? "";
  const zona = sirve(t) && zonaDeTexto(t);
  return zona ? armar(`fb:p${x.post_id}`, x.url, zona, t, x.published_at ?? x.timestamp * 1000, datosDeTexto(t)) : null;
}

function armar(id, url, zona, texto, fecha, { precio, amb, m2 }) {
  if (!url || !/^https:\/\/([\w-]+\.)?facebook\.com\//.test(url)) return null;
  const f = new Date(fecha);
  return { id, url, fuente: "facebook", loc: `${zona}, ${PARTIDO[zona]}`, dir: titulo(texto), precio, total: precio, exp: null, expMissing: true, amb, m2: m2 >= 8 ? m2 : null,
    pub: Number.isNaN(+f) ? null : f.toISOString().slice(0, 10) };
}

async function actor(token, nombre, input, tope) {
  const r = await fetch(`https://api.apify.com/v2/acts/${nombre}/run-sync-get-dataset-items?maxTotalChargeUsd=${tope}&timeout=290`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(input), signal: AbortSignal.timeout(310_000) });
  if (!r.ok) throw new Error(`Apify ${r.status} en ${nombre}`);
  const items = await r.json();
  if (items.length && items.every((x) => x.error)) throw new Error(`${nombre}: ${items[0].error}`); // Apify "ok" con error adentro
  return items;
}

export const tokenApify = () => process.env.APIFY_TOKEN ?? (fs.existsSync(".env") ? fs.readFileSync(".env", "utf8").match(/^APIFY_TOKEN=(\S+)/m)?.[1] : undefined);

export function vencer(db, hoy) {
  const corte = new Date(Date.parse(hoy) - DIAS_MAX * 864e5).toISOString().slice(0, 10);
  for (const it of Object.values(db.items)) if (it.fuente) it.active = (it.pub ?? it.first) >= corte;
}

export async function relevarSocial(db, hoy, token) {
  const pedidos = [
    ...AREAS.map(([latitude, longitude, radiusKm]) => ["curious_coder~facebook-marketplace", {
      searchKeyword: "alquiler departamento", latitude, longitude, radiusKm, maxPrice: 900_000, minPrice: PISO, daysSinceListed: "30", sortBy: "creation_time_descend",
      strictFiltering: true, getListingDetails: true, getAllListingPhotos: false,
    }, 0.2, deMarket]),
    ["topapi~facebook-search-posts-scraper", {
      searchQueries: ["Olivos", "Martínez", "Vicente López", "Belgrano", "Núñez", "Saavedra"].map((z) => `alquiler dueño directo ${z}`),
      sortBy: "recent", startDate: "30 days", maxPostsPerQuery: 12, monitorMode: true, monitorStoreName: "alquiler-posts",
    }, 0.2, dePost],
  ];
  let ok = 0, nuevos = 0;
  for (const [nombre, input, tope, leer] of pedidos) {
    try {
      for (const x of await actor(token, nombre, input, tope)) {
        const c = leer(x);
        if (!c || Object.values(db.items).some((o) => o.fuente && o.id !== c.id && o.dir === c.dir)) continue; // republicado en otro grupo
        const it = (db.items[c.id] ??= (nuevos++, { id: c.id, first: hoy, hist: [] }));
        Object.assign(it, { ...c, last: hoy, active: true });
        if (c.total != null && it.hist.at(-1)?.[1] !== c.total) it.hist.push([hoy, c.total]);
      }
      ok++;
    } catch (e) { console.warn(`Facebook: ${e.message}`); }
  }
  if (ok) db.social = new Date().toISOString(); // si fallaron todos, reintento en la próxima corrida
  console.log(`Facebook: ${ok}/${pedidos.length} pedidos ok, ${nuevos} avisos nuevos de dueño directo.`);
}
