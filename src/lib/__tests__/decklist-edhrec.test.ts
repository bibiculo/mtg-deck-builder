import { describe, expect, it } from 'vitest'
import { parseDecklist } from '../decklist'
import { edhrecSlug, parseEdhrecPage } from '../edhrec'

describe('parseDecklist', () => {
  it('entiende formatos de Moxfield, Archidekt y texto plano', () => {
    const lines = parseDecklist(`Commander
1 Atraxa, Praetors' Voice (2X2) 190 *F*

Deck
1x Sol Ring (CMM) 400 [Ramp]
2 Forest
Arcane Signet
1 Fire // Ice
1 Kenrith, the Returned King *CMDR*

SIDEBOARD:
1 Counterspell`)
    expect(lines).toEqual([
      { quantity: 1, name: "Atraxa, Praetors' Voice", section: 'commander' },
      { quantity: 1, name: 'Sol Ring', section: 'main' },
      { quantity: 2, name: 'Forest', section: 'main' },
      { quantity: 1, name: 'Arcane Signet', section: 'main' },
      { quantity: 1, name: 'Fire // Ice', section: 'main' },
      { quantity: 1, name: 'Kenrith, the Returned King', section: 'commander' },
      { quantity: 1, name: 'Counterspell', section: 'side' },
    ])
  })
})

describe('edhrec', () => {
  it('genera el slug de la URL', () => {
    expect(edhrecSlug("Atraxa, Praetors' Voice")).toBe('atraxa-praetors-voice')
    expect(edhrecSlug('Éowyn, Fearless Knight')).toBe('eowyn-fearless-knight')
    expect(edhrecSlug('Esika, God of the Tree // The Prismatic Bridge')).toBe('esika-god-of-the-tree')
  })
  it('lee las listas de cartas', () => {
    const cards = parseEdhrecPage({
      container: {
        json_dict: {
          cardlists: [
            { header: 'High Synergy Cards', cardviews: [{ name: 'Doubling Season', synergy: 0.4, inclusion: 500, potential_decks: 1000 }] },
            { header: 'Top Cards', cardviews: [{ name: 'Doubling Season', synergy: 0.4, inclusion: 500, potential_decks: 1000 }, { name: 'Sol Ring', synergy: 0, inclusion: 950, potential_decks: 1000 }] },
          ],
        },
      },
    })
    expect(cards).toHaveLength(2)
    expect(cards[0]).toMatchObject({ name: 'Doubling Season', inclusion: 0.5, synergy: 0.4, category: 'High Synergy Cards' })
  })
})
