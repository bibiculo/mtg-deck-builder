import { readFileSync, existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { collectionStats, currentPrice, groupByName, topMovers, valueByBinder, valueOf } from '../collection'
import { readTable, tableToEntries } from '../importers'
import type { CardData, CollectionEntry } from '../types'

const sample = readFileSync(new URL('./fixtures/manabox-sample.csv', import.meta.url), 'utf8')

const parse = (t: string) => tableToEntries(readTable(t))

describe('groupByName y collectionStats', () => {
  it('agrupa impresiones de la misma carta', () => {
    const { entries } = parse(sample)
    const owned = groupByName(entries)
    const gandalf = owned.find((c) => c.name.startsWith('Gandalf'))!
    expect(gandalf.quantity).toBe(3)
    expect(gandalf.binders).toEqual(['uwu', 'bulk'])
    expect(owned).toHaveLength(3)
  })

  it('calcula los totales', () => {
    const s = collectionStats(parse(sample).entries)
    expect(s.totalCards).toBe(5)
    expect(s.uniqueNames).toBe(3)
    expect(s.purchaseValue).toBeCloseTo(55.25 + 0.13 + 0.1)
    expect(s.currency).toBe('EUR')
    expect(s.byBinder[0]).toEqual({ name: 'bulk', quantity: 3 })
  })
})

// Prueba opcional con una exportación real: MANABOX_CSV=/ruta/al/archivo.csv npm test
const realPath = process.env.MANABOX_CSV
describe.skipIf(!realPath || !existsSync(realPath))('exportación real de ManaBox', () => {
  it('se importa sin errores', () => {
    const { entries, skipped, errors } = parse(readFileSync(realPath!, 'utf8'))
    const s = collectionStats(entries)
    console.log(
      `${entries.length} filas, ${s.totalCards} cartas, ${s.uniqueNames} nombres, ${s.purchaseValue.toFixed(2)} ${s.currency}, avisos: ${skipped.length + errors.length}`,
    )
    expect(entries.length).toBeGreaterThan(0)
    expect(skipped).toEqual([])
  })
})

describe('valor actual', () => {
  const card = { id: 'a', priceEur: 2, priceEurFoil: 5 } as CardData
  const entry = (finish: string, qty: number, purchasePrice: number | null) =>
    ({ scryfallId: 'a', finish, quantity: qty, purchasePrice }) as CollectionEntry

  it('usa el precio foil para foil y etched, y el normal para normal', () => {
    expect(currentPrice(entry('normal', 1, 1), card)).toBe(2)
    expect(currentPrice(entry('foil', 1, 1), card)).toBe(5)
    expect(currentPrice(entry('etched', 1, 1), card)).toBe(5)
    expect(currentPrice(entry('foil', 1, 1), { ...card, priceEurFoil: null })).toBe(2)
    expect(currentPrice(entry('normal', 1, 1), undefined)).toBeNull()
  })

  it('suma valor actual y subida respecto a lo pagado', () => {
    const cards = new Map([['a', card]])
    const v = valueOf([entry('normal', 3, 1), entry('foil', 1, 6), entry('normal', 1, null), { ...entry('normal', 2, 1), scryfallId: 'x' }], cards)
    expect(v.current).toBe(3 * 2 + 5 + 2)
    expect(v.paid).toBe(3 + 6 + 2)
    expect(v.change).toBe(3 * (2 - 1) + (5 - 6))
    expect(v.changeBase).toBe(3 + 6)
    expect(v.unpriced).toBe(2)
  })
})

describe('control de valor', () => {
  const cards = new Map([['a', { id: 'a', priceEur: 5, priceEurFoil: null }], ['b', { id: 'b', priceEur: 1, priceEurFoil: null }]] as [string, CardData][])
  const e = (scryfallId: string, binderName: string, quantity: number, purchasePrice: number | null) => ({ scryfallId, name: scryfallId, binderName, finish: 'normal', quantity, purchasePrice }) as CollectionEntry
  it('suma por carpeta', () => {
    const g = valueByBinder([e('b', 'x', 3, 1), e('a', 'y', 2, 1), e('a', '', 1, null)], cards)
    expect(g.map((x) => [x.name, x.copies, x.current])).toEqual([['y', 2, 10], ['(sin carpeta)', 1, 5], ['x', 3, 3]])
  })
  it('ordena subidas y bajadas por copia', () => {
    const m = topMovers([e('a', '', 1, 2), e('b', '', 9, 4)], cards, (x) => x.purchasePrice)
    expect(m.up.map((x) => [x.entry.name, x.diff])).toEqual([['a', 3]])
    expect(m.down.map((x) => [x.entry.name, x.diff])).toEqual([['b', -3]])
  })
})
