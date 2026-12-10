# MTG Deck Builder

Web para jugadores de **Magic: The Gathering** que quieren sacar partido a su colección, sobre todo en formato **Commander (EDH)**.

## Objetivo

Importas tu colección y la web te dice qué puedes construir con lo que ya tienes y qué te falta. Se inspira en herramientas como [Moxfield](https://www.moxfield.com), [MTGGoldfish](https://www.mtggoldfish.com) y [EDHREC](https://edhrec.com).

## Funcionalidades previstas

- **Importar la colección** desde ManaBox (exportación CSV, Excel o TXT).
- **Comandantes posibles**: qué comandantes de tu colección tienen más cartas recomendadas ya disponibles.
- **Cartas que faltan**: para un comandante o mazo concreto, la lista de cartas recomendadas que no tienes, con su precio aproximado.
- **Mejorar un mazo**: sugerencias de cambios usando solo cartas que ya posees.
- **Recomendaciones**: comandantes que no tienes pero que encajan con tu colección, y cartas clave que conviene conseguir.

## Fuentes de datos

- [Scryfall API](https://scryfall.com/docs/api): datos de cartas, imágenes, identidad de color y precios.
- Datos de popularidad y sinergias tipo EDHREC (pendiente de decidir cómo obtenerlos respetando sus condiciones de uso).

## Cómo arrancarla

Necesitas [Node.js](https://nodejs.org) 20 o superior.

```bash
npm install
npm run dev      # abre http://localhost:5173
npm test         # pruebas
npm run build    # versión de producción en dist/
```

Para probar el importador con tu propia exportación: `MANABOX_CSV=/ruta/ManaBox_Collection.csv npm test`.

## Estado

Primera versión:

- Importar la exportación **CSV** de ManaBox (arrastrar o elegir archivo). Todo se procesa y se guarda en tu navegador (IndexedDB); no hay servidor.
- Resumen: cartas totales, distintas, valor según ManaBox y carpetas.
- Vista de colección agrupada por carta, con búsqueda, filtros (carpeta, rareza, foil) y orden.
- Botón para descargar datos de **Scryfall** (imagen, tipo, identidad de color, ranking EDHREC y si puede ser comandante). Con eso se activan el filtro por colores, «Solo posibles comandantes» y la vista de imágenes.

## Tecnología

React + TypeScript + Vite, sin backend. `src/lib/manabox.ts` lee el CSV, `src/lib/scryfall.ts` habla con Scryfall y `src/lib/storage.ts` guarda en IndexedDB.
