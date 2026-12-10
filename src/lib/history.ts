import { readJson, writeJson } from './local'

/** Historial del valor de la colección: un punto por día en que se actualizan los precios. */
export interface ValuePoint {
  /** Día, AAAA-MM-DD. */
  date: string
  current: number
  paid: number
}

const KEY = 'value-history'

export function listHistory(): ValuePoint[] {
  return readJson<ValuePoint[]>(KEY, [])
}

export function addPoint(history: ValuePoint[], p: ValuePoint): ValuePoint[] {
  const round = (n: number) => Math.round(n * 100) / 100
  const point = { date: p.date, current: round(p.current), paid: round(p.paid) }
  return [...history.filter((h) => h.date !== p.date), point].sort((a, b) => a.date.localeCompare(b.date))
}

export function recordValue(p: ValuePoint): ValuePoint[] {
  const next = addPoint(listHistory(), p)
  writeJson(KEY, next)
  return next
}

export const today = () => new Date().toISOString().slice(0, 10)
