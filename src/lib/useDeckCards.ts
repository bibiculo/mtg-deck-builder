import { useEffect, useMemo, useState } from 'react'
import { BASIC_NAME, normName } from './names'
import { cheapestPrints, lookupNames } from './scryfall'
import type { CardData, OwnedCard } from './types'

/** Datos de las cartas de una lista: de tu colección si las tienes y, si no, de Scryfall. */
export function useDeckCards(names: string[], owned: OwnedCard[]) {
  const [extra, setExtra] = useState<Map<string, CardData>>(new Map())
  const [notFound, setNotFound] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const mine = useMemo(() => new Map(owned.filter((o) => o.card).map((o) => [normName(o.name), o.card!])), [owned])
  const wanted = [...new Set(names.map(normName))].filter((n) => !mine.has(n) && !extra.has(n) && !notFound.has(n)).join('\n')

  useEffect(() => {
    if (!wanted) return
    let alive = true
    lookupNames(wanted.split('\n'))
      .then(async (r) => {
        // La edición por defecto a veces no se vende en Cardmarket: usamos la más barata que sí tenga precio.
        const bare = [...r.found.values()].filter((c) => c.priceEur == null && !BASIC_NAME.test(c.name))
        const priced = bare.length ? await cheapestPrints(bare.map((c) => c.name)).catch(() => new Map<string, CardData>()) : new Map<string, CardData>()
        for (const [n, c] of r.found) r.found.set(n, priced.get(normName(c.name)) ?? c)
        return r
      })
      .then((r) => {
        if (!alive) return
        setError(null)
        setExtra((m) => new Map([...m, ...[...r.found].map(([n, c]) => [normName(n), c] as const)]))
        setNotFound((s) => new Set([...s, ...r.notFound.map(normName)]))
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      alive = false
    }
  }, [wanted, attempt])

  const get = useMemo(() => (name: string) => mine.get(normName(name)) ?? extra.get(normName(name)), [mine, extra])
  return { get, loading: !!wanted && !error, error, retry: () => { setError(null); setAttempt((n) => n + 1) }, notFound }
}
