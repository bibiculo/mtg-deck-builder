import { readFileSync, existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { collectionStats, currentPrice, groupByName, parseManaBoxCsv, valueOf } from '../manabox'
import type { CardData, CollectionEntry } from '../types'

const sample = readFileSync(new URL('./fixtures/manabox-sample.csv', import.meta.url), 'utf8')

describe('parseManaBoxCsv', () => {
  it('lee las filas válidas y avisa de las inválidas', () => {
    const { entries, warnings } = parseManaBoxCsv(sample)
    expect(entries).toHaveLength(4)
    expect(warnings).toHaveLength(1)
    const urborg = entries[0]
    expect(urborg.name).toBe('Urborg, Tomb of Yawgmoth')
    expect(urborg.setCode).toBe('LTC')
    expect(urborg.finish).toBe('normal')
    expect(urborg.rarity).toBe('mythic')
    expect(urborg.purchasePrice).toBe(55.25)
    expect(urborg.language).toBe('ja')
    expect(urborg.scryfallId).toBe('4116f1c7-9191-4d92-81ca-54d9ae3c8166')
    expect(entries[3].purchasePrice).toBeNull()
  })

  it('acepta el BOM de Excel', () => {
    expect(parseManaBoxCsv('﻿' + sample).entries).toHaveLength(4)
  })

  it('rechaza archivos que no son de ManaBox', () => {
    expect(() => parseManaBoxCsv('foo,bar\n1,2\n')).toThrow(/ManaBox/)
  })
})

describe('groupByName y collectionStats', () => {
  it('agrupa impresiones de la misma carta', () => {
    const { entries } = parseManaBoxCsv(sample)
    const owned = groupByName(entries)
    const gandalf = owned.find((c) => c.name.startsWith('Gandalf'))!
    expect(gandalf.quantity).toBe(3)
    expect(gandalf.binders).toEqual(['uwu', 'bulk'])
    expect(owned).toHaveLength(3)
  })

  it('calcula los totales', () => {
    const s = collectionStats(parseManaBoxCsv(sample).entries)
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
    const { entries, warnings } = parseManaBoxCsv(readFileSync(realPath!, 'utf8'))
    const s = collectionStats(entries)
    console.log(
      `${entries.length} filas, ${s.totalCards} cartas, ${s.uniqueNames} nombres, ${s.purchaseValue.toFixed(2)} ${s.currency}, avisos: ${warnings.length}`,
    )
    expect(entries.length).toBeGreaterThan(0)
    expect(warnings).toEqual([])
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
