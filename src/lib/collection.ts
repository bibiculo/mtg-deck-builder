import type { CollectionEntry, OwnedCard, CardData } from './types'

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
    const card = cards.get(e.scryfallId)
    // Preferimos una impresión con precio.
    if (card && (!owned.card || (owned.card.priceEur == null && card.priceEur != null))) owned.card = card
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

export interface GroupValue {
  name: string
  copies: number
  current: number
  change: number
  changeBase: number
}

/** Valor por carpeta, de más a menos. */
export function valueByBinder(entries: CollectionEntry[], cards: Map<string, CardData>): GroupValue[] {
  const groups = new Map<string, CollectionEntry[]>()
  for (const e of entries) {
    const b = e.binderName.trim() || '(sin carpeta)'
    const g = groups.get(b)
    if (g) g.push(e)
    else groups.set(b, [e])
  }
  return [...groups]
    .map(([name, list]) => {
      const v = valueOf(list, cards)
      return { name, copies: list.reduce((a, e) => a + e.quantity, 0), current: v.current, change: v.change, changeBase: v.changeBase }
    })
    .sort((a, b) => b.current - a.current)
}

export interface Mover {
  entry: CollectionEntry
  from: number
  to: number
  /** Diferencia por copia. */
  diff: number
}

/** Lo que más ha subido y bajado por copia, comparando con un precio de referencia (de compra o de la última actualización). */
export function topMovers(entries: CollectionEntry[], cards: Map<string, CardData>, reference: (e: CollectionEntry) => number | null, limit = 5): { up: Mover[]; down: Mover[] } {
  const seen = new Set<string>()
  const all: Mover[] = []
  for (const entry of entries) {
    const to = currentPrice(entry, cards.get(entry.scryfallId))
    const from = reference(entry)
    if (to == null || from == null || from <= 0) continue
    const k = `${entry.scryfallId}|${entry.finish}|${from}`
    if (seen.has(k)) continue
    seen.add(k)
    all.push({ entry, from, to, diff: to - from })
  }
  all.sort((a, b) => b.diff - a.diff)
  return { up: all.filter((m) => m.diff > 0.005).slice(0, limit), down: all.filter((m) => m.diff < -0.005).reverse().slice(0, limit) }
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
    printings.add(`${e.scryfallId || `${e.name}|${e.setCode}|${e.collectorNumber}`}|${e.finish}`)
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
