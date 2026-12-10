/** Símbolos de maná oficiales (SVG de Scryfall). */
const SYM = 'https://svgs.scryfall.io/card-symbols/'

function symbolFile(sym: string) {
  // "{W/U}" → "WU", "{2/W}" → "2W", "{T}" → "T"
  return sym.replace(/[{}/]/g, '').toUpperCase()
}

export function ManaSymbol({ sym, size = 16 }: { sym: string; size?: number }) {
  const s = symbolFile(sym)
  return <img className="mana" src={`${SYM}${encodeURIComponent(s)}.svg`} alt={`{${s}}`} width={size} height={size} loading="lazy" />
}

export function ManaCost({ cost, size = 16 }: { cost: string; size?: number }) {
  if (!cost) return null
  const parts = cost.split(' // ')
  return (
    <span className="mana-cost">
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && <span className="muted"> // </span>}
          {(p.match(/\{[^}]+\}/g) ?? []).map((m, j) => (
            <ManaSymbol key={j} sym={m} size={size} />
          ))}
        </span>
      ))}
    </span>
  )
}

export function Identity({ colors, size = 18 }: { colors: string[]; size?: number }) {
  return (
    <span className="mana-cost">
      {(colors.length ? colors : ['C']).map((c) => (
        <ManaSymbol key={c} sym={`{${c}}`} size={size} />
      ))}
    </span>
  )
}

/** Recorte del arte de una carta a partir de su imagen normal de Scryfall. */
export function artCrop(imageNormal: string | null): string | null {
  return imageNormal ? imageNormal.replace('/normal/', '/art_crop/') : null
}

const TINT: Record<string, string> = { W: '#e9dcb1', U: '#2a74c0', B: '#5b4a5e', R: '#c8432f', G: '#2f8a52', C: '#9a958c' }

/** Degradado con los colores de la identidad del comandante. */
export function identityGradient(colors: string[]): string {
  const cs = (colors.length ? colors : ['C']).map((c) => TINT[c])
  if (cs.length === 1) cs.push(cs[0])
  return `linear-gradient(110deg, ${cs.map((c, i) => `${c} ${Math.round((i / (cs.length - 1)) * 100)}%`).join(', ')})`
}
