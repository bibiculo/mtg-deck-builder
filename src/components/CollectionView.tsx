import { useMemo, useState } from 'react'
import type { OwnedCard } from '../lib/types'
import { formatMoney } from '../lib/format'

const COLORS = [
  { key: 'W', label: 'Blanco' },
  { key: 'U', label: 'Azul' },
  { key: 'B', label: 'Negro' },
  { key: 'R', label: 'Rojo' },
  { key: 'G', label: 'Verde' },
] as const

const RARITY_LABEL: Record<string, string> = {
  common: 'Común',
  uncommon: 'Infrecuente',
  rare: 'Rara',
  mythic: 'Mítica',
  special: 'Especial',
  bonus: 'Bonus',
}

const PAGE_SIZE = 60

type SortKey = 'name' | 'quantity' | 'price' | 'edhrec'

function unitPrice(c: OwnedCard): number {
  // Precio de compra registrado en ManaBox (media ponderada por copias).
  let total = 0
  let qty = 0
  for (const e of c.entries) {
    if (e.purchasePrice != null) {
      total += e.purchasePrice * e.quantity
      qty += e.quantity
    }
  }
  return qty ? total / qty : 0
}

interface Props {
  cards: OwnedCard[]
  binders: string[]
  enriched: boolean
  currency: string
}

