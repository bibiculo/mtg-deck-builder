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
  return full
}

export function deleteDeck(id: string) {
  localStorage.setItem(KEY, JSON.stringify(listDecks().filter((d) => d.id !== id)))
}

export function savedDeckToText(d: SavedDeck): string {
  const counts = new Map<string, number>()
  for (const c of d.cards) counts.set(c, (counts.get(c) ?? 0) + 1)
  return [`1 ${d.commanderName}`, '', ...[...counts].map(([n, q]) => `${q} ${n}`)].join('\n')
}
