# MTG Deck Builder

Web para jugadores de **Magic: The Gathering** que quieren sacar partido a su colección, sobre todo en formato **Commander (EDH)**.

## Objetivo

Importas tu colección y la web te dice qué puedes construir con lo que ya tienes y qué te falta. Se inspira en herramientas como [Moxfield](https://www.moxfield.com), [MTGGoldfish](https://www.mtggoldfish.com) y [EDHREC](https://edhrec.com).

## Funcionalidades previstas

- **Importar la colección** desde ManaBox (exportación CSV, Excel o TXT).
- **Comandantes posibles**: qué comandantes de tu colección tienen más cartas recomendadas ya disponibles.
- **Cartas que faltan**: para un comandante o mazo concreto, la lista de cartas recomendadas que no tienes, con su precio aproximado.
- **Mejorar un mazo**: sugerencias de cambios usando solo cartas que ya posees.
- **Buscar cualquier comandante** y ver, en su ficha, todas tus cartas con sinergia (con datos de EDHREC si están activados).
- **Mis mazos**: guarda mazos y edítalos: añadir y quitar cartas, curva de maná, roles, qué te falta y cuánto cuesta.
- **Crear con IA**: Claude monta el mazo con tus cartas (y una lista corta de compras dentro de tu presupuesto), o te propone comandante a partir de lo que quieras jugar. Con una clave de la API de Anthropic guardada en tu navegador, o sin clave copiando las instrucciones a claude.ai.
- **Recomendaciones**: comandantes que no tienes pero que encajan con tu colección, y cartas clave que conviene conseguir.

## Fuentes de datos

- [Scryfall API](https://scryfall.com/docs/api): datos de cartas, imágenes, identidad de color y precios.
- Datos de popularidad y sinergias tipo EDHREC (pendiente de decidir cómo obtenerlos respetando sus condiciones de uso).

## Dónde está

La web se publica sola en GitHub Pages con cada cambio (`.github/workflows/deploy.yml`): https://bibiculo.github.io/mtg-deck-builder/

## Cómo arrancarla en local

Necesitas [Node.js](https://nodejs.org) 20 o superior.

```bash
npm install
npm run dev      # abre http://localhost:5173
npm test         # pruebas
npm run build    # versión de producción en dist/
```

Para probar el importador con tu propia exportación: `MANABOX_CSV=/ruta/ManaBox_Collection.csv npm test`.

## Qué hace

- **Colección**: importa la exportación **CSV** de ManaBox (arrastrar o elegir archivo). Todo se procesa y se guarda en tu navegador (IndexedDB); no hay servidor. Resumen, búsqueda, filtros y vista de imágenes.
- **Datos de Scryfall**: un botón descarga imagen, tipo, texto, identidad de color, precio y ranking EDHREC de cada carta. Las demás secciones los necesitan.
- **Comandantes**: para cada comandante de tu colección monta un mazo con tus cartas y lo puntúa (0–100 %) según cuánto se completa, si cubre rampa, robo, removal y barridos, y cuánto encajan las cartas con sus temas (fichas, contadores, cementerio, tribal…).
- **Ficha de comandante**: el mazo propuesto por roles con básicas calculadas, las cartas que te faltan con precio, y la lista para copiar o descargar (Moxfield, Archidekt…).
- **Mejorar un mazo**: pega una lista y te propone cambios con cartas que ya tienes, avisa de cartas fuera de identidad y calcula lo que te falta comprar.
- **Buscar cualquier comandante** y ver, en su ficha, todas tus cartas con sinergia (con datos de EDHREC si están activados).
- **Mis mazos**: guarda mazos y edítalos: añadir y quitar cartas, curva de maná, roles, qué te falta y cuánto cuesta.
- **Crear con IA**: Claude monta el mazo con tus cartas (y una lista corta de compras dentro de tu presupuesto), o te propone comandante a partir de lo que quieras jugar. Con una clave de la API de Anthropic guardada en tu navegador, o sin clave copiando las instrucciones a claude.ai.
- **Recomendaciones**: comandantes populares que no tienes y que aprovecharían mejor tu colección, y cartas clave que mejorarían varios de tus mazos a la vez.
- **EDHREC (opcional)**: casilla «Usar datos de EDHREC». Si está activada, la ficha de comandante usa las listas de EDHREC; si EDHREC no responde, sigue con Scryfall. EDHREC no tiene API pública, así que está desactivada por defecto.

### Cómo puntúa

Es una heurística propia (`src/lib/analysis.ts`): clasifica cada carta por rol leyendo su texto de reglas, detecta los temas del comandante con expresiones regulares y combina sinergia, popularidad en Commander y rol. Las cartas que faltan salen de búsquedas de Scryfall ordenadas por popularidad EDHREC (`order:edhrec`) y de etiquetas como `otag:ramp`.

## Tecnología

React + TypeScript + Vite, sin backend.

- `src/lib/manabox.ts`: lee el CSV.
- `src/lib/scryfall.ts`: Scryfall (lotes, búsquedas, caché de una semana).
- `src/lib/analysis.ts`: roles, temas, puntuación y construcción del mazo.
- `src/lib/recommend.ts`: cartas que faltan, comandantes recomendados y cartas clave.
- `src/lib/edhrec.ts`, `src/lib/decklist.ts`: EDHREC opcional y lectura de listas de mazos.
- `src/pages/`: una página por sección.
