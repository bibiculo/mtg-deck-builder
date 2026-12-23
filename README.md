# Forja de Mazos (mtg-deck-builder)

Web para jugadores de **Magic: The Gathering** que quieren sacar partido a su colección en **Commander (EDH)**. Metes tus cartas y te dice qué mazos puedes montar, qué te falta para cada uno y cuánto cuesta.

Está publicada en https://bibiculo.github.io/mtg-deck-builder/. Todo se procesa y se guarda en el navegador de cada persona: no hay servidor ni cuentas.

## Qué hace

- **Importar la colección** (`#/importar`): CSV de ManaBox, Moxfield, Archidekt, Deckbox o TCGplayer, cualquier otro CSV diciendo qué es cada columna, o una lista pegada. Si el archivo no trae Scryfall ID, reconoce las cartas por edición, número y nombre (también en español). Antes de guardar enseña un informe y, si ya había colección, las altas, bajas y cambios.
- **Colección de ejemplo**: un clic y se prueba todo con cartas reales, sin archivo propio.
- **Mi colección** (`#/coleccion`): por carta, por copia o en imágenes. Cada copia se edita (edición, acabado, idioma, estado, precio, carpeta, mazo). Valor total, por carpeta y por mazo, y lo que más sube y baja.
- **Comandantes**: monta un mazo con tus cartas para cada comandante y explica la puntuación y por qué entra cada carta. Admite segundo comandante.
- **Mis mazos** (`#/mazos`): legalidad en Commander, curva, colores, roles con objetivos editables, copias que ya están en otro mazo y enlace para compartir (el mazo va dentro de la dirección).
- **Mejorar un mazo** (`#/mejorar`): cambios usando cartas que ya tienes.
- **Ideas** (`#/recomendaciones`): comandantes que no tienes y encajan con tu colección, y cartas útiles para varios mazos.
- **Comprar**: lista única con lo que falta para todos los mazos y deseos (`#/comprar`), lista de deseos con avisos de precio (`#/deseos`) y comprobar una compra (`#/compras`).
- **IA** (`#/ia`), opcional: instrucciones para pegar en claude.ai o, con clave propia de pago, el mazo hecho por Claude en la misma web.
- **Copia de seguridad** (`#/nube`): archivo descargable o, como opción avanzada, Gist secreto de GitHub.

## Fuentes de datos

- [Scryfall API](https://scryfall.com/docs/api): cartas, imágenes, legalidad, popularidad (`edhrec_rank`) y precios de Cardmarket. Las peticiones van espaciadas y se guardan en IndexedDB.
- **EDHREC**: solo se enlaza. Sus [condiciones](https://edhrec.com/terms) no permiten consultas automáticas ni copiar su contenido, así que la web no lee sus datos.

Proyecto no oficial, sin relación con Wizards of the Coast ni con Scryfall.

## Cómo puntúa

Es una estimación propia (`src/lib/analysis.ts`): clasifica cada carta por rol leyendo su texto de reglas, detecta los temas del comandante y combina sinergia, popularidad en Commander y rol. La nota suma cuántas cartas del mazo tienes (40), lo bien que encajan (35) y si cubren rampa, robo, removal y barridos (25).

## Desarrollo

React + TypeScript + Vite, sin backend. Node.js 20 o superior.

```bash
npm install
npm run dev      # http://localhost:5173
npm test
npm run lint
npm run build    # dist/
```

Cada cambio en `main` se publica solo en GitHub Pages (`.github/workflows/deploy.yml`). Para probar el importador con una exportación propia, sin subirla al repositorio: `MANABOX_CSV=/ruta/archivo.csv npm test`.

- `src/lib/importers.ts`, `resolve.ts`, `merge.ts`: leer archivos, reconocer cartas y juntar con lo que había.
- `src/lib/collection.ts`, `allocation.ts`, `shopping.ts`: valor, reparto de copias entre mazos y lista de compra.
- `src/lib/analysis.ts`, `explain.ts`, `recommend.ts`: montar, puntuar y explicar mazos.
- `src/lib/legality.ts`, `mana.ts`, `targets.ts`: reglas de Commander, curva, colores y objetivos por rol.
- `src/lib/scryfall.ts`, `storage.ts`, `sync.ts`, `share.ts`: Scryfall, guardado local, copias y enlaces.
- `src/pages/`: una página por sección. `src/demo/`: colección de ejemplo.
