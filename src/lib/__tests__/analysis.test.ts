import { describe, expect, it } from 'vitest'
import { buildDeck, commanderThemes, deckToText, roleOf } from '../analysis'
import { card, own } from './helpers'

const solRing = card({ name: 'Sol Ring', typeLine: 'Artifact', oracleText: '{T}: Add {C}{C}.', edhrecRank: 1 })
const cultivate = card({ name: 'Cultivate', typeLine: 'Sorcery', colorIdentity: ['G'], oracleText: 'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.' })
const swords = card({ name: 'Swords to Plowshares', colorIdentity: ['W'], oracleText: 'Exile target creature. Its controller gains life equal to its power.' })
const wrath = card({ name: 'Wrath of God', typeLine: 'Sorcery', colorIdentity: ['W'], oracleText: "Destroy all creatures. They can't be regenerated." })
const rhystic = card({ name: 'Rhystic Study', typeLine: 'Enchantment', colorIdentity: ['U'], oracleText: 'Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.' })
const elvish = card({ name: 'Llanowar Elves', typeLine: 'Creature — Elf Druid', colorIdentity: ['G'], oracleText: '{T}: Add {G}.' })
const command = card({ name: 'Command Tower', typeLine: 'Land', oracleText: "{T}: Add one mana of any color in your commander's color identity." })

describe('roleOf', () => {
  it('clasifica roles habituales', () => {
    expect(roleOf(solRing)).toBe('ramp')
    expect(roleOf(cultivate)).toBe('ramp')
    expect(roleOf(swords)).toBe('removal')
    expect(roleOf(wrath)).toBe('wipe')
    expect(roleOf(rhystic)).toBe('draw')
    expect(roleOf(elvish)).toBe('ramp')
    expect(roleOf(command)).toBe('land')
  })
})

describe('commanderThemes', () => {
  it('detecta temas y tribus', () => {
    const lathril = card({
      name: 'Lathril, Blade of the Elves',
      typeLine: 'Legendary Creature — Elf Noble',
      colorIdentity: ['B', 'G'],
      oracleText: 'Menace\nWhenever Lathril, Blade of the Elves deals combat damage to a player, create that many 1/1 green Elf Warrior creature tokens.\n{T}, Tap ten untapped Elves you control: Each opponent loses 10 life and you gain 10 life.',
      canBeCommander: true,
    })
    const ids = commanderThemes(lathril).map((t) => t.id)
    expect(ids).toContain('tribe:Elf')
    expect(ids).toContain('tokens')
    expect(ids).toContain('combat')
  })
})

describe('buildDeck', () => {
  const cmd = card({
    name: 'Selvala, Heart of the Wilds',
    typeLine: 'Legendary Creature — Elf Scout',
    colorIdentity: ['G'],
    oracleText: 'Whenever another creature enters, its controller may draw a card if its power is greater than each other creature\'s power.\n{G}, {T}: Add X mana in any combination of colors, where X is the greatest power among creatures you control.',
    canBeCommander: true,
  })
  const owned = [solRing, cultivate, swords, wrath, rhystic, elvish, command].map((c) => own(c))

  it('solo usa cartas de la identidad de color y completa con básicas', () => {
    const deck = buildDeck(cmd, owned)
    const names = deck.cards.map((c) => c.card.name)
    expect(names).toContain('Sol Ring')
    expect(names).toContain('Cultivate')
    expect(names).toContain('Llanowar Elves')
    expect(names).not.toContain('Swords to Plowshares')
    expect(names).not.toContain('Rhystic Study')
    expect(deck.basics.Forest + deck.roleCounts.land).toBe(36)
    expect(deck.missingSlots).toBe(63 - 3)
    expect(deck.buildScore).toBeLessThan(40)
  })

  it('exporta la lista con el comandante primero', () => {
    const txt = deckToText(buildDeck(cmd, owned))
    expect(txt.split('\n')[0]).toBe('1 Selvala, Heart of the Wilds')
    expect(txt).toMatch(/\n\d+ Forest$/)
  })

  it('reparte básicas según los símbolos de maná', () => {
    const cmd2 = card({ name: 'Two Color', typeLine: 'Legendary Creature — Human', colorIdentity: ['W', 'U'], canBeCommander: true })
    const ws = Array.from({ length: 5 }, (_, i) => own(card({ name: `W${i}`, colorIdentity: ['W'], manaCost: '{W}{W}' })))
    const deck = buildDeck(cmd2, ws)
    expect(deck.basics.Plains).toBeGreaterThan(deck.basics.Island)
    expect(deck.basics.Plains + deck.basics.Island).toBe(36)
  })
})