export function CollectionView({ cards, binders, enriched, currency }: Props) {
  const [query, setQuery] = useState('')
  const [binder, setBinder] = useState('')
  const [rarity, setRarity] = useState('')
  const [foilOnly, setFoilOnly] = useState(false)
  const [colors, setColors] = useState<string[]>([])
  const [commandersOnly, setCommandersOnly] = useState(false)
  const [sort, setSort] = useState<SortKey>('name')
  const [view, setView] = useState<'list' | 'grid'>('list')
  const [page, setPage] = useState(0)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = cards.filter((c) => {
      if (q && !c.name.toLowerCase().includes(q) && !c.card?.typeLine.toLowerCase().includes(q)) return false
      if (binder && !c.binders.includes(binder)) return false
      if (rarity && c.rarity !== rarity) return false
      if (foilOnly && !c.entries.some((e) => e.finish !== 'normal')) return false
      if (commandersOnly && !c.card?.canBeCommander) return false
      if (colors.length > 0) {
        // "Cabe en estos colores": la identidad de color de la carta está dentro de la selección.
        if (!c.card) return false
        if (!c.card.colorIdentity.every((ci) => colors.includes(ci))) return false
      }
      return true
    })
    const sorted = [...list]
    if (sort === 'quantity') sorted.sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name))
    if (sort === 'price') sorted.sort((a, b) => unitPrice(b) - unitPrice(a))
    if (sort === 'edhrec')
      sorted.sort((a, b) => (a.card?.edhrecRank ?? Infinity) - (b.card?.edhrecRank ?? Infinity))
    return sorted
  }, [cards, query, binder, rarity, foilOnly, colors, commandersOnly, sort])

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const visible = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setPage(0)
  }

  return (
    <section>
      <div className="filters">
        <input
          type="search"
          placeholder="Buscar por nombre o tipo…"
          value={query}
          onChange={(e) => reset(setQuery)(e.target.value)}
        />
        <select value={binder} onChange={(e) => reset(setBinder)(e.target.value)}>
          <option value="">Todas las carpetas</option>
          {binders.map((b) => (
            <option key={b} value={b}>
              {b.trim()}
            </option>
          ))}
        </select>
        <select value={rarity} onChange={(e) => reset(setRarity)(e.target.value)}>
          <option value="">Todas las rarezas</option>
          {Object.entries(RARITY_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          <option value="name">Ordenar: nombre</option>
          <option value="quantity">Ordenar: copias</option>
          <option value="price">Ordenar: precio</option>
          <option value="edhrec" disabled={!enriched}>
            Ordenar: popularidad EDHREC
          </option>
        </select>
        <label className="check">
          <input type="checkbox" checked={foilOnly} onChange={(e) => reset(setFoilOnly)(e.target.checked)} />
          Solo foil
        </label>
        <div className={`colors${enriched ? '' : ' disabled'}`} title={enriched ? 'Cartas que caben en esta identidad de color' : 'Descarga los datos de Scryfall para filtrar por color'}>
          {COLORS.map((c) => (
            <button
              key={c.key}
              disabled={!enriched}
              className={`pip pip-${c.key}${colors.includes(c.key) ? ' on' : ''}`}
              onClick={() =>
                reset(setColors)(colors.includes(c.key) ? colors.filter((x) => x !== c.key) : [...colors, c.key])
              }
              aria-label={c.label}
            >
              {c.key}
            </button>
          ))}
        </div>
        <label className={`check${enriched ? '' : ' disabled'}`}>
          <input
            type="checkbox"
            disabled={!enriched}
            checked={commandersOnly}
            onChange={(e) => reset(setCommandersOnly)(e.target.checked)}
          />
          Solo posibles comandantes
        </label>
        <div className="view-toggle">
          <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>
            Lista
          </button>
          <button className={view === 'grid' ? 'on' : ''} onClick={() => setView('grid')} disabled={!enriched}>
            Imágenes
          </button>
        </div>
      </div>

      <p className="muted">
        {filtered.length.toLocaleString('es-ES')} cartas distintas
        {filtered.length !== cards.length && ` (de ${cards.length.toLocaleString('es-ES')})`}
      </p>

      {view === 'grid' && enriched ? (
        <div className="grid">
          {visible.map((c) => (
            <a key={c.name} className="grid-card" href={c.card?.scryfallUri} target="_blank" rel="noreferrer">
              {c.card?.imageNormal ? <img src={c.card.imageNormal} alt={c.name} loading="lazy" /> : <div className="noimg">{c.name}</div>}
              {c.quantity > 1 && <span className="qty-badge">×{c.quantity}</span>}
            </a>
          ))}
        </div>
      ) : (
        <table className="cards">
          <thead>
            <tr>
              <th>Cant.</th>
              <th>Nombre</th>
              <th>Tipo</th>
              <th>Rareza</th>
              <th>Ediciones</th>
              <th>Carpetas</th>
              <th className="num" title="Precio de compra registrado en ManaBox">Precio</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((c) => (
              <tr key={c.name}>
                <td className="num">{c.quantity}</td>
                <td>
                  <span className="card-name">
                    {c.card?.imageSmall && <img className="thumb" src={c.card.imageSmall} alt="" loading="lazy" />}
                    {c.card?.scryfallUri ? (
                      <a href={c.card.scryfallUri} target="_blank" rel="noreferrer">
                        {c.name}
                      </a>
                    ) : (
                      c.name
                    )}
                    {c.entries.some((e) => e.finish !== 'normal') && <span className="tag">foil</span>}
                    {c.card?.canBeCommander && <span className="tag tag-cmd">comandante</span>}
                  </span>
                </td>
                <td className="muted">{c.card?.typeLine ?? '—'}</td>
                <td>
                  <span className={`rarity rarity-${c.rarity}`}>{RARITY_LABEL[c.rarity] ?? c.rarity}</span>
                </td>
                <td className="muted">{[...new Set(c.entries.map((e) => e.setCode))].join(', ')}</td>
                <td className="muted">{c.binders.map((b) => b.trim()).join(', ')}</td>
                <td className="num">{unitPrice(c) ? formatMoney(unitPrice(c), currency) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {pages > 1 && (
        <div className="pager">
          <button disabled={current === 0} onClick={() => setPage(current - 1)}>
            ← Anterior
          </button>
          <span>
            Página {current + 1} de {pages}
          </span>
          <button disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
            Siguiente →
          </button>
        </div>
      )}
    </section>
  )
}
