import { describe, expect, it, vi } from 'vitest'
import { accentPattern } from '../scryfall'
import { blankEntry } from '../importers'
import { dropBadIds, reportOf, resolveEntries } from '../resolve'

const sc = (id: string, name: string, set: string, collector_number: string, extra = {}) => ({ id, oracle_id: `o-${id}`, name, set, set_name: set.toUpperCase(), collector_number, rarity: 'rare', type_line: 'Artifact', prices: {}, legalities: {}, lang: 'en', ...extra })
const DB = [sc('sol', 'Sol Ring', 'c21', '263'), sc('myr', 'Myr Sire', 'cmm', '400'), sc('krenko', 'Krenko, Mob Boss', 'ddt', '52'), sc('lim', "Lim-Dûl's Vault", 'c13', '197'), sc('fire', 'Fire // Ice', 'dmr', '215')]
const loose = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Scryfall de mentira, con el mismo comportamiento que el real en los casos que nos importan. */
const api = vi.fn(async (url: string, init?: RequestInit) => {
  if (url.endsWith('/sets')) return new Response(JSON.stringify({ data: [{ name: 'Commander 2021', code: 'c21' }] }))
  if (url.includes('/cards/search')) {
    const q = decodeURIComponent(url)
    const hit = /anillo.solar/i.test(q)
    return hit ? new Response(JSON.stringify({ data: [sc('sol-es', 'Sol Ring', 'trc', '1', { lang: 'es', printed_name: 'Anillo solar', oracle_id: 'o-sol' })] })) : new Response('{}', { status: 404 })
  }
  const ids = JSON.parse(init!.body as string).identifiers as { name?: string; set?: string; collector_number?: string; oracle_id?: string }[]
  const find = (i: (typeof ids)[0]) =>
    DB.find((c) => (i.oracle_id ? c.oracle_id === i.oracle_id : i.collector_number ? c.set === i.set && c.collector_number === i.collector_number : c.name.split(' // ').some((p) => loose(p) === loose(i.name!)) && (!i.set || c.set === i.set)))
  return new Response(JSON.stringify({ data: ids.map(find).filter(Boolean), not_found: ids.filter((i) => !find(i)) }))
}) as unknown as typeof fetch
const run = async (...list: Partial<ReturnType<typeof blankEntry>>[]) => (await resolveEntries(list.map((e) => blankEntry({ name: '', ...e })), undefined, api)).entries

describe('reconocer cartas sin Scryfall ID', () => {
  it('por edición y número', async () => {
    const [e] = await run({ name: 'Sol Ring', setCode: 'C21', collectorNumber: '263' })
    expect(e).toMatchObject({ scryfallId: 'sol', match: 'exact', setCode: 'C21', rarity: 'rare' })
  })
  it('si el número es de otra carta, manda el nombre', async () => {
    const [e] = await run({ name: 'Sol Ring', setCode: 'CMM', collectorNumber: '400' })
    expect(e).toMatchObject({ name: 'Sol Ring', scryfallId: 'sol', match: 'name' })
  })
  it('por nombre y edición si falta el número, y por el nombre de la edición', async () => {
    const [a, b] = await run({ name: 'Krenko, Mob Boss', setCode: 'ddt' }, { name: 'Sol Ring', setName: 'Commander 2021' })
    expect(a).toMatchObject({ scryfallId: 'krenko', match: 'set' })
    expect(b).toMatchObject({ scryfallId: 'sol', match: 'set' })
  })
  it('por una sola cara, sin tildes o en español', async () => {
    const r = await run({ name: 'Fire' }, { name: "Lim-Dul's Vault" }, { name: 'Anillo solar' })
    expect(r.map((e) => [e.name, e.scryfallId, e.originalName])).toEqual([['Fire // Ice', 'fire', 'Fire'], ["Lim-Dûl's Vault", 'lim', "Lim-Dul's Vault"], ['Sol Ring', 'sol', 'Anillo solar']])
  })
  it('marca lo que no existe y lo cuenta en el informe', async () => {
    const entries = await run({ name: 'Carta Inventada', quantity: 2 }, { name: 'Sol Ring' }, { name: 'X', scryfallId: 'ya', match: 'id' })
    expect(entries[0]).toMatchObject({ match: 'none', scryfallId: '' })
    const r = reportOf({ totalRows: 4, duplicates: 1, skipped: [] }, entries)
    expect(r).toMatchObject({ rows: 4, copies: 4, withId: 1, resolved: 1, guessed: 1, duplicates: 1 })
    expect(r.unknown.map((e) => e.name)).toEqual(['Carta Inventada'])
  })
  it('un ID que ya no existe vuelve a buscarse', () => {
    const [e] = dropBadIds([blankEntry({ name: 'Sol Ring', scryfallId: 'viejo', match: 'id' })], ['viejo'])
    expect(e).toMatchObject({ scryfallId: '', match: undefined })
  })
})

it('el buscador tolera que falten las tildes', () => {
  expect('Relámpago').toMatch(new RegExp(accentPattern('relampago'), 'i'))
  expect("Lim-Dûl's Vault").toMatch(new RegExp(accentPattern('lim dul'), 'i'))
  expect(accentPattern('a/b(')).toBe('[aáàâä].b.')
})
