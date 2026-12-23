import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { newId } from './names'
import { dropBadIds, resolveEntries } from './resolve'
import { fetchCardsById } from './scryfall'
import { clearCollection, loadCards, loadCollection, saveCards, saveCollection, savePriceSnapshot, type SavedCollection } from './storage'
import { toast } from './toast'
import { CARD_DATA_VERSION, type CardData, type CollectionEntry } from './types'

export interface Progress {
  done: number
  total: number
  label: string
}

const withUids = (c: SavedCollection): SavedCollection => (c.entries.every((e) => e.uid) ? c : { ...c, entries: c.entries.map((e) => (e.uid ? e : { ...e, uid: newId() })) })
const unresolved = (e: CollectionEntry) => !e.scryfallId && e.match !== 'none'

/** La colección guardada y los datos de sus cartas. Descarga sola lo que falte de Scryfall. */
export function useCollection() {
  const [collection, setState] = useState<SavedCollection | null>(null)
  const [cards, setCards] = useState<Map<string, CardData>>(new Map())
  const [loading, setLoading] = useState(true)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pricesAt, setPricesAt] = useState(() => localStorage.getItem('prices-at') ?? '')
  /** Sube cada vez que hay precios nuevos de toda la colección. */
  const [priceTick, setPriceTick] = useState(0)
  const latest = useRef<{ collection: SavedCollection | null; cards: Map<string, CardData> }>({ collection: null, cards: new Map() })
  const running = useRef(false)

  const put = useCallback((c: SavedCollection | null) => {
    latest.current.collection = c
    setState(c)
  }, [])
  const putCards = useCallback((list: CardData[]) => {
    if (!list.length) return
    const next = new Map(latest.current.cards)
    for (const c of list) next.set(c.id, c)
    latest.current.cards = next
    setCards(next)
  }, [])

  useEffect(() => {
    Promise.all([loadCollection(), loadCards()])
      .then(([c, cs]) => {
        latest.current.cards = cs
        setCards(cs)
        put(c && withUids(c))
      })
      .catch(() => setError('No se pudo leer la colección guardada en este navegador.'))
      .finally(() => setLoading(false))
  }, [put])

  const commit = useCallback(
    async (c: SavedCollection, list: CardData[] = []) => {
      const next = withUids(c)
      put(next)
      putCards(list)
      try {
        await saveCards(list)
        await saveCollection(next)
      } catch {
        setError('No se ha podido guardar en este navegador. Puede que no quede espacio o que esté en modo privado.')
      }
    },
    [put, putCards],
  )

  const updateEntries = useCallback(
    (fn: (entries: CollectionEntry[]) => CollectionEntry[], label?: string, list: CardData[] = []) => {
      const before = latest.current.collection ?? { entries: [], fileName: 'Añadida a mano', importedAt: new Date().toISOString() }
      commit({ ...before, entries: fn(before.entries) }, list)
      if (label) toast(label, { label: 'Deshacer', run: () => commit({ ...(latest.current.collection ?? before), entries: before.entries }) })
    },
    [commit],
  )

  const { toResolve, noData, stale } = useMemo(() => {
    let toResolve = 0
    const noData = new Set<string>(), stale = new Set<string>()
    for (const e of collection?.entries ?? []) {
      if (unresolved(e)) toResolve++
      else if (e.scryfallId) {
        const c = cards.get(e.scryfallId)
        if (!c) noData.add(e.scryfallId)
        else if (c.v !== CARD_DATA_VERSION) stale.add(e.scryfallId)
      }
    }
    return { toResolve, noData, stale }
  }, [collection, cards])

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e))

  const markPrices = useCallback(() => {
    const d = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
    localStorage.setItem('prices-at', d)
    setPricesAt(d)
    setPriceTick((n) => n + 1)
  }, [])

  /** Descarga por lotes. Guarda cada lote al llegar, pero solo repinta al final: con miles de cartas, recalcular cada vez es lento. */
  const fetchInto = useCallback(
    async (ids: string[], label: string) => {
      const got: CardData[] = []
      setProgress({ done: 0, total: ids.length, label })
      try {
        const { notFound } = await fetchCardsById(ids, (done, total, batch) => {
          got.push(...batch)
          setProgress({ done, total, label })
          saveCards(batch).catch(() => undefined)
        })
        return notFound
      } finally {
        putCards(got)
      }
    },
    [putCards],
  )

  /** Reconoce las cartas sin ID y descarga los datos que falten. */
  const sync = useCallback(async () => {
    if (running.current || !latest.current.collection) return
    running.current = true
    setError(null)
    try {
      const identify = async () => {
        const todo = (latest.current.collection?.entries ?? []).filter(unresolved)
        if (!todo.length) return
        const label = 'Reconociendo cartas sin identificador…'
        const r = await resolveEntries(todo, (done, total) => setProgress({ done, total, label }))
        const byUid = new Map(r.entries.map((e) => [e.uid, e]))
        const now = latest.current.collection
        if (!now) return
        // Puede que se haya editado algo mientras tanto: solo tocamos las filas que siguen sin reconocer.
        await commit({ ...now, entries: now.entries.map((e) => (unresolved(e) ? { ...e, ...byUid.get(e.uid), quantity: e.quantity } : e)) }, r.cards)
      }
      await identify()
      const ids = new Set((latest.current.collection?.entries ?? []).map((e) => e.scryfallId).filter((id) => id && latest.current.cards.get(id)?.v !== CARD_DATA_VERSION))
      if (ids.size) {
        const bad = await fetchInto([...ids], 'Descargando datos de Scryfall…')
        if (bad.length && latest.current.collection) {
          // Identificadores que ya no existen: buscamos esas cartas por edición y nombre.
          await commit({ ...latest.current.collection, entries: dropBadIds(latest.current.collection.entries, bad) })
          await identify()
        }
        markPrices()
      }
    } catch (e) {
      fail(e)
    } finally {
      setProgress(null)
      running.current = false
    }
  }, [commit, fetchInto, markPrices])

  const pending = toResolve + noData.size + stale.size
  const id = collection?.importedAt
  const hasPending = pending > 0
  useEffect(() => {
    // Se intenta una vez cuando aparece algo pendiente; si falla, queda el botón.
    if (!loading && id && hasPending) sync()
  }, [loading, id, hasPending, sync])

  const refreshPrices = useCallback(async () => {
    const c = latest.current.collection
    if (!c || running.current) return
    running.current = true
    setError(null)
    try {
      const ids = [...new Set(c.entries.map((e) => e.scryfallId).filter(Boolean))]
      const today = new Date().toDateString()
      // Guardamos los precios de antes (una vez al día) para poder decir qué ha cambiado.
      if (localStorage.getItem('prices-snap') !== today) {
        const prices: Record<string, [number | null, number | null]> = {}
        for (const i of ids) {
          const k = latest.current.cards.get(i)
          if (k) prices[i] = [k.priceEur, k.priceEurFoil]
        }
        await savePriceSnapshot({ date: localStorage.getItem('prices-at') ?? '', prices }).catch(() => undefined)
        localStorage.setItem('prices-snap', today)
      }
      await fetchInto(ids, 'Actualizando precios…')
      markPrices()
    } catch (e) {
      fail(e)
    } finally {
      setProgress(null)
      running.current = false
    }
  }, [fetchInto, markPrices])

  const remove = useCallback(async () => {
    await clearCollection()
    put(null)
  }, [put])

  return {
    collection, cards, loading, progress, error, setError, pricesAt, setPricesAt, priceTick, pending,
    /** Cartas sin ningún dato: mientras haya, no se pueden calcular mazos. */
    missing: toResolve + noData.size,
    commit, updateEntries, sync, refreshPrices, remove, setCollection: put,
  }
}
