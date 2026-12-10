import { describe, expect, it } from 'vitest'
import { priceDrops, withNewPrices, wishTotal, type WishItem } from '../wishlist'
import { addPoint } from '../history'
import { sharedCards, type SavedDeck } from '../decks'
import { pack, unpack, type Backup } from '../sync'
import type { CardData } from '../types'

describe('lista de deseos', () => {
  const w = (name: string, priceAdded: number, price: number, id?: string): WishItem => ({ name, id, addedAt: '2026-12-01', priceAdded, price })
  it('detecta las cartas que han bajado', () => {
    expect(priceDrops([w('A', 10, 8), w('B', 5, 6), w('C', 3, 3)]).map((x) => x.name)).toEqual(['A'])
    expect(wishTotal([w('A', 10, 8), w('B', 5, 6)])).toBe(14)
  })
  it('pone los precios nuevos por id o por nombre', () => {
    const cards = [{ id: 'x', name: 'A', priceEur: 7, priceEurFoil: null }, { id: 'y', name: 'B', priceEur: null, priceEurFoil: 9 }] as CardData[]
    const next = withNewPrices([w('A', 10, 10, 'x'), w('B', 5, 5), w('C', 1, 1)], cards)
    expect(next.map((i) => i.price)).toEqual([7, 9, 1])
    expect(next[0].priceAdded).toBe(10)
  })
})

describe('historial de valor', () => {
  it('guarda un punto por día y en orden', () => {
    let h = addPoint([], { date: '2026-12-10', current: 100.123, paid: 50 })
    h = addPoint(h, { date: '2026-12-08', current: 90, paid: 50 })
    h = addPoint(h, { date: '2026-12-10', current: 110, paid: 50 })
    expect(h).toEqual([
      { date: '2026-12-08', current: 90, paid: 50 },
      { date: '2026-12-10', current: 110, paid: 50 },
    ])
  })
})

describe('cartas en varios mazos', () => {
  const deck = (id: string, commanderName: string, cards: string[]): SavedDeck => ({ id, name: 'Mazo ' + id, commanderId: id, commanderName, cards, source: 'auto', updatedAt: '' })
  it('avisa cuando no hay copias para todos', () => {
    const decks = [deck('1', 'Atraxa', ['Sol Ring', 'Forest', 'Arcane Signet']), deck('2', 'Krenko', ['Sol Ring', 'Forest', 'Arcane Signet']), deck('3', 'Edgar', ['Sol Ring'])]
    const have = (n: string) => ({ 'Sol Ring': 2, 'Arcane Signet': 2 })[n] ?? 0
    const s = sharedCards(decks, have)
    expect(s.map((x) => [x.name, x.decks.length, x.short])).toEqual([
      ['Sol Ring', 3, true],
      ['Arcane Signet', 2, false],
    ])
  })
})

describe('copia de seguridad', () => {
  it('se comprime y se recupera igual', async () => {
    const b: Backup = { app: 'forja-de-mazos', version: 1, savedAt: '2026-12-10T10:00:00.000Z', collection: { entries: [], fileName: 'x.csv', importedAt: 'y' }, local: { wishlist: '[]' } }
    const text = await pack(b)
    expect(text.startsWith('FORJA1:')).toBe(true)
    expect(await unpack(text)).toEqual(b)
    await expect(unpack('{"hola":1}')).rejects.toThrow()
  })
})
