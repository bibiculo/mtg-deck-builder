import { createContext, useContext, useEffect, useState } from 'react'
import type { Allocation } from './allocation'
import { listDecks, type SavedDeck } from './decks'
import type { SavedCollection } from './storage'
import type { CardData, CollectionEntry, OwnedCard } from './types'

export interface AppData {
  collection: SavedCollection | null
  entries: CollectionEntry[]
  /** Tus cartas agrupadas por nombre. */
  owned: OwnedCard[]
  cards: Map<string, CardData>
  decks: SavedDeck[]
  alloc: Allocation
  binders: string[]
  /** Fecha de los precios («23 dic 2026»). */
  pricesAt: string
  /** Cambia la colección. Con `label`, avisa y deja deshacer. */
  updateEntries: (fn: (entries: CollectionEntry[]) => CollectionEntry[], label?: string, newCards?: CardData[]) => void
}

export const AppContext = createContext<AppData | null>(null)

export function useApp(): AppData {
  const v = useContext(AppContext)
  if (!v) throw new Error('Falta AppContext')
  return v
}

/** Tus mazos guardados, siempre al día. */
export function useDecks(): SavedDeck[] {
  const [decks, setDecks] = useState(listDecks)
  useEffect(() => {
    const on = () => setDecks(listDecks())
    window.addEventListener('decks-change', on)
    return () => window.removeEventListener('decks-change', on)
  }, [])
  return decks
}
