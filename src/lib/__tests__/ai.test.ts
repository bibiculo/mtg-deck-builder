import { describe, expect, it } from 'vitest'
import { deckPrompt, parsePastedAnswer, resolvePlan, type AiDeckRequest } from '../ai'
import { scoreCard } from '../analysis'
import { card } from './helpers'

const cmd = card({ name: 'Krenko, Mob Boss', typeLine: 'Legendary Creature — Goblin Warrior', colorIdentity: ['R'], canBeCommander: true, oracleText: '{T}: Create X 1/1 red Goblin creature tokens, where X is the number of Goblins you control.' })
const mk = (name: string, text: string) => {
  const c = card({ name, colorIdentity: ['R'], oracleText: text })
  return { card: c, ...scoreCard(c, []) }
}
const req: AiDeckRequest = {
  commander: cmd,
  pool: [mk('Goblin Chieftain', 'Haste. Other Goblin creatures you control get +1/+1 and have haste.'), mk('Lightning Bolt', 'Lightning Bolt deals 3 damage to any target.')],
  buyable: [mk('Goblin Warchief', 'Goblin spells you cast cost {1} less.')],
  wish: 'goblins agresivo',
  budgetEur: 20,
}

describe('IA', () => {
  it('el prompt incluye comandante, cartas y presupuesto', () => {
    const p = deckPrompt(req)
    expect(p).toContain('Krenko, Mob Boss')
    expect(p).toContain('Goblin Chieftain |')
    expect(p).toContain('Goblin Warchief |')
    expect(p).toContain('20 €')
  })
  it('valida la respuesta: solo cartas de las listas y sin repetir', () => {
    const r = resolvePlan(req, {
      deckName: 'Goblins',
      strategy: 's',
      tips: [],
      cards: [{ name: 'goblin chieftain', reason: 'a' }, { name: 'Goblin Chieftain', reason: 'b' }, { name: 'Sol Ring', reason: 'c' }],
      toBuy: [{ name: 'Goblin Warchief', reason: 'd' }],
    })
    expect(r.cards.map((c) => c.card.card.name)).toEqual(['Goblin Chieftain'])
    expect(r.toBuy.map((c) => c.card.card.name)).toEqual(['Goblin Warchief'])
    expect(r.ignored).toEqual(['Sol Ring'])
  })
  it('lee una respuesta pegada de claude.ai', () => {
    const r = parsePastedAnswer(req, '**Cartas que tienes**\n- Goblin Chieftain — da prisa\n1 Lightning Bolt\n\nPara comprar:\n- Goblin Warchief: abarata\nEste mazo ataca rápido.')
    expect(r.cards.map((c) => c.card.card.name)).toEqual(['Goblin Chieftain', 'Lightning Bolt'])
    expect(r.toBuy.map((c) => c.card.card.name)).toEqual(['Goblin Warchief'])
  })
})
