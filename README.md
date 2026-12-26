# Tracker de alquileres (Zonaprop + dueño directo en Facebook)

Vicente López, Martínez, Villa Adelina, Belgrano, Núñez y Saavedra · departamentos, PH y casas, sin tope de ambientes ni m² · tope $900.000 (alquiler + expensas).

```
node tracker.mjs          # baja los avisos (~6 min), actualiza data/listings.json y data.js
node tracker.mjs --test   # tests del parser y del puntaje
```

Después abrí `index.html` (doble clic). Se ordena por "% bajo mercado": cuánto más barato es el aviso (en $/m², o en total si no tiene m²)
que la mediana de avisos comparables: mismos ambientes y mismo barrio si hay al menos 5, si no toda la zona.

## Que corra solo

```powershell
powershell -ExecutionPolicy Bypass -File programar.ps1
```

Crea la tarea `TrackerAlquileres`: a las 12:00 y cada vez que iniciás sesión (si ya se actualizó hace menos de 20 h, no hace nada).
Corre `actualizar.ps1`: relevamiento + `git push` de los datos. La página `index.html` se publica en GitHub Pages, así que se ve desde el celu.
Necesita que esta PC se prenda de vez en cuando y que git tenga guardado el login de GitHub.
Se probó correrlo en GitHub Actions y no sirve: Zonaprop bloquea a los servidores de GitHub.

## Límites conocidos

- Argenprop no está: su sitio exige un desafío anti-bots que un script no debe esquivar. Hoy se mira a mano.
- Zonaprop corta con 403 desde la página 10 de una búsqueda; por eso se piden 1 y 2 ambientes por separado y 2 amb. también "hasta $900.000".
- Avisos en dólares, sin precio, temporarios o con precio absurdo (< $200.000) no entran al ranking.
- Si el aviso no muestra expensas se lo marca "¿expensas?": el total real puede ser mayor.
- Para esto se usa `curl.exe` (viene con Windows) porque Cloudflare desafía al `fetch` de Node. Pide 1 página cada 4 s, 1 vez por día.
- **Publicado hace N días**: sale de la página de cada aviso, que se pide una sola vez (hasta 80 por corrida, de mejor a peor oportunidad; --detalles=N cambia el tope, --solo-detalles no repite el relevamiento). Si todavía no se consultó, la tarjeta dice desde cuándo lo vemos.
- **Contrato**: no es un dato del aviso; solo se muestra si el dueño lo escribe en la descripción (hoy lo hace cerca del 10%).

## Dueño directo (Facebook, vía Apify)

`social.mjs` busca en Marketplace y publicaciones cada 6 días (`node tracker.mjs --social` lo fuerza). Usa `APIFY_TOKEN` del archivo `.env` (no se sube a GitHub).
Tope por corrida ~US$0,80 (plan gratis: US$5/mes). Los avisos vencen a los 45 días de publicados: no se detecta si ya se bajaron. Instagram y X se probaron y no traen avisos útiles.
