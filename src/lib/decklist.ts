/** Lee una lista de mazo en texto (Moxfield, Archidekt, MTGO, ManaBox, EDHREC…). */
export interface DecklistLine {
  quantity: number
  name: string
  section: 'commander' | 'main' | 'side'
  setCode?: string
  collectorNumber?: string
  finish?: 'foil' | 'etched'
}

const SECTION_RE = /^(\/\/\s*)?(commanders?|comandantes?|deck|mainboard|main|sideboard|side|maybeboard|considering|tokens?)\s*:?\s*(\(\d+\))?$/i

export function parseDecklist(text: string): DecklistLine[] {
  const out: DecklistLine[] = []
  let section: DecklistLine['section'] = 'main'
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const sec = line.match(SECTION_RE)
    if (sec) {
      const s = sec[2].toLowerCase()
      section = s.startsWith('command') || s.startsWith('comandante') ? 'commander' : s.startsWith('side') || s.startsWith('maybe') || s.startsWith('consider') || s.startsWith('token') ? 'side' : 'main'
      continue
    }
    if (line.startsWith('//') || line.startsWith('#')) continue
    const m = line.match(/^(?:SB:\s*)?(\d+)\s*x?\s+(.+)$/i)
    let quantity = 1
    let rest = line
    if (m) {
      quantity = Number(m[1])
      rest = m[2]
    }
    let isCmdr = false
    const print = rest.match(/\s[([]([A-Za-z0-9]{2,6})[)\]](?:\s+#?([\w★†-]*\d[\w★†-]*))?/)
    const mark = rest.match(/\*([FE])\*/i)?.[1].toUpperCase()
    // Quitamos edición, número, foil y etiquetas: "Sol Ring (CMM) 400 *F* [Ramp] #tag ^Have^"
    rest = rest
      .replace(/\*CMDR\*/i, () => {
        isCmdr = true
        return ''
      })
      .replace(/\s+\([A-Za-z0-9]{2,6}\)\s*[\w★-]*.*$/, '')
      .replace(/\s+\*[A-Z]+\*/g, '')
      .replace(/\s+\[[^\]]*\].*$/, '')
      .replace(/\s+\^[^^]*\^/g, '')
      .replace(/\s+#\S+/g, '')
      .trim()
    if (!rest) continue
    out.push({ quantity, name: rest.replace(/\s*\/\/\s*/, ' // '), section: isCmdr ? 'commander' : section, ...(print && { setCode: print[1], ...(print[2] && { collectorNumber: print[2] }) }), ...(mark && { finish: mark === 'E' ? ('etched' as const) : ('foil' as const) }) })
  }
  return out
}
