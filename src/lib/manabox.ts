import Papa from 'papaparse'
import type { CollectionEntry, ImportResult, OwnedCard, CardData } from './types'

/** Columnas mínimas que necesitamos para entender el CSV de ManaBox. */
const REQUIRED_COLUMNS = ['Name', 'Quantity', 'Scryfall ID'] as const

const bool = (v: string | undefined) => (v ?? '').trim().toLowerCase() === 'true'

function toNumber(v: string | undefined): number | null {
  if (v == null || v.trim() === '') return null
  const n = Number(v.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

/**
 * Lee el texto de un CSV exportado desde ManaBox ("Export collection" → CSV).
 * No lanza errores por filas sueltas: las ignora y las devuelve como avisos.
 */
export function parseManaBoxCsv(text: string): ImportResult {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'), {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim(),
  })

  const fields = parsed.meta.fields ?? []
  const missing = REQUIRED_COLUMNS.filter((c) => !fields.includes(c))
  if (missing.length > 0) {
    throw new Error(
      `El archivo no parece una exportación CSV de ManaBox. Faltan las columnas: ${missing.join(', ')}.`,
    )
  }

  const warnings: string[] = []
  for (const err of parsed.errors.slice(0, 20)) {
    warnings.push(`Fila ${(err.row ?? 0) + 2}: ${err.message}`)
  }

  const entries: CollectionEntry[] = []
  parsed.data.forEach((row, i) => {
    const name = (row['Name'] ?? '').trim()
    const quantity = toNumber(row['Quantity'])
    if (!name || quantity == null || quantity <= 0) {
      warnings.push(`Fila ${i + 2}: sin nombre o cantidad válida, se ignora.`)
      return
    }
    entries.push({
      binderName: (row['Binder Name'] ?? '').trim(),
      binderType: (row['Binder Type'] ?? '').trim(),
      name,
      setCode: (row['Set code'] ?? '').trim(),
      setName: (row['Set name'] ?? '').trim(),
      collectorNumber: (row['Collector number'] ?? '').trim(),
      finish: (row['Foil'] ?? 'normal').trim() || 'normal',
      rarity: (row['Rarity'] ?? '').trim(),
      quantity,
      manaboxId: (row['ManaBox ID'] ?? '').trim(),
      scryfallId: (row['Scryfall ID'] ?? '').trim(),
      purchasePrice: toNumber(row['Purchase price']),
      purchaseCurrency: (row['Purchase price currency'] ?? '').trim(),
      misprint: bool(row['Misprint']),
      altered: bool(row['Altered']),
      signed: bool(row['Signed']),
      condition: (row['Condition'] ?? '').trim(),
      language: (row['Language'] ?? '').trim(),
      proxy: bool(row['Proxy']),
      added: (row['Added'] ?? '').trim(),
    })
  })

  return { entries, warnings }
}

const RARITY_ORDER = ['common', 'uncommon', 'rare', 'mythic', 'special', 'bonus']

/** Agrupa las filas por nombre de carta, que es lo que importa para construir mazos. */
export function groupByName(
  entries: CollectionEntry[],
  cards: Map<string, CardData> = new Map(),
): OwnedCard[] {
  const byName = new Map<string, OwnedCard>()
  for (const e of entries) {
    let owned = byName.get(e.name)
    if (!owned) {
      owned = { name: e.name, quantity: 0, entries: [], binders: [], rarity: e.rarity }
      byName.set(e.name, owned)
    }
    owned.quantity += e.quantity
    owned.entries.push(e)
    if (e.binderName && !owned.binders.includes(e.binderName)) owned.binders.push(e.binderName)
    if (RARITY_ORDER.indexOf(e.rarity) > RARITY_ORDER.indexOf(owned.rarity)) owned.rarity = e.rarity
    if (!owned.card) owned.card = cards.get(e.scryfallId)
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** Precio actual (Scryfall, EUR) de una copia según su acabado. null si no hay precio. */
export function currentPrice(e: CollectionEntry, card?: CardData): number | null {
  if (!card) return null
  if (e.finish === 'normal') return card.priceEur ?? card.priceEurFoil
  // foil y etched: Scryfall solo da eur_foil; si no hay, usamos el normal.
  return card.priceEurFoil ?? card.priceEur
}

export interface ValueSummary {
  /** Lo que pagaste, según el precio de compra de ManaBox. */
  paid: number
  /** Valor hoy, con los precios de Scryfall. Solo cuenta las copias con precio en ambos lados para la diferencia. */
  current: number
  /** Diferencia (actual − pagado) sobre las copias que tienen ambos precios. */
  change: number
  changeBase: number
  /** Copias sin precio actual en Scryfall. */
  unpriced: number
}

export function valueOf(entries: CollectionEntry[], cards: Map<string, CardData>): ValueSummary {
  let paid = 0, current = 0, change = 0, changeBase = 0, unpriced = 0
  for (const e of entries) {
    const now = currentPrice(e, cards.get(e.scryfallId))
    paid += (e.purchasePrice ?? 0) * e.quantity
    if (now == null) {
      unpriced += e.quantity
      continue
    }
    current += now * e.quantity
    if (e.purchasePrice != null) {
      change += (now - e.purchasePrice) * e.quantity
      changeBase += e.purchasePrice * e.quantity
    }
  }
  return { paid, current, change, changeBase, unpriced }
}

export interface CollectionStats {
  totalCards: number
  uniqueNames: number
  uniquePrintings: number
  purchaseValue: number
  currency: string
  byBinder: { name: string; quantity: number }[]
}

export function collectionStats(entries: CollectionEntry[]): CollectionStats {
  const binders = new Map<string, number>()
  const names = new Set<string>()
  const printings = new Set<string>()
  let totalCards = 0
  let purchaseValue = 0
  const currencies = new Map<string, number>()
  for (const e of entries) {
    totalCards += e.quantity
    names.add(e.name)
    printings.add(`${e.scryfallId}|${e.finish}`)
    purchaseValue += (e.purchasePrice ?? 0) * e.quantity
    const b = e.binderName || '(sin carpeta)'
    binders.set(b, (binders.get(b) ?? 0) + e.quantity)
    if (e.purchaseCurrency) currencies.set(e.purchaseCurrency, (currencies.get(e.purchaseCurrency) ?? 0) + 1)
  }
  const currency = [...currencies.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'EUR'
  return {
    totalCards,
    uniqueNames: names.size,
    uniquePrintings: printings.size,
    purchaseValue,
    currency,
    byBinder: [...binders.entries()]
      .map(([name, quantity]) => ({ name, quantity }))
      .sort((a, b) => b.quantity - a.quantity),
  }
}
