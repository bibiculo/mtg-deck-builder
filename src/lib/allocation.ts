import type { SavedDeck } from './decks'
import { BASIC_NAME, normName } from './names'
import type { CollectionEntry } from './types'

/**
 * Reparto de tus copias entre los mazos montados. Los mazos más antiguos eligen primero;
 * una copia asignada a mano a un mazo solo puede ir a ese mazo.
 */
export interface Allocation {
  /** Fila de la colección → cuántas copias usa cada mazo. */
  byEntry: Map<string, { deckId: string; qty: number }[]>
  /** Mazo → cartas de las que no quedan copias para él. */
  short: Map<string, { name: string; need: number; have: number }[]>
  /** Copias libres por carta. */
  free: (name: string) => number
  /** En qué mazos están las copias de una carta. */
  usedBy: (name: string) => { deckId: string; qty: number }[]
}

export const isBuilt = (d: SavedDeck) => d.built !== false

/** Cartas que necesita un mazo (comandantes incluidos, sin básicas). */
export function deckNeeds(d: SavedDeck): Map<string, { name: string; qty: number }> {
  const m = new Map<string, { name: string; qty: number }>()
  for (const n of [d.commanderName, d.partnerName, d.companionName, ...d.cards]) {
    if (!n || BASIC_NAME.test(n)) continue
    const k = normName(n)
    const x = m.get(k)
    if (x) x.qty++
    else m.set(k, { name: n, qty: 1 })
  }
  return m
}

export function allocate(decks: SavedDeck[], entries: CollectionEntry[]): Allocation {
  const byName = new Map<string, { e: CollectionEntry; left: number }[]>()
  for (const e of entries) {
    const k = normName(e.name)
    const row = { e, left: e.quantity }
    const l = byName.get(k)
    if (l) l.push(row)
    else byName.set(k, [row])
  }
  const byEntry: Allocation['byEntry'] = new Map()
  const short: Allocation['short'] = new Map()
  const used = new Map<string, { deckId: string; qty: number }[]>()
  const built = decks.filter(isBuilt).sort((a, b) => (a.createdAt ?? a.updatedAt).localeCompare(b.createdAt ?? b.updatedAt))
  const ids = new Set(built.map((d) => d.id))

  for (const d of built) {
    const missing: { name: string; need: number; have: number }[] = []
    for (const [k, { name, qty }] of deckNeeds(d)) {
      let need = qty
      const rows = byName.get(k) ?? []
      // Primero las asignadas a mano; después las libres, dejando para el final las de más valor (foil).
      const order = [
        ...rows.filter((r) => r.e.pin === d.id),
        ...rows.filter((r) => !r.e.pin || !ids.has(r.e.pin)).sort((a, b) => Number(a.e.finish !== 'normal') - Number(b.e.finish !== 'normal')),
      ]
      for (const r of order) {
        const take = Math.min(r.left, need)
        if (!take) continue
        r.left -= take
        need -= take
        const uid = r.e.uid ?? ''
        byEntry.set(uid, [...(byEntry.get(uid) ?? []), { deckId: d.id, qty: take }])
      }
      const got = qty - need
      if (got) used.set(k, [...(used.get(k) ?? []), { deckId: d.id, qty: got }])
      if (need) missing.push({ name, need: qty, have: got })
    }
    short.set(d.id, missing)
  }
  return {
    byEntry,
    short,
    free: (name) => (byName.get(normName(name)) ?? []).reduce((a, r) => a + (r.e.pin && ids.has(r.e.pin) ? 0 : r.left), 0),
    usedBy: (name) => used.get(normName(name)) ?? [],
  }
}
