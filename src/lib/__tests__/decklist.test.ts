import { describe, expect, it } from 'vitest'
import { parseDecklist } from '../decklist'
import { edhrecUrl } from '../format'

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
      { quantity: 1, name: "Atraxa, Praetors' Voice", section: 'commander', setCode: '2X2', collectorNumber: '190', finish: 'foil' },
      { quantity: 1, name: 'Sol Ring', section: 'main', setCode: 'CMM', collectorNumber: '400' },
      { quantity: 2, name: 'Forest', section: 'main' },
      { quantity: 1, name: 'Arcane Signet', section: 'main' },
      { quantity: 1, name: 'Fire // Ice', section: 'main' },
      { quantity: 1, name: 'Kenrith, the Returned King', section: 'commander' },
      { quantity: 1, name: 'Counterspell', section: 'side' },
    ])
  })
})

describe('enlace a EDHREC', () => {
  it('genera la dirección del comandante', () => {
    expect(edhrecUrl("Atraxa, Praetors' Voice")).toMatch(/\/atraxa-praetors-voice$/)
    expect(edhrecUrl('Éowyn, Fearless Knight')).toMatch(/\/eowyn-fearless-knight$/)
    expect(edhrecUrl('Esika, God of the Tree // The Prismatic Bridge')).toMatch(/\/esika-god-of-the-tree$/)
  })
})
