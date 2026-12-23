import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { looksLikeTable, parseTextList, readTable, tableToEntries, toNumber } from '../importers'

const file = (n: string) => readFileSync(new URL(`./fixtures/${n}.csv`, import.meta.url), 'utf8')
const parse = (n: string) => tableToEntries(readTable(file(n)))

describe('ManaBox', () => {
  it('lee las filas válidas y cuenta las inválidas', () => {
    const r = parse('manabox-sample')
    expect(r.format).toBe('manabox')
    expect(r.totalRows).toBe(5)
    expect(r.entries).toHaveLength(4)
    expect(r.skipped).toEqual([{ row: 6, reason: 'sin nombre de carta' }])
    expect(r.entries[0]).toMatchObject({ name: 'Urborg, Tomb of Yawgmoth', setCode: 'LTC', finish: 'normal', purchasePrice: 55.25, language: 'ja', scryfallId: '4116f1c7-9191-4d92-81ca-54d9ae3c8166', match: 'id' })
    expect(r.entries[3].purchasePrice).toBeNull()
  })
  it('acepta el BOM de Excel y un CSV con punto y coma', () => {
    expect(tableToEntries(readTable('\uFEFF' + file('manabox-sample'))).entries).toHaveLength(4)
    expect(tableToEntries(readTable('Name;Quantity;Set code\nSol Ring;2;C21\n')).entries[0]).toMatchObject({ name: 'Sol Ring', quantity: 2, setCode: 'C21' })
  })
  it('sin Scryfall ID deja las filas pendientes de reconocer, no las da por buenas', () => {
    const blank = file('manabox-sample').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '')
    const r = tableToEntries(readTable(blank))
    expect(r.entries).toHaveLength(4)
    expect(r.entries.every((e) => e.scryfallId === '' && e.match === undefined)).toBe(true)
  })
})

describe('otros programas', () => {
  it('Moxfield', () => {
    const r = parse('moxfield')
    expect(r.format).toBe('moxfield')
    expect(r.entries[0]).toMatchObject({ name: 'Sol Ring', quantity: 2, setCode: 'c21', collectorNumber: '263', finish: 'normal', condition: 'near_mint', language: 'en', purchasePrice: 1.2 })
    expect(r.entries[1]).toMatchObject({ finish: 'foil', condition: 'light_played', language: 'es', purchasePrice: null })
  })
  it('Archidekt', () => {
    const r = parse('archidekt')
    expect(r.format).toBe('archidekt')
    expect(r.entries[0]).toMatchObject({ quantity: 3, setCode: 'c21', setName: 'Commander 2021', match: 'id', language: 'en' })
    expect(r.entries[1]).toMatchObject({ finish: 'etched', condition: 'light_played', scryfallId: '', collectorNumber: '52' })
  })
  it('Deckbox: la edición viene por su nombre', () => {
    const r = parse('deckbox')
    expect(r.format).toBe('deckbox')
    expect(r.entries[0]).toMatchObject({ quantity: 4, setCode: '', setName: "Baldur's Gate", collectorNumber: '187', finish: 'foil', condition: 'played', language: 'de', signed: true, purchasePrice: 1.5, purchaseCurrency: 'USD' })
  })
  it('TCGplayer: nombre limpio y número sin el total', () => {
    const r = parse('tcgplayer')
    expect(r.format).toBe('tcgplayer')
    expect(r.entries[0]).toMatchObject({ name: 'Krenko, Mob Boss', setCode: 'RVR', collectorNumber: '12', finish: 'foil' })
  })
})

describe('CSV genérico', () => {
  it('adivina columnas y distingue código de nombre de edición por sus valores', () => {
    const code = readTable('Carta,Cantidad,Edition\nSol Ring,1,C21\n')
    expect(code.format).toBe('generic')
    expect(code.mapping).toMatchObject({ name: 'Carta', quantity: 'Cantidad', setCode: 'Edition' })
    expect(readTable('Card,Qty,Edition\nSol Ring,1,Commander 2021\n').mapping).toMatchObject({ setName: 'Edition' })
  })
  it('permite repartir las columnas a mano', () => {
    const t = readTable('a,b\n3,Sol Ring\n')
    expect(() => tableToEntries(t)).toThrow(/nombre/)
    expect(tableToEntries(t, { name: 'b', quantity: 'a' }).entries[0]).toMatchObject({ name: 'Sol Ring', quantity: 3 })
  })
  it('suma las filas idénticas y dice cuántas eran', () => {
    const r = tableToEntries(readTable('Name,Quantity,Set code\nSol Ring,1,C21\nSol Ring,2,C21\nSol Ring,1,CMM\n'))
    expect(r.duplicates).toBe(1)
    expect(r.entries.map((e) => e.quantity)).toEqual([3, 1])
  })
  it('avisa si es un Excel', () => {
    expect(() => readTable('PK\u0003\u0004')).toThrow(/Excel/)
  })
})

describe('lista pegada', () => {
  it('lee cantidades, edición, número y foil', () => {
    const r = parseTextList('4 Lightning Bolt\n1x Sol Ring (C21) 263 *F*\nAnillo solar')
    expect(r.entries).toHaveLength(3)
    expect(r.entries[0]).toMatchObject({ name: 'Lightning Bolt', quantity: 4, finish: 'normal' })
    expect(r.entries[1]).toMatchObject({ name: 'Sol Ring', setCode: 'C21', collectorNumber: '263', finish: 'foil' })
  })
  it('se distingue de una tabla aunque el nombre lleve coma', () => {
    expect(looksLikeTable('1 Krenko, Mob Boss\n1 Sol Ring')).toBe(false)
    expect(looksLikeTable('Krenko, Mob Boss')).toBe(false)
    expect(looksLikeTable('Name,Quantity\nSol Ring,1')).toBe(true)
  })
})

it('entiende precios con coma, punto y símbolo', () => {
  expect(['1,50', '$1,234.50', '1.234,50 €', '', 'abc'].map(toNumber)).toEqual([1.5, 1234.5, 1234.5, null, null])
})
