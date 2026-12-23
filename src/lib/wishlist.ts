import type { CardData } from './types'
import { readJson, writeJson } from './local'

/** Lista de deseos: cartas que quieres comprar, con el precio de cuando las añadiste. */
export interface WishItem {
  name: string
  id?: string
  image?: string
  scryfallUri?: string
  addedAt: string
  /** Precio cuando la añadiste (EUR). */
  priceAdded: number | null
  /** Último precio conocido. */
  price: number | null
  checkedAt?: string
  /** Cuántas quieres (1 si no se dice). */
  qty?: number
  /** Avisar cuando cueste esto o menos (EUR). */
  target?: number
}

const KEY = 'wishlist'

export const cardPrice = (c: CardData): number | null => c.priceEur ?? c.priceEurFoil

export function listWishes(): WishItem[] {
  return readJson<WishItem[]>(KEY, [])
}

export function saveWishes(items: WishItem[]) {
  writeJson(KEY, items)
  window.dispatchEvent(new Event('wishlist-change'))
}

export function isWished(name: string, items = listWishes()) {
  return items.some((w) => w.name === name)
}

export function addWish(card: CardData, items = listWishes(), qty = 1): WishItem[] {
  if (isWished(card.name, items)) return items
  const p = cardPrice(card)
  const next = [
    { name: card.name, id: card.id, image: card.imageNormal ?? card.imageSmall ?? undefined, scryfallUri: card.scryfallUri, addedAt: new Date().toISOString(), priceAdded: p, price: p, checkedAt: new Date().toISOString(), ...(qty > 1 && { qty }) },
    ...items,
  ]
  saveWishes(next)
  return next
}

export function removeWish(name: string, items = listWishes()): WishItem[] {
  const next = items.filter((w) => w.name !== name)
  saveWishes(next)
  return next
}

/** Pone los precios nuevos. Las cartas que no vengan se quedan como estaban. */
export function withNewPrices(items: WishItem[], cards: CardData[]): WishItem[] {
  const byId = new Map(cards.map((c) => [c.id, c]))
  const byName = new Map(cards.map((c) => [c.name, c]))
  const now = new Date().toISOString()
  return items.map((w) => {
    const c = (w.id && byId.get(w.id)) || byName.get(w.name)
    if (!c) return w
    return { ...w, price: cardPrice(c) ?? w.price, checkedAt: now, image: w.image ?? c.imageNormal ?? undefined, scryfallUri: w.scryfallUri ?? c.scryfallUri }
  })
}

/** Cartas que ahora están más baratas que cuando las añadiste. */
export function priceDrops(items: WishItem[]): WishItem[] {
  return items.filter((w) => w.price != null && w.priceAdded != null && w.price < w.priceAdded - 0.005)
}

/** Alertas: con precio objetivo, cuando se alcanza; sin él, cuando baja de lo que costaba al apuntarla. */
export function wishAlerts(items: WishItem[]): WishItem[] {
  const drops = new Set(priceDrops(items))
  return items.filter((w) => (w.target != null ? w.price != null && w.price <= w.target : drops.has(w)))
}

export function updateWish(name: string, patch: Partial<WishItem>, items = listWishes()): WishItem[] {
  const next = items.map((w) => (w.name === name ? { ...w, ...patch } : w))
  saveWishes(next)
  return next
}

export function wishTotal(items: WishItem[]) {
  return items.reduce((a, w) => a + (w.price ?? 0) * (w.qty ?? 1), 0)
}

/** Vuelve a mirar los precios en Scryfall y guarda la lista. */
export async function refreshWishPrices(fetchById: (ids: string[]) => Promise<{ cards: CardData[] }>): Promise<WishItem[]> {
  const items = listWishes()
  if (!items.length) return items
  const ids = items.map((w) => w.id).filter((x): x is string => !!x)
  const { cards } = await fetchById(ids)
  const next = withNewPrices(listWishes(), cards)
  saveWishes(next)
  localStorage.setItem('wishlist-checked', new Date().toISOString())
  return next
}
