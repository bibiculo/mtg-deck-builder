import { looseName } from './names'
import type { CollectionEntry } from './types'

/**
 * Cómo aplicar un archivo nuevo sobre la colección que ya hay:
 * - update: pone al día las cantidades de lo que trae el archivo y conserva lo demás.
 * - add: suma las copias del archivo a las que ya tienes.
 * - replace: la colección pasa a ser exactamente el archivo.
 */
export type MergeMode = 'update' | 'add' | 'replace'

export interface DiffLine {
  name: string
  detail: string
  before: number
  after: number
}

export interface MergeResult {
  entries: CollectionEntry[]
  added: DiffLine[]
  removed: DiffLine[]
  changed: DiffLine[]
  same: number
}

export function mergeCollections(current: CollectionEntry[], incoming: CollectionEntry[], mode: MergeMode): MergeResult {
  // Si el archivo no trae carpetas (Moxfield, listas de texto…), no las tenemos en cuenta al comparar.
  const useBinder = incoming.some((e) => e.binderName)
  const useState = incoming.some((e) => e.condition || e.language)
  const key = (e: CollectionEntry) =>
    [
      e.scryfallId || `${looseName(e.name)}|${e.setCode.toLowerCase()}|${e.collectorNumber}`,
      e.finish,
      useBinder ? e.binderName.trim() : '',
      useState ? `${e.language || 'en'}|${e.condition || 'near_mint'}` : '',
    ].join('|')

  const group = (list: CollectionEntry[]) => {
    const m = new Map<string, CollectionEntry[]>()
    for (const e of list) {
      const k = key(e)
      const g = m.get(k)
      if (g) g.push(e)
      else m.set(k, [e])
    }
    return m
  }
  const qty = (l: CollectionEntry[] = []) => l.reduce((a, e) => a + e.quantity, 0)
  const line = (l: CollectionEntry[], before: number, after: number): DiffLine => ({
    name: l[0].name,
    detail: [l[0].setCode.toUpperCase(), l[0].finish !== 'normal' ? l[0].finish : '', useBinder ? l[0].binderName.trim() : ''].filter(Boolean).join(' · '),
    before,
    after,
  })

  const cur = group(current)
  const inc = group(incoming)
  const res: MergeResult = { entries: [], added: [], removed: [], changed: [], same: 0 }

  for (const [k, old] of cur) {
    const now = inc.get(k)
    const before = qty(old)
    const after = mode === 'add' ? before + qty(now) : now ? qty(now) : mode === 'replace' ? 0 : before
    if (after === before) res.same++
    else (after === 0 ? res.removed : res.changed).push(line(old, before, after))
    if (after === 0) continue
    // Conservamos las filas que ya había (con tus ediciones) y ajustamos la cantidad.
    let diff = after - before
    const rows = old.map((e) => ({ ...e }))
    if (diff > 0) {
      const extra = now!.find((e) => e.purchasePrice !== rows[0].purchasePrice && e.purchasePrice != null)
      if (mode === 'add' && extra) rows.push({ ...extra, quantity: diff })
      else rows[0].quantity += diff
    }
    for (let i = rows.length - 1; i >= 0 && diff < 0; i--) {
      const take = Math.min(rows[i].quantity, -diff)
      rows[i].quantity -= take
      diff += take
    }
    res.entries.push(...rows.filter((e) => e.quantity > 0))
  }
  for (const [k, list] of inc) {
    if (cur.has(k)) continue
    res.added.push(line(list, 0, qty(list)))
    res.entries.push(...list)
  }
  const byName = (a: DiffLine, b: DiffLine) => a.name.localeCompare(b.name)
  res.added.sort(byName)
  res.removed.sort(byName)
  res.changed.sort(byName)
  return res
}
