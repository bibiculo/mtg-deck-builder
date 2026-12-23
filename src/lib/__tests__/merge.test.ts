import { describe, expect, it } from 'vitest'
import { blankEntry } from '../importers'
import { mergeCollections } from '../merge'

const e = (name: string, quantity: number, p = {}) => blankEntry({ name, quantity, scryfallId: `id-${name}`, binderName: 'bulk', ...p })
const mine = [e('A', 2, { purchasePrice: 3, pin: 'mazo' }), e('B', 1), e('C', 4)]
const file = [e('A', 5), e('C', 4), e('D', 1)]
const brief = (r: ReturnType<typeof mergeCollections>) => ({ added: r.added.map((l) => l.name), removed: r.removed.map((l) => l.name), changed: r.changed.map((l) => [l.name, l.before, l.after]), same: r.same })
const qty = (r: ReturnType<typeof mergeCollections>) => Object.fromEntries(r.entries.map((x) => [x.name, x.quantity]))

describe('volver a importar', () => {
  it('poner al día conserva lo que no está en el archivo', () => {
    const r = mergeCollections(mine, file, 'update')
    expect(brief(r)).toEqual({ added: ['D'], removed: [], changed: [['A', 2, 5]], same: 2 })
    expect(qty(r)).toEqual({ A: 5, B: 1, C: 4, D: 1 })
    expect(r.entries[0]).toMatchObject({ purchasePrice: 3, pin: 'mazo' })
  })
  it('reemplazar enseña las bajas', () => {
    const r = mergeCollections(mine, file, 'replace')
    expect(brief(r)).toEqual({ added: ['D'], removed: ['B'], changed: [['A', 2, 5]], same: 1 })
    expect(qty(r)).toEqual({ A: 5, C: 4, D: 1 })
  })
  it('sumar añade copias', () => {
    expect(qty(mergeCollections(mine, file, 'add'))).toEqual({ A: 7, B: 1, C: 8, D: 1 })
  })
  it('un archivo sin carpetas no duplica las cartas que ya están en una', () => {
    const two = [e('A', 2, { binderName: 'x' }), e('A', 3, { binderName: 'y' })]
    const r = mergeCollections(two, [e('A', 4, { binderName: '' })], 'update')
    expect(r.changed).toMatchObject([{ before: 5, after: 4 }])
    expect(r.entries.map((x) => [x.binderName, x.quantity])).toEqual([['x', 2], ['y', 2]])
  })
  it('no toca los datos originales', () => {
    mergeCollections(mine, file, 'add')
    expect(mine[0].quantity).toBe(2)
  })
})
