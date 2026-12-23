import { markChanged } from './local'
import { newId } from './names'
import type { RoleTargets } from './targets'

/** Mazos guardados en este navegador. */
export interface SavedDeck {
  id: string
  name: string
  commanderId: string
  commanderName: string
  /** Segundo comandante (compañero, trasfondo…). */
  partnerName?: string
  /** Compañero de fuera del mazo (habilidad «companion»). */
  companionName?: string
  /** Nombres de cartas (sin el comandante). Las básicas pueden repetirse. */
  cards: string[]
  notes?: string
  source: 'auto' | 'ia' | 'manual' | 'importado'
  updatedAt: string
  createdAt?: string
  /** Montado de verdad: reserva sus copias. Si no se dice nada, se da por montado. */
  built?: boolean
  /** Objetivos de rampa, robo… propios de este mazo. */
  targets?: RoleTargets
}

const KEY = 'saved-decks'

function changed() {
  markChanged()
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('decks-change'))
}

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
  const now = new Date().toISOString()
  const before = listDecks()
  const prev = before.find((d) => d.id === deck.id)
  const full: SavedDeck = { ...deck, id: deck.id ?? newId(), createdAt: deck.createdAt ?? prev?.updatedAt ?? now, updatedAt: now }
  const all = before.filter((d) => d.id !== full.id)
  all.unshift(full)
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* almacenamiento lleno o bloqueado */
  }
  changed()
  return full
}

export function deleteDeck(id: string) {
  localStorage.setItem(KEY, JSON.stringify(listDecks().filter((d) => d.id !== id)))
  changed()
}

export function savedDeckToText(d: SavedDeck): string {
  const counts = new Map<string, number>()
  for (const c of d.cards) counts.set(c, (counts.get(c) ?? 0) + 1)
  return [`1 ${d.commanderName}`, ...(d.partnerName ? [`1 ${d.partnerName}`] : []), '', ...[...counts].map(([n, q]) => `${q} ${n}`)].join('\n')
}
