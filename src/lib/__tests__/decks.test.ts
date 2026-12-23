import { describe, expect, it } from 'vitest'
import { allocate } from '../allocation'
import type { SavedDeck } from '../decks'
import { countRole, diagnose } from '../explain'
import { blankEntry } from '../importers'
import { canPair, checkDeck, maxCopies } from '../legality'
import { manaBalance, manaCurve } from '../mana'
import { decodeDeck, encodeDeck } from '../share'
import { shoppingList, toStoreText } from '../shopping'
import { ROLE_TARGET } from '../targets'
import { buildDeck } from '../analysis'
import { card, own } from './helpers'

const deck = (id: string, cards: string[], p: Partial<SavedDeck> = {}): SavedDeck => ({ id, name: `Mazo ${id}`, commanderId: id, commanderName: `Cmd ${id}`, cards, source: 'auto', createdAt: `2026-01-0${id}`, updatedAt: '', ...p })
const have = (name: string, quantity: number, p = {}) => blankEntry({ name, quantity, uid: `${name}-${JSON.stringify(p)}`, ...p })

describe('copias en mazos', () => {
  it('el mazo más antiguo se queda la copia y el otro sabe que le falta', () => {
    const a = allocate([deck('2', ['Sol Ring']), deck('1', ['Sol Ring', 'Forest'])], [have('Sol Ring', 1)])
    expect(a.usedBy('Sol Ring')).toEqual([{ deckId: '1', qty: 1 }])
    expect(a.short.get('2')!.map((s) => s.name)).toContain('Sol Ring')
    expect(a.short.get('1')!.map((s) => s.name)).not.toContain('Forest')
    expect(a.free('Sol Ring')).toBe(0)
  })
  it('respeta la copia asignada a mano', () => {
    const a = allocate([deck('1', ['Sol Ring']), deck('2', ['Sol Ring'])], [have('Sol Ring', 1, { pin: '2' })])
    expect(a.usedBy('Sol Ring')).toEqual([{ deckId: '2', qty: 1 }])
  })
  it('una idea sin montar no reserva nada', () => {
    const a = allocate([deck('1', ['Sol Ring'], { built: false })], [have('Sol Ring', 1)])
    expect(a.free('Sol Ring')).toBe(1)
  })
})

describe('lista de compra', () => {
  const wish = (name: string, qty?: number) => ({ name, qty, addedAt: '', priceAdded: null, price: null })
  it('suma lo que falta en todos los mazos descontando copias asignadas', () => {
    const decks = [deck('1', ['Sol Ring', 'Bolt']), deck('2', ['Sol Ring']), deck('3', ['Sol Ring'])]
    const entries = [have('Sol Ring', 1), ...['1', '2', '3'].map((i) => have(`Cmd ${i}`, 1))]
    const l = shoppingList(decks, entries, [wish('Sol Ring'), wish('Ponder', 2)])
    expect(l).toMatchObject([
      { name: 'Bolt', qty: 1, wished: false },
      { name: 'Sol Ring', qty: 2, decks: [{ id: '2' }, { id: '3' }], wished: true },
      { name: 'Ponder', qty: 2, decks: [], wished: true },
    ])
    expect(toStoreText(l)).toBe('1 Bolt\n2 Sol Ring\n2 Ponder')
  })
  it('un mazo montado que no eliges sigue guardando sus copias', () => {
    const l = shoppingList([deck('1', ['Sol Ring']), deck('2', ['Sol Ring'])], [have('Sol Ring', 1), have('Cmd 2', 1)], [], new Set(['2']))
    expect(l).toMatchObject([{ name: 'Sol Ring', qty: 1 }])
  })
})

