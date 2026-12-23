import { allocate, isBuilt } from './allocation'
import type { SavedDeck } from './decks'
import { normName } from './names'
import type { CollectionEntry } from './types'
import type { WishItem } from './wishlist'

export interface ShoppingItem {
  name: string
  qty: number
  /** Mazos que la necesitan. */
  decks: { id: string; name: string }[]
  wished: boolean
}

/**
 * Todo lo que hay que comprar para tener montados a la vez los mazos elegidos, más los deseos.
 * Se descuentan las copias que ya usa cada mazo. Una carta deseada que ya hace falta para un mazo no se cuenta dos veces.
 */
export function shoppingList(decks: SavedDeck[], entries: CollectionEntry[], wishes: WishItem[], selected?: Set<string>): ShoppingItem[] {
  const chosen = decks.filter((d) => !selected || selected.has(d.id))
  // Los mazos montados que no se han elegido siguen reservando sus copias.
  const all = decks.filter((d) => isBuilt(d) || chosen.includes(d)).map((d) => (chosen.includes(d) ? { ...d, built: true } : d))
  const { short } = allocate(all, entries)
  const items = new Map<string, ShoppingItem>()
  for (const d of chosen)
    for (const m of short.get(d.id) ?? []) {
      const k = normName(m.name)
      const it = items.get(k) ?? { name: m.name, qty: 0, decks: [], wished: false }
      it.qty += m.need - m.have
      it.decks.push({ id: d.id, name: d.name })
      items.set(k, it)
    }
  for (const w of wishes) {
    const k = normName(w.name)
    const it = items.get(k)
    if (it) {
      it.wished = true
      it.qty = Math.max(it.qty, w.qty ?? 1)
    } else items.set(k, { name: w.name, qty: w.qty ?? 1, decks: [], wished: true })
  }
  return [...items.values()]
}

/** «1 Sol Ring» por línea, como aceptan Cardmarket (Wants → Add Decklist) y casi todas las tiendas. */
export const toStoreText = (items: { name: string; qty: number }[], frontOnly = false) => items.map((i) => `${i.qty} ${frontOnly ? i.name.split(' // ')[0] : i.name}`).join('\n')

export const cardmarketSearch = (name: string) => `https://www.cardmarket.com/es/Magic/Products/Search?searchString=${encodeURIComponent(name.split(' // ')[0])}`

