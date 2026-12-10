import { markChanged } from './local'
/** Mazos guardados en este navegador. */
export interface SavedDeck {
  id: string
  name: string
  commanderId: string
  commanderName: string
  /** Nombres de cartas (sin el comandante). Las básicas pueden repetirse. */
  cards: string[]
  notes?: string
  source: 'auto' | 'ia' | 'manual' | 'importado'
  updatedAt: string
}

const KEY = 'saved-decks'

export function listDecks(): SavedDeck[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as SavedDeck[]
  } catch {
    return []
  }
}

export function getDeck(id: string): SavedDeck | undefined {
  return listDecks().find((d) => d.id === id)
}

export function saveDeck(deck: Omit<SavedDeck, 'id' | 'updatedAt'> & { id?: string }): SavedDeck {
  const full: SavedDeck = { ...deck, id: deck.id ?? Math.random().toString(36).slice(2, 10), updatedAt: new Date().toISOString() }
  const all = listDecks().filter((d) => d.id !== full.id)
  all.unshift(full)
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* almacenamiento lleno o bloqueado */
  }
  markChanged()
  return full
}

export function deleteDeck(id: string) {
  localStorage.setItem(KEY, JSON.stringify(listDecks().filter((d) => d.id !== id)))
  markChanged()
}

export function savedDeckToText(d: SavedDeck): string {
  const counts = new Map<string, number>()
  for (const c of d.cards) counts.set(c, (counts.get(c) ?? 0) + 1)
  return [`1 ${d.commanderName}`, '', ...[...counts].map(([n, q]) => `${q} ${n}`)].join('\n')
}

const BASIC = /^(Plains|Island|Swamp|Mountain|Forest|Wastes|Snow-Covered (Plains|Island|Swamp|Mountain|Forest))$/

export interface SharedCard {
  name: string
  /** Mazos que la usan. */
  decks: { id: string; name: string }[]
  /** Copias que tienes en la colección. */
  have: number
  /** true si no tienes copias suficientes para todos esos mazos a la vez. */
  short: boolean
}

/** Cartas (no básicas) que están en dos o más mazos a la vez. */
export function sharedCards(decks: SavedDeck[], haveByName: (name: string) => number): SharedCard[] {
  const uses = new Map<string, { id: string; name: string }[]>()
  for (const d of decks) {
    for (const n of new Set([d.commanderName, ...d.cards])) {
      if (BASIC.test(n)) continue
      const list = uses.get(n) ?? []
      list.push({ id: d.id, name: d.name })
      uses.set(n, list)
    }
  }
  return [...uses]
    .filter(([, ds]) => ds.length > 1)
    .map(([name, ds]) => {
      const have = haveByName(name)
      return { name, decks: ds, have, short: have < ds.length }
    })
    .sort((a, b) => Number(b.short) - Number(a.short) || b.decks.length - a.decks.length || a.name.localeCompare(b.name))
}
