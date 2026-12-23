import { looseName, newId } from './names'
import { fetchCollection, lookupSpanish, setCodesByName, type Identifier } from './scryfall'
import type { CardData, CollectionEntry, MatchKind } from './types'

export interface ResolveResult {
  entries: CollectionEntry[]
  /** Datos de Scryfall de las cartas encontradas, para no pedirlos otra vez. */
  cards: CardData[]
}

/** ¿El nombre del archivo es el de esta carta? (vale cualquiera de sus caras) */
export function sameCard(name: string, card: CardData): boolean {
  const n = looseName(name)
  return card.name.split(' // ').some((part) => looseName(part) === n) || looseName(card.printedName ?? '') === n
}

export function applyCard(e: CollectionEntry, c: CardData, match: MatchKind): CollectionEntry {
  return {
    ...e,
    name: c.name,
    scryfallId: c.id,
    setCode: c.set?.toUpperCase() ?? e.setCode,
    setName: c.setName ?? e.setName,
    collectorNumber: c.collectorNumber ?? e.collectorNumber,
    rarity: c.rarity ?? e.rarity,
    match,
    ...(e.name !== c.name && { originalName: e.originalName ?? e.name }),
  }
}

/**
 * Averigua qué carta es cada fila sin Scryfall ID: primero por edición y número (comprobando que el nombre coincide,
 * porque un número mal puesto daría otra carta), luego por nombre y edición, luego solo por nombre, y al final por
 * el nombre en español. Lo que no aparezca queda marcado como no reconocido.
 */
export async function resolveEntries(
  input: CollectionEntry[],
  onProgress?: (done: number, total: number) => void,
  fetchImpl: typeof fetch = fetch,
): Promise<ResolveResult> {
  const entries = input.map((e) => ({ ...e, uid: e.uid ?? newId() }))
  const cards = new Map<string, CardData>()
  let pending = entries.map((e, i) => ({ e, i })).filter(({ e }) => !e.scryfallId)
  const total = pending.length
  if (!total) return { entries, cards: [] }
  onProgress?.(0, total)

  const settle = (i: number, c: CardData, match: MatchKind) => {
    entries[i] = applyCard(entries[i], c, match) as (typeof entries)[number]
    cards.set(c.id, c)
  }
  const step = async <T extends Identifier>(want: (e: CollectionEntry) => T | null, key: (id: T) => string, cardKeys: (c: CardData) => string[], match: (e: CollectionEntry) => MatchKind) => {
    const ids = new Map<string, T>()
    for (const { e } of pending) {
      const id = want(e)
      if (id) ids.set(key(id), id)
    }
    if (!ids.size) return
    const res = await fetchCollection([...ids.values()], undefined, fetchImpl)
    const byKey = new Map<string, CardData>()
    for (const c of res.cards) for (const k of cardKeys(c)) if (!byKey.has(k)) byKey.set(k, c)
    pending = pending.filter(({ e, i }) => {
      const id = want(e)
      const c = id && byKey.get(key(id))
      if (!c || !sameCard(e.name, c)) return true
      settle(i, c, match(e))
      return false
    })
    onProgress?.(total - pending.length, total)
  }

  // Archivos que traen el nombre de la edición pero no el código (Deckbox).
  if (pending.some(({ e }) => !e.setCode && e.setName)) {
    const codes = await setCodesByName(fetchImpl).catch(() => new Map<string, string>())
    for (const { e } of pending) if (!e.setCode && e.setName) e.setCode = codes.get(looseName(e.setName)) ?? ''
  }

  const faces = (c: CardData) => [...new Set([looseName(c.name), ...c.name.split(' // ').map(looseName)])]
  const front = (e: CollectionEntry) => e.name.split(/\s*\/\/\s*/)[0]
  await step(
    (e) => (e.setCode && e.collectorNumber ? { set: e.setCode.toLowerCase(), collector_number: e.collectorNumber } : null),
    (id) => `${id.set}|${id.collector_number.toLowerCase()}`,
    (c) => [`${c.set}|${c.collectorNumber?.toLowerCase()}`],
    () => 'exact',
  )
  await step(
    (e) => (e.setCode ? { name: front(e), set: e.setCode.toLowerCase() } : null),
    (id) => `${id.set}|${looseName(id.name)}`,
    (c) => faces(c).map((n) => `${c.set}|${n}`),
    () => 'set',
  )
  await step((e) => ({ name: front(e) }), (id) => looseName(id.name), faces, () => 'name')

  if (pending.length) {
    const es = await lookupSpanish([...new Set(pending.map(({ e }) => e.name))], fetchImpl).catch(() => new Map<string, CardData>())
    pending = pending.filter(({ e, i }) => {
      const c = es.get(e.name)
      if (c) settle(i, c, 'name')
      return !c
    })
  }
  for (const { i } of pending) entries[i] = { ...entries[i], match: 'none' }
  onProgress?.(total, total)
  return { entries, cards: [...cards.values()] }
}

/** Scryfall IDs que ya no existen: se quitan para volver a buscar esas cartas por edición y nombre. */
export function dropBadIds(entries: CollectionEntry[], bad: string[]): CollectionEntry[] {
  const set = new Set(bad)
  return entries.map((e) => (set.has(e.scryfallId) ? { ...e, scryfallId: '', match: undefined } : e))
}

export interface ImportReport {
  rows: number
  copies: number
  withId: number
  /** Venían sin Scryfall ID y las hemos identificado. */
  resolved: number
  /** De ellas, aquellas en que hemos supuesto la edición o el número. */
  guessed: number
  unknown: CollectionEntry[]
  duplicates: number
  skipped: number
}

export function reportOf(p: { totalRows: number; duplicates: number; skipped: unknown[] }, entries: CollectionEntry[]): ImportReport {
  const guessed = entries.filter((e) => e.match === 'set' || e.match === 'name').length
  return {
    rows: p.totalRows,
    copies: entries.reduce((a, e) => a + e.quantity, 0),
    withId: entries.filter((e) => e.match === 'id').length,
    resolved: entries.filter((e) => e.match === 'exact').length + guessed,
    guessed,
    unknown: entries.filter((e) => !e.scryfallId),
    duplicates: p.duplicates,
    skipped: p.skipped.length,
  }
}