describe('legalidad', () => {
  const cmd = card({ name: 'Jefe', typeLine: 'Legendary Creature — Goblin', colorIdentity: ['R'], canBeCommander: true, legality: 'legal' })
  const mountain = card({ name: 'Mountain', typeLine: 'Basic Land — Mountain' })
  const line = (c: ReturnType<typeof card>, qty = 1) => ({ name: c.name, qty, card: c })
  const kinds = (d: Parameters<typeof checkDeck>[0]) => checkDeck(d).map((i) => i.kind)
  it('acepta un mazo correcto', () => {
    expect(checkDeck({ commander: cmd, cards: [line(mountain, 99)] })).toEqual([])
  })
  it('encuentra cada problema por separado', () => {
    const blue = card({ name: 'Azul', colorIdentity: ['U'] })
    const ban = card({ name: 'Prohibida', legality: 'banned', commanderLegal: false })
    const un = card({ name: 'De broma', legality: 'not_legal', commanderLegal: false })
    const twice = card({ name: 'Repe' })
    const issues = checkDeck({ commander: cmd, cards: [line(mountain, 90), line(blue), line(ban), line(un), line(twice, 2), { name: 'Rara', qty: 1 }] })
    expect(issues.map((i) => i.kind)).toEqual(['size', 'banned', 'identity', 'singleton', 'illegal', 'unknown'])
    expect(issues[0].text).toMatch(/faltan 3/)
    expect(issues.find((i) => i.kind === 'identity')!.cards).toEqual(['Azul'])
  })
  it('el comandante no puede repetirse dentro ni ser cualquier carta', () => {
    expect(kinds({ commander: cmd, cards: [line(mountain, 98), line(cmd)] })).toEqual(['singleton'])
    expect(kinds({ commander: card({ name: 'Nadie' }), cards: [line(mountain, 99)] })).toEqual(['commander'])
  })
  it('conoce las cartas que se pueden repetir', () => {
    expect(maxCopies(card({ name: 'Relentless Rats', oracleText: 'A deck can have any number of cards named Relentless Rats.' }))).toBe(Infinity)
    expect(maxCopies(card({ name: 'Seven Dwarves', oracleText: 'A deck can have up to seven cards named Seven Dwarves.' }))).toBe(7)
  })
  it('empareja compañeros solo cuando las reglas los unen', () => {
    const p = (name: string, oracleText: string, typeLine = 'Legendary Creature — Human') => card({ name, oracleText, typeLine, canBeCommander: true, legality: 'legal' })
    const tymna = p('Tymna', 'Lifelink\nPartner (You can have two commanders if both have partner.)')
    const thrasios = p('Thrasios', '{4}: Scry 1.\nPartner (You can have two commanders if both have partner.)')
    const pir = p('Pir, Imaginative Rascal', 'Partner with Toothy, Imaginary Friend (When this creature enters…)')
    const toothy = p('Toothy, Imaginary Friend', 'Partner with Pir, Imaginative Rascal (When this creature enters…)')
    const wilson = p('Wilson', 'Reach\nChoose a Background (You can have a Background as a second commander.)')
    const bg = card({ name: 'Raised by Giants', typeLine: 'Legendary Enchantment — Background', legality: 'legal' })
    expect([canPair(tymna, thrasios), canPair(pir, toothy), canPair(wilson, bg)]).toEqual([true, true, true])
    expect([canPair(tymna, pir), canPair(tymna, bg), canPair(cmd, tymna), canPair(tymna, tymna)]).toEqual([false, false, false, false])
    expect(checkDeck({ commander: tymna, partner: thrasios, cards: [line(mountain, 98)] })).toEqual([])
  })
})

describe('maná', () => {
  it('compara símbolos con fuentes y avisa del color cojo', () => {
    const r = card({ name: 'R', manaCost: '{R}{R}', cmc: 2 }), g = card({ name: 'G', manaCost: '{3}{G}{G}{G}', cmc: 6 })
    const b = manaBalance([{ name: 'R', qty: 1, card: r }, { name: 'G', qty: 2, card: g }, { name: 'Mountain', qty: 8 }, { name: 'Forest', qty: 2 }], ['R', 'G'])
    expect(b).toMatchObject([{ color: 'R', pips: 2, sources: 8, status: 'ok' }, { color: 'G', pips: 6, sources: 2, status: 'low' }])
    expect(manaCurve([{ name: 'R', qty: 1, card: r }, { name: 'G', qty: 1, card: g }])).toEqual({ bars: [0, 0, 1, 0, 0, 0, 1, 0], average: 4 })
  })
  it('explica lo que falta con números', () => {
    const a = diagnose({ roles: { land: 36, ramp: 10, draw: 10, removal: 8, wipe: 1, other: 0 }, targets: ROLE_TARGET, curve: { bars: [0, 2, 4, 6, 12, 8, 4, 2], average: 4.1 }, mana: [], themes: [] })
    expect(a.todo[0]).toBe('Te faltan 2 barridos (tienes 1 de 3)')
    expect(a.todo.join()).toMatch(/Curva alta/)
    expect(countRole('wipe', 1)).toBe('1 barrido')
  })
})

describe('compartir por enlace', () => {
  it('ida y vuelta', async () => {
    const d = { name: 'Trasgos ñ', commanderName: 'Krenko, Mob Boss', partnerName: undefined, companionName: undefined, cards: ['Sol Ring', 'Fire // Ice', ...Array<string>(30).fill('Mountain')] }
    const code = await encodeDeck(d)
    expect(code).toMatch(/^[\w-]+$/)
    expect(await decodeDeck(code)).toEqual(d)
    await expect(decodeDeck(code.slice(0, 20))).rejects.toThrow()
  })
})

describe('dos comandantes', () => {
  it('une sus colores y deja 98 huecos', () => {
    const a = card({ name: 'A', colorIdentity: ['W', 'B'], canBeCommander: true }), b = card({ name: 'B', colorIdentity: ['U', 'G'], canBeCommander: true })
    const pool = Array.from({ length: 80 }, (_, i) => own(card({ name: `C${i}`, colorIdentity: ['U'] })))
    expect(buildDeck(a, pool).cards).toHaveLength(0)
    const d = buildDeck(a, [...pool, own(b)], { partner: b })
    expect(d.cards).toHaveLength(62)
    expect(d.cards.length + Object.values(d.basics).reduce((x, y) => x + y, 0)).toBe(98)
    expect(d.cards.some((c) => c.card.name === 'B')).toBe(false)
  })
})
