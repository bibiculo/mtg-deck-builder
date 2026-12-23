import { useMemo, useState } from 'react'
import { buildDeck } from '../lib/analysis'
import { useApp } from '../lib/app-data'
import { count } from '../lib/format'
import { ColorPips, ScoreBadge } from '../components/CardBits'
import { COLOR_NAME } from '../lib/mana'
import { artCrop } from '../components/Mana'

const COLORS = ['W', 'U', 'B', 'R', 'G'] as const

export function CommandersPage() {
  const { owned } = useApp()
  const [query, setQuery] = useState('')
  const [colors, setColors] = useState<string[]>([])
  const [limit, setLimit] = useState(48)
  const ranked = useMemo(() => {
    const seen = new Set<string>()
    return owned
      .filter((o) => o.card?.canBeCommander)
      .filter((o) => (seen.has(o.card!.oracleId) ? false : (seen.add(o.card!.oracleId), true)))
      .map((o) => ({ owned: o, deck: buildDeck(o.card!, owned) }))
      .sort((a, b) => b.deck.buildScore - a.deck.buildScore)
  }, [owned])

  const filtered = ranked.filter(({ owned: o }) => {
    if (query && !o.name.toLowerCase().includes(query.toLowerCase())) return false
    if (colors.length && !colors.every((c) => o.card!.colorIdentity.includes(c))) return false
    return true
  })

  return (
    <section>
      <h2>Tus comandantes</h2>
      <p className="muted">
        Tienes {count(ranked.length, 'carta que puede', 'cartas que pueden')} ser comandante. El porcentaje suma cuántas cartas del mazo tienes ya, lo bien que encajan y si cubren rampa, robo, removal y barridos.
      </p>
      <div className="filters">
        <input type="search" aria-label="Buscar entre tus comandantes" placeholder="Buscar entre los tuyos…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="colors" title="Comandantes que incluyen estos colores">
          {COLORS.map((c) => (
            <button
              key={c}
              className={`pip pip-${c}${colors.includes(c) ? ' on' : ''}`}
              aria-label={COLOR_NAME[c]}
              aria-pressed={colors.includes(c)}
              onClick={() => setColors(colors.includes(c) ? colors.filter((x) => x !== c) : [...colors, c])}
            >
              {c}
            </button>
          ))}
        </div>
      </div>
      <div className="cmd-grid">
        {filtered.slice(0, limit).map(({ owned: o, deck }) => (
          <a key={o.card!.id} className="cmd-card" href={`#/comandante/${o.card!.id}`}>
            {o.card!.imageNormal ? <img src={artCrop(o.card!.imageNormal)!} alt={o.name} loading="lazy" /> : <div className="noimg">{o.name}</div>}
            <div className="cmd-info">
              <div className="cmd-title">
                <ScoreBadge value={deck.buildScore} />
                <ColorPips identity={o.card!.colorIdentity} />
              </div>
              <strong>{o.name}</strong>
              <span className="muted small">
                {deck.poolSize} cartas tuyas encajan
                {deck.missingSlots > 0 && ` · faltan ${deck.missingSlots} por llenar`}
              </span>
              {o.card!.artist && <span className="credit">Arte: {o.card!.artist}</span>}
              {deck.themes.length > 0 && (
                <span className="themes">
                  {deck.themes.slice(0, 3).map((t) => (
                    <span key={t.id} className="chip small">
                      {t.label}
                    </span>
                  ))}
                </span>
              )}
            </div>
          </a>
        ))}
      </div>
      {filtered.length > limit && (
        <div className="pager">
          <button onClick={() => setLimit(limit + 48)}>Ver más ({filtered.length - limit} restantes)</button>
        </div>
      )}
      {ranked.length === 0 && <p>No hay criaturas legendarias en tu colección. Busca arriba cualquier comandante para ver qué te faltaría.</p>}
      {ranked.length > 0 && filtered.length === 0 && <p className="muted">Ninguno de tus comandantes cumple esos filtros.</p>}
    </section>
  )
}
