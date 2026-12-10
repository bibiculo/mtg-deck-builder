import { readFileSync, existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { collectionStats, groupByName, parseManaBoxCsv } from '../manabox'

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
