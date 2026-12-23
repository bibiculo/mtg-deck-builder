import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { readTable, tableToEntries } from '../importers'

it('la colección de ejemplo es un CSV válido con todas las cartas identificadas', () => {
  const r = tableToEntries(readTable(readFileSync(new URL('../../demo/demo-collection.csv', import.meta.url), 'utf8')))
  expect(r.entries.length).toBeGreaterThan(100)
  expect(r.skipped).toEqual([])
  expect(r.entries.every((e) => e.match === 'id')).toBe(true)
  expect(r.entries.some((e) => e.name === 'Krenko, Mob Boss')).toBe(true)
})
