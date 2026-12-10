import { useMemo, useState } from 'react'
import { buildDeck } from '../lib/analysis'
import { searchCards } from '../lib/scryfall'
import type { CardData } from '../lib/types'
import type { OwnedCard } from '../lib/types'
import { ColorPips, ScoreBadge } from '../components/CardBits'

const COLORS = ['W', 'U', 'B', 'R', 'G'] as const

export function CommandersPage({ owned }: { owned: OwnedCard[] }) {
  const [query, setQuery] = useState('')
  const [colors, setColors] = useState<string[]>([])
  const [limit, setLimit] = useState(48)
  const [any, setAny] = useState('')
  const [found, setFound] = useState<CardData[] | null>(null)
  const [searching, setSearching] = useState(false)

  async function searchAny(e: React.FormEvent) {
    e.preventDefault()
    if (!any.trim()) return
    setSearching(true)
    try {
      setFound(await searchCards(`is:commander legal:commander game:paper ${any.trim()}`))
    } catch {
      setFound([])
    } finally {
      setSearching(false)
    }
  }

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
      <h2>Buscar cualquier comandante</h2>
      <p className="muted">Escribe un nombre (o una búsqueda de Scryfall como «t:dragon» o «id:rg») y mira qué cartas tuyas tienen sinergia con él.</p>
      <form className="filters" onSubmit={searchAny}>
        <input type="search" placeholder="Ej.: Atraxa, Krenko, t:elf…" value={any} onChange={(e) => setAny(e.target.value)} />
        <button type="submit" disabled={searching}>
          {searching ? 'Buscando…' : 'Buscar'}
        </button>
      </form>
      {found && (
        found.length === 0 ? (
          <p className="muted">No se ha encontrado ningún comandante.</p>
        ) : (
          <div className="found">
            {found.slice(0, 24).map((c) => (
              <a key={c.id} className="found-item" href={`#/comandante/${c.id}`}>
                {c.imageSmall && <img src={c.imageSmall} alt="" />}
                <span>
                  {c.name} <ColorPips identity={c.colorIdentity} />
                </span>
              </a>
            ))}
          </div>
        )
      )}

      <h2 style={{ marginTop: 32 }}>Comandantes que puedes montar</h2>
      <p className="muted">
        Tienes {ranked.length} cartas que pueden ser comandante. Para cada una montamos un mazo con tus cartas y
        puntuamos cuánto se puede completar, si cubre rampa, robo, removal y barridos, y cuánto encajan las cartas con
        los temas del comandante.
      </p>
      <div className="filters">
        <input type="search" placeholder="Buscar comandante…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="colors" title="Comandantes que incluyen estos colores">
          {COLORS.map((c) => (
            <button
              key={c}
              className={`pip pip-${c}${colors.includes(c) ? ' on' : ''}`}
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
            {o.card!.imageNormal ? <img src={o.card!.imageNormal} alt={o.name} loading="lazy" /> : <div className="noimg">{o.name}</div>}
            <div className="cmd-info">
              <div className="cmd-title">
                <ScoreBadge value={deck.buildScore} />
                <ColorPips identity={o.card!.colorIdentity} />
              </div>
              <strong>{o.name}</strong>
              <span className="muted small">
                {deck.poolSize} cartas tuyas encajan
                {deck.missingSlots > 0 && ` · faltan ${deck.missingSlots} huecos`}
              </span>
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
      {ranked.length === 0 && <p>No hemos encontrado comandantes en tu colección.</p>}
    </section>
  )
}
